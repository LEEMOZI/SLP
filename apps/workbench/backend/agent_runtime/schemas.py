"""Agent Runtime 数据契约。

原则：
- 契约由 SLP 代码定义并版本化，模型只负责填充字段。
- 模型输出与业务校验分离：本文件的模型只约束结构与枚举。
- 条款定位、法条来源等可追溯信息保留独立字段，不塞进自然语言。
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

AGENT_SCHEMA_VERSION = "2026-12-12.1"

RiskLevel = Literal["高危", "中等", "提示"]
RiskLevelCode = Literal["HIGH", "MEDIUM", "LOW"]
RunStatus = Literal[
    "queued",
    "running",
    "waiting_approval",
    "approved",
    "rejected",
    "completed",
    "failed",
    "cancelled",
    "recovery_pending",
]


class ClauseRef(BaseModel):
    """合同条款锚点；clause_id 由确定性解析器生成，模型不得自行发明。"""

    clause_id: str = Field(min_length=1, max_length=64)
    sequence: int = Field(ge=1)
    number: str = Field(default="", max_length=40)
    title: str = Field(default="", max_length=120)
    text: str = Field(min_length=1)
    start: int = Field(default=0, ge=0)
    end: int = Field(default=0, ge=0)


class LegalAuthority(BaseModel):
    """检索得到的法律依据；handle 用于正文引用与回溯。"""

    handle: str = Field(pattern=r"^L[1-9][0-9]*$")
    law_name: str = Field(default="", max_length=120)
    article: str = Field(default="", max_length=40)
    title: str = Field(default="", max_length=300)
    snippet: str = Field(default="", max_length=2000)
    source_ref: dict[str, Any] = Field(default_factory=dict)
    locator: dict[str, Any] = Field(default_factory=dict)
    verified: bool = False


class RiskFinding(BaseModel):
    """单条结构化风险。字段语义与 review_issues 表对齐。"""

    model_config = ConfigDict(extra="ignore")

    clause_id: str = Field(min_length=1, max_length=64)
    clause_number: str = Field(default="", max_length=40)
    risk_level: RiskLevel
    risk_type: str = Field(default="", max_length=80)
    original_text: str = Field(min_length=1, max_length=4000)
    risk_description: str = Field(min_length=1, max_length=4000)
    suggestion: str = Field(min_length=1, max_length=2000)
    suggested_text: str = Field(default="", max_length=8000)
    legal_basis: str = Field(default="", max_length=2000)
    confidence: Literal["high", "medium", "low"] = "medium"
    requires_human_review: bool = True


class ContractReviewAnalysis(BaseModel):
    """合同审查模型输出契约（v1）。"""

    model_config = ConfigDict(extra="ignore")

    schema_version: str = AGENT_SCHEMA_VERSION
    summary: str = Field(min_length=1, max_length=4000)
    risks: list[RiskFinding] = Field(default_factory=list, max_length=50)
    missing_clauses: list[str] = Field(default_factory=list, max_length=30)
    unresolved_questions: list[str] = Field(default_factory=list, max_length=30)


class DraftSection(BaseModel):
    """法律文书正文的一个章节；不含当事人、诉求、证据清单、落款。"""

    model_config = ConfigDict(extra="ignore")

    heading: str = Field(min_length=1, max_length=80)
    content: str = Field(min_length=1, max_length=30000)
    legal_basis: str = Field(default="", max_length=2000)


class DraftEvidence(BaseModel):
    model_config = ConfigDict(extra="ignore")

    name: str = Field(min_length=1, max_length=200)
    source: str = Field(default="", max_length=200)
    purpose: str = Field(default="", max_length=500)


class LegalDraftAnalysis(BaseModel):
    """法律文书起草模型输出契约（v1）。"""

    model_config = ConfigDict(extra="ignore")

    schema_version: str = AGENT_SCHEMA_VERSION
    title: str = Field(min_length=1, max_length=160)
    parties: str = Field(min_length=1, max_length=3000)
    claims: list[str] = Field(default_factory=list, max_length=30)
    facts_summary: str = Field(min_length=1, max_length=8000)
    sections: list[DraftSection] = Field(min_length=1, max_length=30)
    evidence: list[DraftEvidence] = Field(default_factory=list, max_length=50)
    authorities: list[str] = Field(default_factory=list, max_length=30)
    unresolved_questions: list[str] = Field(default_factory=list, max_length=30)


class ValidationIssue(BaseModel):
    code: str = Field(min_length=1, max_length=80)
    severity: Literal["error", "warning"]
    message: str = Field(min_length=1, max_length=500)
    risk_index: int | None = Field(default=None, ge=0)
    clause_id: str | None = Field(default=None, max_length=64)


class ValidationReport(BaseModel):
    passed: bool
    issues: list[ValidationIssue] = Field(default_factory=list)
    checked_at: str


class AgentRun(BaseModel):
    id: str
    task_id: str
    attempt_id: str
    case_id: str
    review_id: str | None = None
    document_id: str | None = None
    resource_title: str | None = None
    workflow: str
    status: RunStatus
    thread_id: str
    input_snapshot: dict[str, Any] = Field(default_factory=dict)
    state: dict[str, Any] = Field(default_factory=dict)
    result: dict[str, Any] | None = None
    error: str | None = None
    created_at: str
    updated_at: str
    started_at: str | None = None
    finished_at: str | None = None


class AgentEvent(BaseModel):
    id: int
    run_id: str
    sequence: int
    type: str
    node: str | None = None
    message: str
    payload: dict[str, Any] = Field(default_factory=dict)
    created_at: str


class AgentRunDetail(BaseModel):
    run: AgentRun
    events: list[AgentEvent] = Field(default_factory=list)


class AgentEventList(BaseModel):
    items: list[AgentEvent]
    total: int


class AgentRunList(BaseModel):
    items: list[AgentRun]
    total: int
    counts: dict[str, int] = Field(default_factory=dict)


class AgentResumeRequest(BaseModel):
    decision: Literal["approve", "reject"]
    comment: str = Field(default="", max_length=2000)


class AgentExecutionResult(BaseModel):
    state: dict[str, Any] = Field(default_factory=dict)
    interrupted: bool = False
    interrupts: list[dict[str, Any]] = Field(default_factory=list)
    last_node: str | None = None
