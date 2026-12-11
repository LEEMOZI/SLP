"""文件总览：把「本地上传材料」与「任务生成交付物」汇成一个索引。

边界：
- 只读索引，不复制文件、不迁移、不改写 storage_key；
- 打开交给系统默认应用，编辑保存仍写回原文件；
- 解析结果、检索证据等数据库内容不在文件列表内。
"""

from __future__ import annotations

import re
from datetime import datetime, UTC
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from .db import connect as db_connect

SOURCE_UPLOAD = "upload"
SOURCE_GENERATED = "generated"
SOURCES = ("all", SOURCE_UPLOAD, SOURCE_GENERATED)

# 列表筛选按常见办公类型分组，标签一次覆盖多个扩展名
EXT_GROUPS = {
    "doc": {"doc", "docx"},
    "ppt": {"ppt", "pptx"},
    "xls": {"xls", "xlsx"},
    "pdf": {"pdf"},
    "wps": {"wps", "et", "dps"},
    "image": {"jpg", "jpeg", "png", "gif", "webp", "bmp", "tif", "tiff"},
    "text": {"txt", "md"},
}
EXT_TO_GROUP = {ext: group for group, exts in EXT_GROUPS.items() for ext in exts}

CATEGORY_LABELS = {
    "summary": "研究摘要",
    "contract_review": "合同审查",
    "litigation_document": "诉讼文书",
    "redline": "修订稿",
    "template_export": "模板导出",
}

KIND_TAGS = {
    "contract_review": "review",
    "litigation_document": "litigation",
    "redline": "redline",
    "template_export": "export",
}


class FileEntry(BaseModel):
    id: str
    source: Literal["upload", "generated"]
    name: str
    filename: str
    ext: str
    type_group: str
    size_bytes: int
    created_at: str
    modified_at: str
    path: str
    case_id: str
    case_name: str
    category: str
    version: int | None = None
    status: str | None = None
    available: bool
    storage_hint: str


class FileEntryList(BaseModel):
    items: list[FileEntry]
    total: int
    uploads: int
    generated: int
    exts: dict[str, int]


class FileLibraryError(Exception):
    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


def _safe_name(value: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\s]+', "_", value or "").strip("._")
    return cleaned[:120] or "export"


