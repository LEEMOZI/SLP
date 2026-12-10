"""consultations router - 咨询管理"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/consultations", tags=["consultations"])


@router.post("", response_model=dict)
def create_consultation():
    """创建咨询"""
    pass


@router.get("", response_model=dict)
def list_consultations():
    """列出咨询"""
    pass


@router.get("/{consultation_id}", response_model=dict)
def get_consultation(consultation_id: str):
    """获取咨询详情"""
    pass


@router.post("/{consultation_id}/convert", response_model=dict)
def convert_consultation(consultation_id: str):
    """转换为案件"""
    pass
