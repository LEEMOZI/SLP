"""H2 提醒：前端 API 路由"""

from fastapi import APIRouter

from .deadlines import DeadlineRepository

router = APIRouter(prefix="/api/reminders", tags=["reminders"])


@router.get("/unread-count")
def get_unread_reminders_count():
    """获取未读提醒数量"""
    repository = DeadlineRepository()
    return {"count": repository.count_unread()}


@router.get("/reminders")
def get_reminders():
    """获取提醒列表"""
    repository = DeadlineRepository()
    return repository.list_all()


@router.post("/check-and-notify")
def check_and_notify():
    """检查并发送提醒（手动触发）"""
    # TODO: 调用 Tauri 通知 API
    # 这里先返回成功
    return {"status": "ok", "message": "提醒检查已触发"}
