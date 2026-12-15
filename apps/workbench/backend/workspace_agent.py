"""七个助手 Agent 的结构化任务执行器。

职责：
- 创建 AgentRun/事件记录，供前端展示完整执行过程（计划、工具调用、工具结果、模型调用、结构化输出）；
- 只暴露白名单工具：法规检索、案例检索、案件知识库检索；
- 通过 AgentModelClient 走 capability adapter 的结构化输出通道，返回可校验的 JSON 契约；
- 不执行 shell 命令、不直接写文件系统，所有模型调用仍经 SLP 模型路由。
"""

from __future__ import annotations

import asyncio
import re
import uuid
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .agent_runtime.model_client import AgentModelClient
from .agent_runtime.store import AgentRunStore
from .agent_runtime.tools import parse_authorities
from .agent_workspace import AGENT_IDS
from .cases import utc_now
from .integrations import CapabilityError
from .knowledge import KnowledgeRepository

ToolName = Literal["knowledge_search", "law_search", "case_search"]

TOOL_LABELS: dict[str, str] = {
    "knowledge_search": "知识库检索",
    "law_search": "法规检索",
    "case_search": "案例检索",
}

AGENT_BASE_TOOLS: dict[str, tuple[str, ...]] = {
    "smart-search": ("law_search", "case_search"),
    "law-search": ("law_search",),
    "case-search": ("case_search",),
    "draft": ("knowledge_search", "law_search"),
    "revision": ("knowledge_search", "law_search"),
    "analysis": ("knowledge_search", "law_search"),
    "consult": ("law_search",),
}

DEFAULT_SYSTEM_PROMPT = """你是 SLP 法律工作台中的专业 Agent。
约束：
1. 只依据任务上下文、用户提供的材料、可用来源和可核实的法律依据作答，不编造法条、案号或事实。
2. 每个结论都要说明依据来源；无法确认时明确列出待核实事项。
3. 输出使用简体中文，表述专业、简洁，避免空泛表述。"""

STRUCTURED_OUTPUT_RULES = """【结构化输出要求】
1. 你必须把结论填入 SLP 规定的结构化字段：title、summary、sections、used_sources、next_actions、unresolved_questions、confidence。
2. 所有文本字段使用纯文本中文，不得使用 Markdown 语法（不要出现 #、**、```、表格管道符等标记）。
3. 只能引用【可用来源】中出现的编号（如 S1、S2），并写入 used_sources；不得编造法条、案号、材料或来源。
4. 每个 sections[].heading 表达一个主题，content 写分析正文，points 写可核对的要点列表（每条一句）。
5. 没有来源支持的结论必须降低 confidence，并在 unresolved_questions 说明。
6. 不得声称已执行 shell 命令、已访问文件系统或已写入文件；如任务需要生成或修改文件，请在 next_actions 说明应到对应模块完成或需要人工确认。
7. 若结果包含多对象对比、期限/金额/责任清单，填写 tables：columns 为表头，rows 为字符串二维数组，单元格内容简洁准确。
8. 若结果包含事件经过、期限节点或办理顺序，填写 timeline：每项包含 date、title、description。
9. 若结果包含步骤、处理路径或条件分支，填写 flowchart：nodes 每项包含唯一 id、label、可选 detail 与 kind（start/process/decision/end），edges 用 source、target 连接节点 id 并可带 label；线性流程也应写清 edges。
10. tables、timeline、flowchart 没有合适内容时保持为空数组，不要为凑字段编造。"""


class WorkspaceAgentSection(BaseModel):
    model_config = ConfigDict(extra="ignore")

    heading: str = Field(min_length=1, max_length=120)
    content: str = Field(default="", max_length=20000)
    points: list[str] = Field(default_factory=list, max_length=30)


