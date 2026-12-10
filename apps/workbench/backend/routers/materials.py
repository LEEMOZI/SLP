"""materials router - 材料管理"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/materials", tags=["materials"])


@router.post("", response_model=dict)
def upload_material():
    """上传材料"""
    pass


@router.get("/{material_id}", response_model=dict)
def get_material(material_id: str):
    """获取材料详情"""
    pass


@router.get("/{material_id}/original")
def get_material_original(material_id: str):
    """获取材料原始文件"""
    pass