class FileLibrary:
    def __init__(self, db_path: Path, data_dir: Path) -> None:
        self.db_path = db_path
        self.files_root = (data_dir / "files").resolve()

    # ---------- 磁盘 ----------
    def _candidate_path(self, storage_key: str) -> Path | None:
        try:
            path = (self.files_root / storage_key).resolve()
            path.relative_to(self.files_root)
        except (OSError, ValueError):
            return None
        return path

    def _file_meta(self, storage_key: str, fallback: str) -> tuple[bool, str, str]:
        """返回（是否存在、绝对路径、修改时间）。文件缺失时仍保留原路径。"""
        path = self._candidate_path(storage_key)
        if path is None:
            return False, "", fallback
        try:
            if not path.is_file():
                return False, str(path), fallback
            modified = datetime.fromtimestamp(path.stat().st_mtime, tz=UTC)
        except OSError:
            return False, str(path), fallback
        return (
            True,
            str(path),
            modified.isoformat(timespec="milliseconds").replace("+00:00", "Z"),
        )

    def _existing_path(self, storage_key: str) -> Path | None:
        exists, path, _ = self._file_meta(storage_key, "")
        return Path(path) if exists else None

    # ---------- 索引 ----------
    def _upload_entries(self) -> list[FileEntry]:
        with db_connect(self.db_path) as connection:
            rows = connection.execute(
                """
                SELECT m.id, m.original_name, m.format, m.size_bytes,
                       m.storage_key, m.created_at, m.case_id, c.name AS case_name
                FROM materials m JOIN cases c ON c.id = m.case_id
                """
            ).fetchall()
        entries: list[FileEntry] = []
        for row in rows:
            created_at = str(row["created_at"])
            available, path, modified_at = self._file_meta(row["storage_key"], created_at)
            ext = str(row["format"]).lower()
            entries.append(
                FileEntry(
                    id=f"{SOURCE_UPLOAD}:{row['id']}",
                    source=SOURCE_UPLOAD,
                    name=row["original_name"],
                    filename=row["original_name"],
                    ext=ext,
                    type_group=EXT_TO_GROUP.get(ext, ext),
                    size_bytes=int(row["size_bytes"]),
                    created_at=created_at,
                    modified_at=modified_at,
                    path=path,
                    case_id=row["case_id"],
                    case_name=row["case_name"],
                    category="材料",
                    available=available,
                    storage_hint=row["storage_key"],
                )
            )
        return entries

    def _generated_entries(self) -> list[FileEntry]:
        with db_connect(self.db_path) as connection:
            rows = connection.execute(
                """
                SELECT d.id, d.summary_title, d.format, d.kind, d.version_number,
                       d.status, d.size_bytes, d.storage_key, d.exported_at,
                       d.case_id, c.name AS case_name
                FROM delivery_versions d JOIN cases c ON c.id = d.case_id
                """
            ).fetchall()
        entries: list[FileEntry] = []
        for row in rows:
            fmt = str(row["format"])
            ext = "md" if fmt == "markdown" else "docx"
            kind = str(row["kind"] or "summary")
            tag = KIND_TAGS.get(kind, "summary")
            filename = f"{_safe_name(row['summary_title'])}_v{row['version_number']}_{tag}_{row['status']}.{ext}"
            created_at = str(row["exported_at"])
            available, path, modified_at = self._file_meta(row["storage_key"], created_at)
            entries.append(
                FileEntry(
                    id=f"{SOURCE_GENERATED}:{row['id']}",
                    source=SOURCE_GENERATED,
                    name=str(row["summary_title"]),
                    filename=filename,
                    ext=ext,
                    type_group=EXT_TO_GROUP.get(ext, ext),
                    size_bytes=int(row["size_bytes"]),
                    created_at=created_at,
                    modified_at=modified_at,
                    path=path,
                    case_id=row["case_id"],
                    case_name=row["case_name"],
                    category=CATEGORY_LABELS.get(kind, "任务生成"),
                    version=int(row["version_number"]),
                    status=str(row["status"]),
                    available=available,
                    storage_hint=row["storage_key"],
                )
            )
        return entries

    @staticmethod
    def _matches_type(entry: FileEntry, target: str) -> bool:
        if not target:
            return True
        if target in EXT_GROUPS:
            return entry.ext in EXT_GROUPS[target]
        return entry.ext == target

    def list(
        self,
        *,
        query: str = "",
        source: str = "all",
        ext: str = "",
        case_id: str | None = None,
    ) -> FileEntryList:
        if source not in SOURCES:
            raise FileLibraryError("source 只能是 all/upload/generated")
        lookup = (query or "").strip().lower()
        target_type = (ext or "").strip().lower()

        entries = self._upload_entries() + self._generated_entries()

        # 先按搜索/案件收窄；标签计数要覆盖两个来源，类型分面只覆盖当前来源
        matched = [
            entry
            for entry in entries
            if (not case_id or entry.case_id == case_id)
            and (
                not lookup
                or lookup
                in " ".join(
                    [
                        entry.name,
                        entry.filename,
                        entry.case_name,
                        entry.category,
                        entry.storage_hint,
                    ]
                ).lower()
            )
        ]
        uploads = sum(1 for entry in matched if entry.source == SOURCE_UPLOAD)
        generated = sum(1 for entry in matched if entry.source == SOURCE_GENERATED)

        scoped = [entry for entry in matched if source == "all" or entry.source == source]
        groups: dict[str, int] = {}
        for entry in scoped:
            key = EXT_TO_GROUP.get(entry.ext, entry.ext)
            groups[key] = groups.get(key, 0) + 1

        items = [entry for entry in scoped if self._matches_type(entry, target_type)]
        items.sort(key=lambda entry: entry.modified_at, reverse=True)
        return FileEntryList(
            items=items,
            total=len(items),
            uploads=uploads,
            generated=generated,
            exts=groups,
        )

    # ---------- 打开 / 下载 ----------
    def resolve(self, file_id: str) -> tuple[Path, str]:
        source, separator, raw_id = (file_id or "").partition(":")
        if not separator or not raw_id:
            raise FileLibraryError("文件标识无效")
        storage_key: str | None = None
        filename = ""
        with db_connect(self.db_path) as connection:
            if source == SOURCE_UPLOAD:
                row = connection.execute(
                    "SELECT original_name, storage_key FROM materials WHERE id = ?",
                    (raw_id,),
                ).fetchone()
                if row is not None:
                    storage_key = row["storage_key"]
                    filename = row["original_name"]
            elif source == SOURCE_GENERATED:
                row = connection.execute(
                    """
                    SELECT summary_title, format, kind, version_number, status, storage_key
                    FROM delivery_versions WHERE id = ?
                    """,
                    (raw_id,),
                ).fetchone()
                if row is not None:
                    storage_key = row["storage_key"]
                    ext = "md" if row["format"] == "markdown" else "docx"
                    tag = KIND_TAGS.get(str(row["kind"] or "summary"), "summary")
                    filename = (
                        f"{_safe_name(row['summary_title'])}_v{row['version_number']}_{tag}_{row['status']}.{ext}"
                    )
            else:
                raise FileLibraryError("文件标识无效")

        if storage_key is None:
            raise FileLibraryError("文件记录不存在")
        path = self._existing_path(storage_key)
        if path is None:
            raise FileLibraryError("文件已不在原存储路径")
        return path, filename