class WorkspaceAgentTable(BaseModel):
    model_config = ConfigDict(extra="ignore")

    title: str = Field(default="", max_length=120)
    columns: list[str] = Field(min_length=1, max_length=12)
    rows: list[list[str]] = Field(default_factory=list, max_length=80)

    @field_validator("columns")
    @classmethod
    def clean_columns(cls, value: list[str]) -> list[str]:
        cleaned = [str(item).strip()[:120] for item in value[:12]]
        return cleaned or ["项目"]

    @field_validator("rows")
    @classmethod
    def clean_rows(cls, value: list[list[str]]) -> list[list[str]]:
        return [[str(cell).strip()[:1000] for cell in row[:12]] for row in value[:80]]


class WorkspaceAgentTimelineItem(BaseModel):
    model_config = ConfigDict(extra="ignore")

    date: str = Field(default="", max_length=80)
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=1000)


class WorkspaceAgentFlowNode(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=40)
    label: str = Field(min_length=1, max_length=120)
    detail: str = Field(default="", max_length=500)
    kind: Literal["start", "process", "decision", "end"] = "process"


class WorkspaceAgentFlowEdge(BaseModel):
    model_config = ConfigDict(extra="ignore")

    source: str = Field(min_length=1, max_length=40)
    target: str = Field(min_length=1, max_length=40)
    label: str = Field(default="", max_length=80)


class WorkspaceAgentFlowchart(BaseModel):
    model_config = ConfigDict(extra="ignore")

    nodes: list[WorkspaceAgentFlowNode] = Field(default_factory=list, max_length=30)
    edges: list[WorkspaceAgentFlowEdge] = Field(default_factory=list, max_length=60)


class WorkspaceAgentOutput(BaseModel):
    """七个助手 Agent 共用的结构化输出契约。"""

    model_config = ConfigDict(extra="ignore")

    schema_version: str = "2026-12-15.2"
    title: str = Field(min_length=1, max_length=200)
    summary: str = Field(min_length=1, max_length=4000)
    sections: list[WorkspaceAgentSection] = Field(min_length=1, max_length=20)
    tables: list[WorkspaceAgentTable] = Field(default_factory=list, max_length=8)
    timeline: list[WorkspaceAgentTimelineItem] = Field(default_factory=list, max_length=40)
    flowchart: WorkspaceAgentFlowchart = Field(default_factory=WorkspaceAgentFlowchart)
    used_sources: list[str] = Field(default_factory=list, max_length=30)
    next_actions: list[str] = Field(default_factory=list, max_length=20)
    unresolved_questions: list[str] = Field(default_factory=list, max_length=30)
    confidence: Literal["high", "medium", "low"] = "medium"


class WorkspaceAgentRunRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    agent_id: str = Field(min_length=1, max_length=50)
    agent_name: str = Field(default="", max_length=80)
    question: str = Field(min_length=1, max_length=20000)
    mode: Literal["local", "remote"] = "local"
    model: str | None = Field(default=None, max_length=200)
    history: list[dict[str, str]] = Field(default_factory=list, max_length=30)
    attachments: list[dict[str, str]] = Field(default_factory=list, max_length=10)
    system_prompt: str = Field(default="", max_length=20000)
    context: str = Field(default="", max_length=20000)
    case_id: str | None = Field(default=None, max_length=120)
    case_name: str | None = Field(default=None, max_length=200)
    params: dict[str, str] = Field(default_factory=dict)
    knowledge: Literal["none", "case", "all"] = "case"
    skills: list[str] = Field(default_factory=list, max_length=50)
    mcp_servers: list[str] = Field(default_factory=list, max_length=50)
    max_tokens: int = Field(default=12000, ge=1024, le=16000)

    @field_validator("agent_id")
    @classmethod
    def valid_agent(cls, value: str) -> str:
        if value not in AGENT_IDS:
            raise ValueError("未知 Agent")
        return value

    @field_validator("params")
    @classmethod
    def clean_params(cls, value: dict[str, str]) -> dict[str, str]:
        return {str(key)[:120]: str(item)[:2000] for key, item in value.items() if str(key).strip()}


