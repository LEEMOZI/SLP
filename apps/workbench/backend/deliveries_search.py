"""deliveries_search.py - 交付物中心：全局查询接口"""

from fastapi import APIRouter

from .delivery import DeliveryRepository

router = APIRouter(prefix="/api/deliveries", tags=["deliveries"])


@router.get("", response_model=dict)
def list_deliveries(
    case_id: str | None = None,
    task_id: str | None = None,
    delivery_type: str | None = None,
    limit: int = 20,
    offset: int = 0,
):
    """全局查询交付物（支持按案件/任务/类型过滤）"""
    repo = DeliveryRepository()

    # 构建过滤条件
    filters = {}
    if case_id:
        filters["case_id"] = case_id
    if task_id:
        filters["task_id"] = task_id
    if delivery_type:
        filters["delivery_type"] = delivery_type

    # 查询交付物
    items, total = repo.list_deliveries(
        filters=filters,
        limit=limit,
        offset=offset,
    )

    return {
        "items": items,
        "total": total,
        "limit": limit,
        "offset": offset,
    }


@router.get("/{delivery_id}", response_model=dict)
def get_delivery(delivery_id: str):
    """获取交付物详情"""
    repo = DeliveryRepository()
    delivery = repo.get_delivery(delivery_id)
    if delivery is None:
        from fastapi import HTTPException

        raise HTTPException(status_code=404, detail="交付物不存在")
    return delivery
