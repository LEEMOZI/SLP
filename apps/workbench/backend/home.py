from pydantic import BaseModel

from .cases import Case
from .consultations import Consultation
from .health import ReadinessReport


class HomeCounts(BaseModel):
    todos: int
    active_tasks: int
    unconfirmed_outputs: int
    failed_materials: int


class Home(BaseModel):
    """首页聚合（R2）：最近案件 / 进行中咨询 / 待办计数 / 服务状态。"""

    recent_cases: list[Case]
    open_consultations: list[Consultation]
    counts: HomeCounts
    services: ReadinessReport