def _first_param(params: dict[str, str], keys: tuple[str, ...]) -> str:
    for key in keys:
        value = str(params.get(key) or "").strip()
        if value and value not in {"全部法规", "全部版本", "全部主体", "全部法院", "全部区域", "不限年份", "自动判断"}:
            return value
    return ""


def _query_text(payload: WorkspaceAgentRunRequest) -> str:
    value = _first_param(
        payload.params,
        ("keyword", "question", "requirements", "focus", "analysis", "text"),
    )
    if value:
        return value[:500]
    lines = []
    for line in payload.question.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("请执行") or stripped.startswith("关联案件") or stripped.startswith("预设参数"):
            continue
        lines.append(stripped)
    return ("；".join(lines) or payload.question).strip()[:500]


def _year(value: str) -> int | None:
    match = re.search(r"(19|20)\d{2}", value or "")
    return int(match.group(0)) if match else None


def _case_filters(params: dict[str, str]) -> dict[str, Any]:
    year_raw = str(params.get("year") or "").strip()
    start = _year(str(params.get("yearStart") or "")) or _year(year_raw)
    end = _year(str(params.get("yearEnd") or "")) or _year(year_raw)
    if start and end and start > end:
        start, end = end, start
    court = str(params.get("court") or "").strip()
    if court in {"", "全部法院"}:
        court = ""
    cause = str(params.get("cause") or "").strip()
    return {
        "year_from": start,
        "year_to": end,
        "court": court[:200],
        "cause": cause[:200],
    }


def _strip_snippet(text: Any, limit: int = 800) -> str:
    value = re.sub(r"\s+", " ", str(text or "")).strip()
    return value[:limit]


