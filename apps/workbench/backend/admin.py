"""admin.py - 管理员功能（备份入口）"""

from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, HTTPException

from .tasks import new_id

router = APIRouter(prefix="/api/admin", tags=["admin"])


@router.post("/backup")
async def create_backup(background_tasks: BackgroundTasks):
    """创建数据库备份（异步执行）"""
    from . import backup_workbench

    db_path = Path.home() / ".slp-workbench" / "dev" / "workbench.db"

    if not db_path.exists():
        raise HTTPException(status_code=404, detail="数据库不存在")

    # 异步执行备份任务
    backup_task_id = new_id()
    background_tasks.add_task(backup_workbench.main)

    return {
        "task_id": backup_task_id,
        "status": "queued",
        "message": "备份任务已加入队列",
    }


@router.get("/backup-status")
def get_backup_status():
    """获取备份状态"""
    # 简化实现：返回备份目录信息
    backup_dir = Path.home() / ".slp-workbench" / "backups"

    if not backup_dir.exists():
        return {
            "has_backups": False,
            "backup_count": 0,
            "latest_backup": None,
        }

    backups = sorted(backup_dir.glob("workbench-*.db"), key=lambda p: p.name, reverse=True)

    return {
        "has_backups": len(backups) > 0,
        "backup_count": len(backups),
        "latest_backup": backups[0].name if backups else None,
    }
