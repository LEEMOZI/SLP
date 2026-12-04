from typing import List, Optional

from pydantic import BaseModel, Field

from .summaries import SourceReference


class TemplateDefinition(BaseModel):
    id: str
    name: str
    description: str
    task_type: str
    model_role: Optional[str] = None
    required_inputs: List[str] = Field(default_factory=list)
    available: bool = True
    unavailable_reason: Optional[str] = None


class TemplateList(BaseModel):
    items: List[TemplateDefinition]
    total: int


class TemplateTaskCreate(BaseModel):
    title: Optional[str] = None
    question: Optional[str] = None
    sources: List[SourceReference] = Field(default_factory=list)
    material_id: Optional[str] = None
    contract_type: str = ""
    focus_points: str = ""
    doc_type: Optional[str] = None
    parties: str = ""
    claims: str = ""
    facts: str = ""


LITIGATION_TITLES = {
    "complaint": "民事起诉状（初稿）",
    "defense": "答辩状（初稿）",
    "representation": "代理词（初稿）",
    "legal_opinion": "法律意见书（初稿）",
}

# R2 任务模板：只登记已经接通的生成链路；未接通的模板显式标记不可用，
# 创建时返回 422 template_unavailable，不做“生成空文档”之类静默降级。
_CATALOG = [
    TemplateDefinition(
        id="consultation-summary",
        name="咨询摘要",
        description="将咨询记录整理为结构化摘要。",
        task_type="summarize",
        available=False,
        unavailable_reason="生成器未接入：咨询记录尚无结构化生成链路（模型侧扩展后开放）",
    ),
    TemplateDefinition(
        id="material-inventory",
        name="材料清单",
        description="按材料名称、格式与解析状态生成清单。",
        task_type="summarize",
        available=False,
        unavailable_reason="生成器未接入：材料清单导出依赖材料归档格式（R3 提供）",
    ),
    TemplateDefinition(
        id="fact-timeline",
        name="事实时间线",
        description="从材料与证据中抽取事实并按时间排序。",
        task_type="summarize",
        available=False,
        unavailable_reason="生成器未接入：事实时间线依赖结构化事实抽取（R3 PoC-B 后评估）",
    ),
    TemplateDefinition(
        id="evidence-catalog",
        name="证据目录",
        description="按分组整理证据项、来源与证明目的。",
        task_type="summarize",
        available=False,
        unavailable_reason="生成器未接入：证据目录依赖证据项归档模型扩展",
    ),
    TemplateDefinition(
        id="legal-research",
        name="法律研究",
        description="基于所选证据或材料段落生成带引用的研究摘要。",
        task_type="summarize",
        model_role="research_summary",
        required_inputs=["sources"],
    ),
    TemplateDefinition(
        id="contract-review",
        name="合同审查",
        description="对指定合同材料做风险审查并生成修订建议。",
        task_type="review",
        model_role="contract_review",
        required_inputs=["material_id"],
    ),
    TemplateDefinition(
        id="litigation-draft",
        name="诉讼文书初稿",
        description="按文书类型与要素生成起诉状、答辩状、代理词或法律意见书初稿。",
        task_type="litigation",
        model_role="litigation_drafting",
        required_inputs=["doc_type", "title"],
    ),
]

_BY_ID = {item.id: item for item in _CATALOG}


def template_catalog() -> List[TemplateDefinition]:
    return list(_CATALOG)


def get_template(template_id: str) -> Optional[TemplateDefinition]:
    return _BY_ID.get(template_id)
