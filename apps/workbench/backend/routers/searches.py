"""searches router - 智能检索"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/searches", tags=["searches"])


@router.post("", response_model=dict)
def create_search():
    """创建检索任务"""
    pass


@router.get("/{search_id}", response_model=dict)
def get_search(search_id: str):
    """获取检索详情"""
    pass


@router.get("/{search_id}/evidence/{evidence_id}", response_model=dict)
def get_evidence(search_id: str, evidence_id: str):
    """获取证据详情"""
    pass
