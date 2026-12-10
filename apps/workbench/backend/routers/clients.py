"""clients router - 客户管理"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/clients", tags=["clients"])


@router.post("", response_model=dict)
def create_client():
    """创建客户"""
    pass


@router.get("", response_model=dict)
def list_clients():
    """列出客户"""
    pass


@router.get("/{client_id}", response_model=dict)
def get_client(client_id: str):
    """获取客户详情"""
    pass


@router.put("/{client_id}", response_model=dict)
def update_client(client_id: str):
    """更新客户"""
    pass
