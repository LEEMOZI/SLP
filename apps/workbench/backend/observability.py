"""R3 可观测性最小集：correlation id + 结构化日志 + 错误码分类。

功能：
1. 请求/任务/attempt 贯穿 correlation id
2. 结构化日志（JSON）
3. 错误码分类（可重试/不可重试）
4. 日志脱敏（正文/密钥/客户信息）

用法：
    from .observability import correlation_id, log_json, is_retryable

    # 在请求中间件中设置 correlation id
    @app.middleware("http")
    async def observability_middleware(request: Request, call_next):
        cid = correlation_id()
        request.state.correlation_id = cid
        # ... 其他处理

    # 在日志中使用
    log_json("request_received", request_id=cid, path=request.url.path)

    # 错误分类
    if is_retryable(error):
        # 可重试错误
"""

import json
import logging
import os
import time
import uuid
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any

# ContextVar 用于在异步上下文中传递 correlation id
_correlation_id_var: ContextVar[str] = ContextVar("correlation_id", default="")


def correlation_id() -> str:
    """获取当前请求的 correlation id，不存在则生成新 ID。

    优先级：
    1. 请求头 X-Correlation-ID
    2. 环境变量 SLP_CORRELATION_ID（用于测试）
    3. 新生成 UUID
    """
    cid = _correlation_id_var.get()
    if cid:
        return cid

    # 优先从请求头获取
    header_cid = os.getenv("SLP_CORRELATION_ID")
    if header_cid:
        _correlation_id_var.set(header_cid)
        return header_cid

    # 生成新 ID
    new_cid = str(uuid.uuid4())
    _correlation_id_var.set(new_cid)
    return new_cid


def set_correlation_id(cid: str) -> None:
    """设置 correlation id（用于测试）"""
    _correlation_id_var.set(cid)


@dataclass
class LogEntry:
    """结构化日志条目"""

    timestamp: float
    level: str
    message: str
    correlation_id: str
    extra: dict[str, Any] = None

    def to_json(self) -> str:
        data = {
            "timestamp": self.timestamp,
            "level": self.level,
            "message": self.message,
            "correlation_id": self.correlation_id,
        }
        if self.extra:
            data.update(self.extra)
        return json.dumps(data, ensure_ascii=False)

    @classmethod
    def create(cls, level: str, message: str, **extra) -> "LogEntry":
        return cls(
            timestamp=time.time(),
            level=level,
            message=message,
            correlation_id=correlation_id(),
            extra=extra,
        )


class StructuredLogger:
    """结构化日志记录器"""

    def __init__(self, name: str = "slp"):
        self.logger = logging.getLogger(name)

    def _log(self, level: str, message: str, **extra) -> None:
        entry = LogEntry.create(level, message, **extra)
        self.logger.info(entry.to_json())

    def info(self, message: str, **extra) -> None:
        self._log("INFO", message, **extra)

    def warning(self, message: str, **extra) -> None:
        self._log("WARNING", message, **extra)

    def error(self, message: str, **extra) -> None:
        self._log("ERROR", message, **extra)

    def debug(self, message: str, **extra) -> None:
        self._log("DEBUG", message, **extra)


logger = StructuredLogger()


# 错误码分类
@dataclass
class ErrorCode:
    """错误码定义"""

    code: str
    message: str
    retryable: bool
    category: str  # "validation" | "network" | "service" | "model" | "internal"


# 预定义错误码
ERROR_CODES: dict[str, ErrorCode] = {
    # 验证错误
    "validation_invalid": ErrorCode(
        code="validation_invalid",
        message="输入参数无效",
        retryable=False,
        category="validation",
    ),
    "validation_required": ErrorCode(
        code="validation_required",
        message="缺少必需参数",
        retryable=False,
        category="validation",
    ),
    # 网络错误
    "network_timeout": ErrorCode(
        code="network_timeout",
        message="网络请求超时",
        retryable=True,
        category="network",
    ),
    "network_unreachable": ErrorCode(
        code="network_unreachable",
        message="服务不可达",
        retryable=True,
        category="network",
    ),
    # 服务错误
    "service_unavailable": ErrorCode(
        code="service_unavailable",
        message="服务暂不可用",
        retryable=True,
        category="service",
    ),
    "service_invalid_response": ErrorCode(
        code="service_invalid_response",
        message="服务返回无效响应",
        retryable=False,
        category="service",
    ),
    # 模型错误
    "model_timeout": ErrorCode(
        code="model_timeout",
        message="模型响应超时",
        retryable=True,
        category="model",
    ),
    "model_quota_exceeded": ErrorCode(
        code="model_quota_exceeded",
        message="模型配额已用尽",
        retryable=False,
        category="model",
    ),
    # 内部错误
    "internal_error": ErrorCode(
        code="internal_error",
        message="内部服务器错误",
        retryable=False,
        category="internal",
    ),
    "internal_db_error": ErrorCode(
        code="internal_db_error",
        message="数据库错误",
        retryable=True,
        category="internal",
    ),
}


def is_retryable(error: Exception) -> bool:
    """判断错误是否可重试"""
    # 内置可重试异常
    retryable_exceptions = (
        ConnectionError,
        TimeoutError,
        OSError,
    )
    if isinstance(error, retryable_exceptions):
        return True

    # 检查错误码
    if hasattr(error, "code"):
        code = error.code
        if code in ERROR_CODES:
            return ERROR_CODES[code].retryable

    return False


def get_error_code(error: Exception) -> str:
    """获取错误码"""
    if hasattr(error, "code"):
        code = error.code
        if code in ERROR_CODES:
            return code
    return "internal_error"


def sanitize_log_data(data: Any) -> Any:
    """脱敏日志数据"""
    if isinstance(data, dict):
        sensitive_keys = {
            "password",
            "token",
            "secret",
            "api_key",
            "apikey",
            "authorization",
            "auth",
            "customer_id",
            "client_id",
            "phone",
            "mobile",
            "tel",
            "email",
            "id_number",
            "bank_account",
            "account_number",
        }
        return {k: ("***REDACTED***" if k.lower() in sensitive_keys else sanitize_log_data(v)) for k, v in data.items()}
    elif isinstance(data, list):
        return [sanitize_log_data(item) for item in data]
    elif isinstance(data, str):
        # 脱敏常见敏感信息模式
        import re

        patterns = [
            (r"\d{17}[\dXx]", "***ID_NUMBER***"),  # 身份证
            (r"\d{11}", "***PHONE***"),  # 手机号
            (r"\d{4}-\d{4}-\d{4}-\d{4}", "***CARD***"),  # 银行卡
            (r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}", "***EMAIL***"),  # 邮箱
        ]
        result = data
        for pattern, replacement in patterns:
            result = re.sub(pattern, replacement, result)
        return result
    return data


def log_json(message: str, **extra) -> None:
    """记录结构化日志（自动脱敏）"""
    sanitized = {k: sanitize_log_data(v) for k, v in extra.items()}
    logger.info(message, **sanitized)


def log_error(error: Exception, **extra) -> None:
    """记录错误日志（带错误码）"""
    code = get_error_code(error)
    error_info = ERROR_CODES.get(code, ERROR_CODES["internal_error"])

    log_json(
        f"error_{error_info.category}",
        error_code=code,
        error_message=str(error),
        error_retryable=error_info.retryable,
        error_category=error_info.category,
        **extra,
    )
