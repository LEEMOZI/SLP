"""delivery router - 交付管理"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/delivery", tags=["delivery"])


@router.post("", response_model=dict)
def create_delivery():
    """创建交付任务"""
    pass


@router.get("", response_model=list)
def list_deliveries():
    """列出交付"""
    pass


@router.get("/{delivery_id}", response_model=dict)
def get_delivery(delivery_id: str):
    """获取交付详情"""
    pass


@router.get("/{delivery_id}/download")
def download_delivery(delivery_id: str):
    """下载交付文件"""
    pass
