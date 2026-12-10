"""templates router - 模板管理"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/templates", tags=["templates"])


@router.get("", response_model=dict)
def list_templates():
    """列出模板"""
    pass


@router.post("", response_model=dict)
def create_template():
    """创建模板"""
    pass


@router.get("/{template_id}", response_model=dict)
def get_template(template_id: str):
    """获取模板详情"""
    pass


@router.post("/{template_id}/versions", response_model=dict)
def add_template_version(template_id: str):
    """添加模板版本"""
    pass
