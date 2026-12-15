import os
import sqlite3
from pathlib import Path

from fastapi import APIRouter, HTTPException

from .. import storage_settings


def create_storage_settings_router(*, data_dir: Path) -> APIRouter:
    router = APIRouter()

    @router.get("/api/settings/storage")
    def get_storage_settings():
        stored = storage_settings.load_settings()
        env_override = bool(os.getenv("SLP_WORKBENCH_DATA_DIR"))
        return {
            "data_dir": str(Path(data_dir).expanduser()),
            "data_dir_next": str(Path(data_dir).expanduser()) if env_override else stored["data_dir"],
            "env_override": env_override,
            "backup": stored["backup"],
        }

    @router.put("/api/settings/storage/backup")
    def update_storage_backup(payload: dict):
        try:
            backup = storage_settings.update_backup(payload)
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
        return {"backup": backup}

    @router.put("/api/settings/storage/data-dir")
    def update_storage_data_dir(payload: dict):
        try:
            return storage_settings.change_data_dir(data_dir, payload.get("path"))
        except ValueError as error:
            raise HTTPException(status_code=400, detail=str(error)) from error
        except OSError as error:
            raise HTTPException(status_code=500, detail=f"数据迁移失败：{error}") from error

    @router.post("/api/settings/storage/backup-now")
    def create_storage_backup():
        try:
            return storage_settings.create_backup_now(data_dir)
        except (ValueError, OSError, sqlite3.Error) as error:
            raise HTTPException(status_code=500, detail=f"备份失败：{error}") from error

    return router
