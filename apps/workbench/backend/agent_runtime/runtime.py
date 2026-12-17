"""LangGraph Runtime Adapter。

隔离 LangGraph 内部实现，对业务层只暴露 execute / resume。
Checkpoint 使用独立 SQLite 文件，线程 ID 由任务 Attempt 派生。
"""

from __future__ import annotations

import logging
import os
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timedelta, UTC
from pathlib import Path
from typing import Any, Protocol

from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.types import Command

from .errors import AgentConfigurationError
from .schemas import AgentExecutionResult
from .store import AgentRunStore

logger = logging.getLogger(__name__)
DEFAULT_CHECKPOINT_RETENTION_DAYS = 30


class AgentNodeContext(Protocol):
    async def report(
        self,
        *,
        stage: str,
        detail: str,
        progress: int | None = None,
        result: dict[str, Any] | None = None,
    ) -> None: ...

    async def event(
        self,
        *,
        event_type: str,
        message: str,
        node: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> None: ...

    def check_cancel(self) -> None: ...


GraphBuilder = Callable[[Any], Any]


def _interrupt_payload(interrupts: Any) -> list[dict[str, Any]]:
    payload: list[dict[str, Any]] = []
    for item in interrupts or ():
        value = getattr(item, "value", item)
        payload.append({"value": value, "id": getattr(item, "id", None)})
    return payload


class AgentRuntime:
    def __init__(
        self,
        *,
        db_path: Path | str,
        checkpointer: Any | None = None,
        run_store: AgentRunStore | None = None,
    ) -> None:
        self.db_path = Path(db_path)
        self._checkpointer = checkpointer
        self._run_store = run_store
        self._builders: dict[str, GraphBuilder] = {}

    @property
    def workflows(self) -> list[str]:
        return sorted(self._builders)

    def register(self, workflow: str, builder: GraphBuilder) -> None:
        self._builders[workflow] = builder

    @asynccontextmanager
    async def _open_checkpointer(self) -> AsyncIterator[Any]:
        if self._checkpointer is not None:
            yield self._checkpointer
            return
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        async with AsyncSqliteSaver.from_conn_string(str(self.db_path)) as saver:
            try:
                await saver.setup()
            except AttributeError as error:
                raise AgentConfigurationError(
                    "LangGraph SQLite checkpointer 与 aiosqlite 版本不兼容；请安装 aiosqlite>=0.21,<0.22"
                ) from error
            with suppress(OSError):
                os.chmod(self.db_path, 0o600)
            yield saver

    def _compile(self, workflow: str, graph_context: Any, checkpointer: Any) -> Any:
        builder = self._builders.get(workflow)
        if builder is None:
            raise AgentConfigurationError(f"Agent 工作流未注册：{workflow}")
        return builder(graph_context).compile(checkpointer=checkpointer)

    @staticmethod
    def _config(thread_id: str) -> dict[str, Any]:
        return {"configurable": {"thread_id": thread_id}}

    async def execute(
        self,
        *,
        workflow: str,
        thread_id: str,
        input_state: dict[str, Any],
        graph_context: Any,
        node_context: AgentNodeContext,
    ) -> AgentExecutionResult:
        async with self._open_checkpointer() as checkpointer:
            graph = self._compile(workflow, graph_context, checkpointer)
            config = self._config(thread_id)
            last_node: str | None = None
            async for update in graph.astream(input_state, config, stream_mode="updates"):
                for node in update:
                    if node == "__interrupt__":
                        continue
                    last_node = node
                    await node_context.event(
                        event_type="node_completed",
                        message=f"节点完成：{node}",
                        node=node,
                    )
                    node_context.check_cancel()
            snapshot = await graph.aget_state(config)
            return AgentExecutionResult(
                state=dict(snapshot.values or {}),
                interrupted=bool(snapshot.interrupts),
                interrupts=_interrupt_payload(snapshot.interrupts),
                last_node=last_node,
            )

    async def delete_thread(self, thread_id: str) -> None:
        async with self._open_checkpointer() as checkpointer:
            await checkpointer.adelete_thread(thread_id)

    @staticmethod
    def _retention_days(retention_days: int | None) -> int:
        if retention_days is not None:
            return max(retention_days, 0)
        raw = os.getenv("SLP_AGENT_CHECKPOINT_RETENTION_DAYS", "").strip()
        if not raw:
            return DEFAULT_CHECKPOINT_RETENTION_DAYS
        try:
            return max(int(raw), 0)
        except ValueError:
            logger.warning(
                "SLP_AGENT_CHECKPOINT_RETENTION_DAYS 配置无效（%s），使用默认值 %s 天",
                raw,
                DEFAULT_CHECKPOINT_RETENTION_DAYS,
            )
            return DEFAULT_CHECKPOINT_RETENTION_DAYS

    async def cleanup_expired_checkpoints(self, retention_days: int | None = None) -> int:
        days = self._retention_days(retention_days)
        store = self._run_store or AgentRunStore(self.db_path.parent / "agent_runtime.db")
        cutoff = (datetime.now(UTC) - timedelta(days=days)).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        runs = store.list_expired_terminal_runs(cutoff=cutoff)
        thread_ids = {run.thread_id for run in runs}
        for thread_id in thread_ids:
            await self.delete_thread(thread_id)
        return len(thread_ids)

    async def resume(
        self,
        *,
        workflow: str,
        thread_id: str,
        value: Any,
        graph_context: Any,
        node_context: AgentNodeContext,
    ) -> AgentExecutionResult:
        async with self._open_checkpointer() as checkpointer:
            graph = self._compile(workflow, graph_context, checkpointer)
            config = self._config(thread_id)
            last_node: str | None = None
            prior = await graph.aget_state(config)
            if not prior.next:
                if not prior.values or not prior.values.get("result"):
                    raise RuntimeError("缺少审批检查点")
                return AgentExecutionResult(state=dict(prior.values), interrupted=False, interrupts=[], last_node=None)
            command = Command(resume=value) if prior.interrupts else None
            async for update in graph.astream(command, config, stream_mode="updates"):
                for node in update:
                    if node == "__interrupt__":
                        continue
                    last_node = node
                    await node_context.event(
                        event_type="node_completed",
                        message=f"节点完成：{node}",
                        node=node,
                    )
                    node_context.check_cancel()
            snapshot = await graph.aget_state(config)
            return AgentExecutionResult(
                state=dict(snapshot.values or {}),
                interrupted=bool(snapshot.interrupts),
                interrupts=_interrupt_payload(snapshot.interrupts),
                last_node=last_node,
            )