class WorkspaceAgentExecutor:
    """创建并异步执行 workspace_agent 运行。"""

    def __init__(
        self,
        *,
        store: AgentRunStore,
        gateway: Any,
        model: AgentModelClient,
        knowledge: KnowledgeRepository,
    ) -> None:
        self.store = store
        self.gateway = gateway
        self.model = model
        self.knowledge = knowledge
        self._tasks: set[asyncio.Task[Any]] = set()

    def start(self, payload: WorkspaceAgentRunRequest) -> str:
        run_id = uuid.uuid4().hex
        attempt_id = uuid.uuid4().hex
        agent_name = payload.agent_name or payload.agent_id
        self.store.initialize()
        self.store.create_run(
            task_id=f"workspace-{run_id[:12]}",
            attempt_id=attempt_id,
            case_id=payload.case_id or "workspace",
            workflow="workspace_agent",
            thread_id=attempt_id,
            run_id=run_id,
            resource_title=f"{agent_name}：{payload.question.splitlines()[0][:80]}",
            input_snapshot={
                "agent_id": payload.agent_id,
                "agent_name": agent_name,
                "question": payload.question[:500],
                "case_name": payload.case_name,
                "mode": payload.mode,
                "model": payload.model,
                "history_count": len(payload.history),
                "attachment_count": len(payload.attachments),
            },
        )
        task = asyncio.create_task(self._execute(run_id, payload))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return run_id

    def _event(
        self,
        run_id: str,
        event_type: str,
        message: str,
        *,
        node: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> None:
        self.store.append_event(
            run_id,
            event_type=event_type,
            message=message,
            node=node,
            payload=payload or {},
        )

    def _plan(self, payload: WorkspaceAgentRunRequest) -> list[str]:
        tools = list(AGENT_BASE_TOOLS.get(payload.agent_id, ()))
        if payload.agent_id == "smart-search":
            scope = str(payload.params.get("scope") or "").strip()
            if scope == "仅法规":
                tools = [tool for tool in tools if tool != "case_search"]
            elif scope == "仅案例":
                tools = [tool for tool in tools if tool != "law_search"]
        if payload.knowledge == "all" or (payload.knowledge == "case" and payload.case_id):
            if "knowledge_search" not in tools:
                tools.insert(0, "knowledge_search")
        else:
            tools = [tool for tool in tools if tool != "knowledge_search"]
        return [tool for tool in tools if tool in TOOL_LABELS]

    async def _execute(self, run_id: str, payload: WorkspaceAgentRunRequest) -> None:
        agent_name = payload.agent_name or payload.agent_id
        self.store.update_run(run_id, status="running", started_at=utc_now())
        self._event(
            run_id,
            "run_started",
            f"开始执行「{agent_name}」Agent 任务",
            node="start",
            payload={"agent_id": payload.agent_id, "mode": payload.mode},
        )
        try:
            tools = self._plan(payload)
            labels = [TOOL_LABELS[tool] for tool in tools]
            step_labels = ["任务解析", *(labels or ["无检索工具"]), "结构化生成", "结果校验与整理"]
            self._event(
                run_id,
                "plan",
                f"执行计划：{' → '.join(step_labels)}",
                node="plan",
                payload={"steps": step_labels, "tools": tools},
            )

            query = _query_text(payload)
            sources: list[dict[str, Any]] = []
            warnings: list[str] = []
            for tool in tools:
                tool_sources, warning = await self._run_tool(run_id, tool, payload, query, len(sources))
                if warning:
                    warnings.append(warning)
                sources.extend(tool_sources)

            self._event(
                run_id,
                "model_call",
                "调用结构化模型生成结果（SLP /v1/agent/structured）",
                node="structured_generate",
                payload={
                    "model_role": "default",
                    "model": payload.model or "",
                    "source_count": len(sources),
                    "schema": "WorkspaceAgentOutput",
                },
            )
            output, meta = await self.model.generate(
                task=f"workspace_agent.{payload.agent_id}",
                schema=WorkspaceAgentOutput,
                messages=self._messages(payload, query, sources),
                model_role="default",
                max_tokens=max(payload.max_tokens, 12000),
                temperature=0.2,
                model=payload.model or None,
            )
            valid_handles = {source["handle"] for source in sources}
            used_sources = [handle for handle in output.used_sources if handle in valid_handles]
            if output.used_sources and len(used_sources) != len(output.used_sources):
                warnings.append("模型输出了未知来源编号，已过滤")
            if not used_sources and sources:
                used_sources = [source["handle"] for source in sources]
            selected_sources = [source for source in sources if source["handle"] in used_sources]

            result = {
                "schema_version": output.schema_version,
                "agent_id": payload.agent_id,
                "title": output.title,
                "summary": output.summary,
                "sections": [section.model_dump(mode="json") for section in output.sections],
                "tables": [table.model_dump(mode="json") for table in output.tables],
                "timeline": [item.model_dump(mode="json") for item in output.timeline],
                "flowchart": output.flowchart.model_dump(mode="json"),
                "sources": selected_sources,
                "used_sources": used_sources,
                "next_actions": output.next_actions,
                "unresolved_questions": output.unresolved_questions,
                "confidence": output.confidence,
                "warnings": warnings,
                "structured_mode": meta.get("mode"),
                "actual_model": meta.get("actual_model"),
            }
            self._event(
                run_id,
                "model_result",
                (
                    f"结构化输出完成：{len(output.sections)} 个章节、{len(output.tables)} 个表格、"
                    f"{len(output.timeline)} 条时间线、{len(output.flowchart.nodes)} 个流程节点、"
                    f"{len(selected_sources)} 条引用来源"
                ),
                node="structured_output",
                payload={
                    "section_count": len(output.sections),
                    "table_count": len(output.tables),
                    "timeline_count": len(output.timeline),
                    "flow_node_count": len(output.flowchart.nodes),
                    "source_count": len(selected_sources),
                    "actual_model": meta.get("actual_model"),
                    "mode": meta.get("mode"),
                    "confidence": output.confidence,
                },
            )
            self.store.update_run(
                run_id,
                status="completed",
                state={
                    "schema_version": output.schema_version,
                    "section_count": len(output.sections),
                    "table_count": len(output.tables),
                    "timeline_count": len(output.timeline),
                    "flow_node_count": len(output.flowchart.nodes),
                    "source_count": len(selected_sources),
                    "warning_count": len(warnings),
                },
                result=result,
                finished_at=utc_now(),
            )
            self._event(
                run_id,
                "run_completed",
                "任务完成，已返回结构化结果",
                node="finalize",
                payload={"structured": True},
            )
        except asyncio.CancelledError:
            self.store.update_run(
                run_id,
                status="cancelled",
                error="任务已取消",
                finished_at=utc_now(),
            )
            self._event(run_id, "run_cancelled", "任务已取消", node="cancelled")
            raise
        except Exception as error:  # noqa: BLE001 - 任务边界必须把失败写回运行记录
            detail = _strip_snippet(str(error) or type(error).__name__, 500)
            self.store.update_run(
                run_id,
                status="failed",
                error=detail,
                finished_at=utc_now(),
            )
            self._event(
                run_id,
                "run_failed",
                f"任务失败：{detail}",
                node="failed",
                payload={"error": detail},
            )

    async def _run_tool(
        self,
        run_id: str,
        tool: str,
        payload: WorkspaceAgentRunRequest,
        query: str,
        offset: int,
    ) -> tuple[list[dict[str, Any]], str]:
        label = TOOL_LABELS[tool]
        args = self._tool_args(tool, payload, query)
        self._event(
            run_id,
            "tool_call",
            f"调用工具：{label}",
            node=f"tool:{tool}",
            payload={"tool": tool, "label": label, "args": args},
        )
        try:
            items, warning = await self._call_tool(tool, payload, query)
        except CapabilityError as error:
            warning = str(error) or f"{label}暂不可用"
            items = []
        sources = []
        for index, item in enumerate(items, start=offset + 1):
            source = {"handle": f"S{index}", **item}
            sources.append(source)
        handles = [source["handle"] for source in sources]
        self._event(
            run_id,
            "tool_result",
            f"{label}返回 {len(sources)} 条可用结果" if sources else f"{label}未命中可用结果",
            node=f"tool:{tool}",
            payload={
                "tool": tool,
                "label": label,
                "count": len(sources),
                "handles": handles,
                "warning": warning,
            },
        )
        return sources, warning

    def _tool_args(self, tool: str, payload: WorkspaceAgentRunRequest, query: str) -> dict[str, Any]:
        if tool == "law_search":
            return {"query": query[:200], "limit": 5}
        if tool == "case_search":
            filters = _case_filters(payload.params)
            return {"query": query[:200], "limit": 5, **{k: v for k, v in filters.items() if v}}
        return {
            "query": query[:200],
            "scope": payload.knowledge,
            "case_id": payload.case_id or "",
            "limit": 5,
        }

    async def _call_tool(
        self,
        tool: str,
        payload: WorkspaceAgentRunRequest,
        query: str,
    ) -> tuple[list[dict[str, Any]], str]:
        if tool == "law_search":
            if not query.strip():
                return [], "检索问题为空，未执行法规检索"
            result = await self.gateway.search("law", {"query": query[:2000], "limit": 5, "filters": {}})
            authorities = parse_authorities(result, limit=5)
            items = [
                {
                    "source_type": "law",
                    "title": authority.title or f"{authority.law_name} {authority.article}".strip(),
                    "law_name": authority.law_name,
                    "article": authority.article,
                    "snippet": _strip_snippet(authority.snippet),
                    "locator": authority.locator,
                    "source_ref": authority.source_ref,
                }
                for authority in authorities
            ]
            return items, "" if items else "法规检索未命中可用法条，结果需人工核实"

        if tool == "case_search":
            if not query.strip():
                return [], "检索问题为空，未执行案例检索"
            filters = _case_filters(payload.params)
            result = await self.gateway.search(
                "judgments",
                {"query": query[:2000], "limit": 5, **{k: v for k, v in filters.items() if v is not None}},
            )
            raw_items = result.get("results") or result.get("items") or []
            items = []
            for raw in raw_items[:5]:
                if not isinstance(raw, dict):
                    continue
                snippet = raw.get("excerpt") or raw.get("content") or raw.get("snippet") or ""
                title = str(raw.get("title") or "").strip() or "裁判文书"
                locator = raw.get("locator") if isinstance(raw.get("locator"), dict) else {}
                source_ref = raw.get("source_ref") if isinstance(raw.get("source_ref"), dict) else {}
                items.append(
                    {
                        "source_type": "case",
                        "title": title[:300],
                        "snippet": _strip_snippet(snippet),
                        "locator": locator,
                        "source_ref": source_ref,
                    }
                )
            if not items:
                error = result.get("error") if isinstance(result.get("error"), dict) else {}
                warning = str(error.get("message") or "案例检索未命中可用结果")
                return [], warning
            return items, ""

        # knowledge_search
        if not query.strip():
            return [], "知识库检索问题为空"
        raw_results = self.knowledge.search(query[:60], limit=10)
        items = []
        for raw in raw_results:
            if payload.knowledge == "case" and payload.case_id and raw.get("case_id") != payload.case_id:
                continue
            case_name = str(raw.get("case_name") or "")
            title = str(raw.get("title") or "案件材料")
            items.append(
                {
                    "source_type": "material" if raw.get("kind") == "material_segment" else "evidence",
                    "title": (f"{case_name} · {title}" if case_name else title)[:300],
                    "snippet": _strip_snippet(raw.get("snippet")),
                    "locator": raw.get("locator") if isinstance(raw.get("locator"), dict) else {},
                    "source_ref": {
                        "case_id": raw.get("case_id"),
                        "source_id": raw.get("source_id"),
                        "kind": raw.get("kind"),
                    },
                }
            )
            if len(items) >= 5:
                break
        return items, "" if items else "知识库检索未命中可用材料片段"

    def _messages(
        self,
        payload: WorkspaceAgentRunRequest,
        query: str,
        sources: list[dict[str, Any]],
    ) -> list[dict[str, str]]:
        system_prompt = payload.system_prompt.strip() or DEFAULT_SYSTEM_PROMPT
        system_content = f"{system_prompt}\n\n{STRUCTURED_OUTPUT_RULES}"
        if payload.skills:
            system_content += f"\n\n启用的 Skills：{'、'.join(payload.skills[:20])}"

        source_lines = []
        for source in sources:
            source_type = source.get("source_type") or "source"
            title = source.get("title") or ""
            snippet = source.get("snippet") or ""
            source_lines.append(f"{source['handle']}｜{source_type}｜{title}｜{snippet}")
        sources_block = "\n".join(source_lines) if source_lines else "（本次没有检索到可用来源；不得编造来源或法条）"

        attachments = []
        for attachment in payload.attachments[:5]:
            name = str(attachment.get("name") or "附件")
            text = str(attachment.get("text") or "")[:5000]
            attachments.append(f"【附件 {name}】\n{text}")
        attachment_block = "\n\n".join(attachments)

        user_content = (
            f"【任务上下文】\n{payload.context or '无'}\n\n"
            f"【检索关键词】\n{query or '无'}\n\n"
            f"【可用来源】\n{sources_block}\n\n"
            f"【用户任务】\n{payload.question}"
        )
        if attachment_block:
            user_content += f"\n\n{attachment_block}"

        messages: list[dict[str, str]] = [{"role": "system", "content": system_content}]
        for item in payload.history[-8:]:
            role = str(item.get("role") or "")
            content = str(item.get("content") or "")
            if role in {"user", "assistant"} and content.strip():
                messages.append({"role": role, "content": content[:4000]})
        messages.append({"role": "user", "content": user_content})
        return messages
