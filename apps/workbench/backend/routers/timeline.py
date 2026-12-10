"""timeline router - 时间线"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/cases/{case_id}/timeline", tags=["timeline"])


@router.get("", response_model=list)
def get_timeline(case_id: str):
    """获取案件时间线"""
    pass
