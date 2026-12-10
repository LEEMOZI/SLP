"""litigation router - 诉讼文书"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/litigation", tags=["litigation"])


@router.post("", response_model=dict)
def create_litigation():
    """创建文书任务"""
    pass


@router.get("/{litigation_id}", response_model=dict)
def get_litigation(litigation_id: str):
    """获取文书详情"""
    pass


@router.post("/{litigation_id}/confirm", response_model=dict)
def confirm_litigation(litigation_id: str):
    """确认文书"""
    pass


@router.post("/{litigation_id}/generate", response_model=dict)
def generate_litigation(litigation_id: str):
    """生成文书"""
    pass
