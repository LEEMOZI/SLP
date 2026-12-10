import asyncio
import hashlib
import json
import logging
from collections.abc import Awaitable, Callable
from typing import Any

from .tasks import (
    new_id,
    Task,
    TaskOutcome,
    TaskRepository,
    TaskStateError,
)

logger = logging.getLogger(__name__)


class TaskCancelled(Exception):
    pass


class TaskConcurrencyLimitExceeded(Exception):
    """任务并发上限 exceeded"""

    pass


class TaskExecutionContext:
    def __init__(self, repository: TaskRepository, task_id: str, attempt_id: str):
        self.repository = repository
        self.task_id = task_id
        self.attempt_id = attempt_id

    async def checkpoint(self) -> None:
        """在执行器可安全停下的位置响应协作式取消。"""
        if self.repository.is_cancellation_requested(self.task_id, self.attempt_id):
            raise TaskCancelled(self.task_id)
        await asyncio.sleep(0)

    async def report(
        self,
        *,
        current_stage: str,
        progress_detail: str,
        progress: int | None = None,
        result: dict[str, Any] | None = None,
    ) -> None:
        if progress is not None and not 0 <= progress <= 100:
            raise ValueError("progress 必须位于 0 到 100 之间")
        await self.checkpoint()
        self.repository.report(
            self.task_id,
            self.attempt_id,
            current_stage=current_stage,
            progress_detail=progress_detail,
            progress=progress,
            result=result,
        )

    async def report_partial(
        self,
        *,
        current_stage: str,
        progress_detail: str,
        progress: int | None = None,
        result: dict[str, Any] | None = None,
    ) -> None:
        if progress is not None and not 0 <= progress <= 100:
            raise ValueError("progress 必须位于 0 到 100 之间")
        self.repository.report(
            self.task_id,
            self.attempt_id,
            current_stage=current_stage,
            progress_detail=progress_detail,
            progress=progress,
            result=result,
        )
        await self.checkpoint()


TaskHandler = Callable[[TaskExecutionContext, dict[str, Any]], Awaitable[TaskOutcome | None]]


class TaskService:
    def __init__(self, repository: TaskRepository):
        self.repository = repository
        self.handlers: dict[str, TaskHandler] = {}
        self.running: dict[str, asyncio.Task] = {}
        # 任务并发上限：最多同时运行 2 个任务
        self._max_concurrent_tasks = 2
        self._concurrent_semaphore = asyncio.Semaphore(self._max_concurrent_tasks)

    def register_handler(self, task_type: str, handler: TaskHandler) -> None:
        self.handlers[task_type] = handler

    async def create_task(
        self,
        *,
        case_id: str,
        task_type: str,
        title: str,
        input_snapshot: dict[str, Any],
        model_role: str | None = None,
        client_request_id: str | None = None,
    ) -> Task:
        if task_type not in self.handlers:
            raise TaskStateError(f"任务类型 {task_type} 尚未注册执行器")
        request_hash = None
        if client_request_id is not None:
            canonical_request = json.dumps(
                {
                    "case_id": case_id,
                    "task_type": task_type,
                    "title": title,
                    "model_role": model_role,
                    "input_snapshot": input_snapshot,
                },
                ensure_ascii=False,
                sort_keys=True,
                separators=(",", ":"),
            ).encode("utf-8")
            request_hash = hashlib.sha256(canonical_request).hexdigest()
        task_id = new_id()
        attempt_id = new_id()
        task, created = self.repository.create(
            task_id=task_id,
            attempt_id=attempt_id,
            case_id=case_id,
            task_type=task_type,
            title=title,
            model_role=model_role,
            input_snapshot=input_snapshot,
            client_request_id=client_request_id,
            request_hash=request_hash,
        )
        if created:
            self._schedule(task_id, attempt_id)
        return task

    def cancel(self, task_id: str) -> Task:
        return self.repository.request_cancel(task_id)

    async def retry(self, task_id: str, scope: dict[str, Any] | None = None) -> Task:
        task = self.repository.get(task_id)
        if task.task_type not in self.handlers:
            raise TaskStateError(f"任务类型 {task.task_type} 尚未注册执行器")
        attempt_id = new_id()
        retried = self.repository.append_attempt(
            task_id=task_id,
            attempt_id=attempt_id,
            scope=scope,
        )
        self._schedule(task_id, attempt_id)
        return retried

    def recover_interrupted(self) -> int:
        return self.repository.recover_interrupted()

    def _schedule(self, task_id: str, attempt_id: str) -> None:
        # 使用信号量控制并发上限
        runner = asyncio.create_task(self._run_with_semaphore(task_id, attempt_id))
        self.running[attempt_id] = runner

    async def _run_with_semaphore(self, task_id: str, attempt_id: str) -> None:
        """在获取信号量后执行任务，确保并发上限"""
        logger.info("任务排队等待执行: task_id=%s attempt_id=%s", task_id, attempt_id)
        async with self._concurrent_semaphore:
            logger.info("任务开始执行: task_id=%s attempt_id=%s", task_id, attempt_id)
            await self._run(task_id, attempt_id)

    async def _run(self, task_id: str, attempt_id: str) -> None:
        try:
            input_snapshot = self.repository.begin_attempt(task_id, attempt_id)
            if input_snapshot is None:
                return
            task = self.repository.get(task_id)
            handler = self.handlers[task.task_type]
            context = TaskExecutionContext(self.repository, task_id, attempt_id)
            try:
                outcome = await handler(context, input_snapshot)
                await context.checkpoint()
                if outcome is None:
                    outcome = TaskOutcome(
                        current_stage="已完成",
                        progress_detail="任务执行完成",
                    )
                self.repository.complete(task_id, attempt_id, outcome)
            except TaskCancelled:
                self.repository.finish_cancelled(task_id, attempt_id)
            except asyncio.CancelledError:
                raise
            except Exception as error:
                logger.exception("任务执行失败：%s / %s", task_id, attempt_id)
                self.repository.fail(task_id, attempt_id, str(error) or type(error).__name__)
        finally:
            self.running.pop(attempt_id, None)

    async def shutdown(self) -> None:
        """停止本地协程但不猜测最终状态，留待下次启动恢复。"""
        runners = list(self.running.values())
        for runner in runners:
            runner.cancel()
        if runners:
            await asyncio.gather(*runners, return_exceptions=True)
