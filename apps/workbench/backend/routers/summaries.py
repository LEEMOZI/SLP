"""summaries router - 研究摘要"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/summaries", tags=["summaries"])


@router.post("", response_model=dict)
def create_summary():
    """创建摘要任务"""
    pass


@router.get("/{summary_id}", response_model=dict)
def get_summary(summary_id: str):
    """获取摘要详情"""
    pass


@router.put("/{summary_id}/sources", response_model=dict)
def update_summary_sources(summary_id: str):
    """更新摘要来源"""
    pass


@router.post("/{summary_id}/generate", response_model=dict)
def generate_summary(summary_id: str):
    """生成摘要"""
    pass


@router.post("/{summary_id}/confirm", response_model=dict)
def confirm_summary(summary_id: str):
    """确认摘要"""
    pass
