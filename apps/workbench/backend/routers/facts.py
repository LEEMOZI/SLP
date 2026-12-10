"""facts router - 事实表管理"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/cases/{case_id}/fact-sheets", tags=["facts"])


@router.get("", response_model=dict)
def list_fact_sheets(case_id: str):
    """列出事实表"""
    pass


@router.get("/latest", response_model=dict)
def latest_fact_sheet(case_id: str):
    """获取最新事实表"""
    pass


@router.post("", response_model=dict)
def create_fact_sheet(case_id: str):
    """创建事实表"""
    pass


@router.post("/{sheet_id}/confirm", response_model=dict)
def confirm_fact_sheet(case_id: str, sheet_id: str):
    """确认事实表"""
    pass
