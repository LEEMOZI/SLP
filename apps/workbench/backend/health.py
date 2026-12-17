import asyncio
import os
import sqlite3
import time
from dataclasses import dataclass
from datetime import datetime, UTC
from pathlib import Path

import httpx
from pydantic import BaseModel


@dataclass(frozen=True)
class ServiceTarget:
    name: str
    label: str
    url: str


class ServiceHealth(BaseModel):
    name: str
    label: str
    status: str
    latency_ms: int
    detail: str
    checked_at: str


class DimensionHealth(BaseModel):
    """健康四状态维度（R1 安全项 10）：database / model / data_freshness。

    services 数组承载"服务可达"维度；本模型承载其余三个维度。
    """

    name: str
    label: str
    status: str
    detail: str
    checked_at: str


class ReadinessReport(BaseModel):
    status: str
    can_manage_cases: bool
    available_count: int
    total_count: int
    checked_at: str
    services: list[ServiceHealth]
    dimensions: list[DimensionHealth] = []


def utc_now() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _parse_iso(value: str) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(str(value))
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed


class HealthChecker:
    def __init__(
        self,
        targets: list[ServiceTarget] | None = None,
        timeout: float = 3.0,
        transport: httpx.BaseTransport | None = None,
        db_path: Path | None = None,
        freshness_days: int = 30,
    ):
        self.targets = targets or []
        self.timeout = timeout
        self.transport = transport
        self.db_path = Path(db_path) if db_path else None
        self.freshness_days = freshness_days
        self._payloads: dict[str, dict] = {}

    @classmethod
    def from_env(cls, db_path: Path | None = None) -> "HealthChecker":
        targets = [
            ServiceTarget(
                "law-search",
                "法规检索",
                os.getenv("SLP_LAW_SEARCH_URL", "http://127.0.0.1:8765").rstrip("/").removesuffix("/search")
                + "/health",
            ),
            ServiceTarget(
                "judgment-search",
                "类案检索",
                os.getenv("SLP_JUDGMENT_SEARCH_URL", "http://127.0.0.1:8766").rstrip("/").removesuffix("/search")
                + "/health",
            ),
            ServiceTarget(
                "session-storage",
                "会话存储",
                os.getenv("SLP_SESSION_STORAGE_URL", "http://127.0.0.1:8767") + "/health",
            ),
            ServiceTarget(
                "lm-studio",
                "本地模型",
                os.getenv("SLP_LM_STUDIO_URL", "http://127.0.0.1:1234") + "/api/v0/models",
            ),
        ]
        timeout = float(os.getenv("SLP_WORKBENCH_HEALTH_TIMEOUT", "3"))
        freshness_days = int(os.getenv("SLP_DATA_FRESHNESS_DAYS", "30"))
        return cls(
            targets=targets,
            timeout=timeout,
            db_path=db_path,
            freshness_days=freshness_days,
        )

    async def check(self) -> ReadinessReport:
        self._payloads = {}
        async with httpx.AsyncClient(timeout=self.timeout, transport=self.transport) as client:
            services = await asyncio.gather(*(self.check_service(client, target) for target in self.targets))
        available_count = sum(service.status == "healthy" for service in services)
        dimensions = [
            self.database_dimension(),
            self.model_dimension(services),
            self.data_freshness_dimension(),
        ]
        return ReadinessReport(
            status="ready" if available_count == len(services) else "degraded",
            can_manage_cases=True,
            available_count=available_count,
            total_count=len(services),
            checked_at=utc_now(),
            services=services,
            dimensions=dimensions,
        )

    async def check_service(self, client: httpx.AsyncClient, target: ServiceTarget) -> ServiceHealth:
        started = time.monotonic()
        try:
            response = await client.get(target.url)
            latency_ms = round((time.monotonic() - started) * 1000)
            if response.status_code != 200:
                return self.result(target, "unavailable", latency_ms, f"HTTP {response.status_code}")
            try:
                payload = response.json()
                if isinstance(payload, dict):
                    self._payloads[target.name] = payload
            except ValueError:
                pass
            detail = "服务正常"
            if target.name == "lm-studio":
                detail = self.model_detail(response)
            return self.result(target, "healthy", latency_ms, detail)
        except httpx.RequestError as error:
            latency_ms = round((time.monotonic() - started) * 1000)
            return self.result(target, "unavailable", latency_ms, f"连接失败：{error}")

    # ------------------------------------------------------------------
    # 健康四状态维度（R1 安全项 10）
    # ------------------------------------------------------------------

    def database_dimension(self) -> DimensionHealth:
        now = utc_now()
        if self.db_path is None:
            return DimensionHealth(
                name="database",
                label="数据库",
                status="unknown",
                detail="未配置数据库路径",
                checked_at=now,
            )
        started = time.monotonic()
        try:
            # 使用 mode=ro 确保只读打开，不存在时会失败
            connection = sqlite3.connect(f"file:{self.db_path}?mode=ro", uri=True, timeout=2.0)
            try:
                connection.execute("SELECT 1").fetchone()
            finally:
                connection.close()
        except sqlite3.Error as error:
            return DimensionHealth(
                name="database",
                label="数据库",
                status="unavailable",
                detail=f"数据库不可用：{error}",
                checked_at=now,
            )
        latency_ms = round((time.monotonic() - started) * 1000)
        return DimensionHealth(
            name="database",
            label="数据库",
            status="ok",
            detail=f"SQLite 可读（{latency_ms}ms）",
            checked_at=now,
        )

    def model_dimension(self, services: list[ServiceHealth]) -> DimensionHealth:
        now = utc_now()
        entry = next((s for s in services if s.name == "lm-studio"), None)
        if entry is None:
            return DimensionHealth(
                name="model",
                label="模型",
                status="unknown",
                detail="未配置本地模型检查目标",
                checked_at=now,
            )
        if entry.status == "healthy":
            return DimensionHealth(
                name="model",
                label="模型",
                status="ok",
                detail=entry.detail,
                checked_at=now,
            )
        return DimensionHealth(
            name="model",
            label="模型",
            status="unavailable",
            detail=entry.detail,
            checked_at=now,
        )

    def data_freshness_dimension(self) -> DimensionHealth:
        now_dt = datetime.now(UTC)
        now = utc_now()
        notes: list[str] = []
        known = 0
        stale = 0

        law_data = (self._payloads.get("law-search") or {}).get("data") or {}
        modified_at = _parse_iso(law_data.get("vector_store_modified_at") or "")
        if modified_at is not None:
            known += 1
            age_days = (now_dt - modified_at).days
            if age_days <= self.freshness_days:
                notes.append(f"向量库最近更新 {age_days} 天前")
            else:
                stale += 1
                notes.append(f"向量库 {age_days} 天未更新（阈值 {self.freshness_days} 天）")
        else:
            notes.append("向量库无更新时间信号")

        judgment = self._payloads.get("judgment-search") or {}
        docs_total = judgment.get("docs_total")
        years = judgment.get("years")
        if isinstance(docs_total, int) and docs_total > 0:
            known += 1
            years_text = f"{years} 年" if years else "多年度"
            notes.append(f"裁判文书 {years_text} / {docs_total:,} 份")
        else:
            notes.append("裁判文书库无统计")

        if known == 0:
            status = "unknown"
        elif stale:
            status = "degraded"
        else:
            status = "ok"
        return DimensionHealth(
            name="data_freshness",
            label="检索数据新鲜度",
            status=status,
            detail="；".join(notes),
            checked_at=now,
        )

    @staticmethod
    def model_detail(response: httpx.Response) -> str:
        try:
            payload = response.json()
        except ValueError:
            return "服务正常"
        models = payload.get("data") or payload.get("models") or []
        loaded = []
        for model in models:
            if model.get("loaded_instances"):
                loaded.append(str(model.get("id") or model.get("model") or "未知模型"))
        return "已加载：" + "、".join(loaded) if loaded else "服务正常"

    @staticmethod
    def result(target: ServiceTarget, status: str, latency_ms: int, detail: str) -> ServiceHealth:
        return ServiceHealth(
            name=target.name,
            label=target.label,
            status=status,
            latency_ms=latency_ms,
            detail=detail,
            checked_at=utc_now(),
        )
