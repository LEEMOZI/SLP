from typing import List

from pydantic import BaseModel

from .cases import Case
from .consultations import Consultation
from .health import ReadinessReport


class HomeCounts(BaseModel):
    active_tasks: int
    unconfirmed_outputs: int
    failed_materials: int


class Home(BaseModel):
    """首页聚合（R2）：最近案件 / 进行中咨询 / 待办计数 / 服务状态。"""

    recent_cases: List[Case]
    open_consultations: List[Consultation]
    counts: HomeCounts
    services: ReadinessReport
