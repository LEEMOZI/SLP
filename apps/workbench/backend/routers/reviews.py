"""reviews router - 合同审查"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/reviews", tags=["reviews"])


@router.post("", response_model=dict)
def create_review():
    """创建审查任务"""
    pass


@router.get("/{review_id}", response_model=dict)
def get_review(review_id: str):
    """获取审查详情"""
    pass


@router.post("/{review_id}/confirm", response_model=dict)
def confirm_review(review_id: str):
    """确认审查"""
    pass


@router.post("/{review_id}/generate", response_model=dict)
def generate_review(review_id: str):
    """生成审查"""
    pass
