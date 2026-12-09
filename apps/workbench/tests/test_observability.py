"""可观测性最小集测试。

测试 correlation id、结构化日志和错误码分类。
"""

from apps.workbench.backend.observability import (
    correlation_id,
    ERROR_CODES,
    get_error_code,
    is_retryable,
    LogEntry,
    set_correlation_id,
)


class TestCorrelationId:
    """测试 correlation id 生成和传递"""

    def test_correlation_id_generates_uuid(self):
        """测试 correlation id 生成 UUID"""
        cid = correlation_id()
        assert len(cid) == 36  # UUID 长度
        assert cid.count("-") == 4

    def test_correlation_id_consistent_in_context(self):
        """测试 correlation id 在上下文中一致"""
        cid1 = correlation_id()
        cid2 = correlation_id()
        assert cid1 == cid2

    def test_set_correlation_id(self):
        """测试设置 correlation id"""
        set_correlation_id("test-123")
        cid = correlation_id()
        assert cid == "test-123"


class TestLogEntry:
    """测试日志条目"""

    def test_log_entry_to_json(self):
        """测试日志条目转 JSON"""
        entry = LogEntry.create("INFO", "test message", key="value")
        json_str = entry.to_json()
        data = __import__("json").loads(json_str)
        assert data["level"] == "INFO"
        assert data["message"] == "test message"
        assert data["key"] == "value"
        assert "correlation_id" in data
        assert "timestamp" in data

    def test_log_entry_extra_fields(self):
        """测试日志条目额外字段"""
        entry = LogEntry.create("WARNING", "warning message", task_id="123", user_id="456")
        json_str = entry.to_json()
        data = __import__("json").loads(json_str)
        assert data["task_id"] == "123"
        assert data["user_id"] == "456"


class TestErrorClassification:
    """测试错误分类"""

    def test_retryable_network_error(self):
        """测试网络错误可重试"""
        assert is_retryable(ConnectionError("connection lost")) is True
        assert is_retryable(TimeoutError("timeout")) is True
        assert is_retryable(OSError("network error")) is True

    def test_non_retryable_validation_error(self):
        """测试验证错误不可重试"""
        # 验证错误
        assert is_retryable(ValueError("invalid input")) is False
        assert is_retryable(RuntimeError("runtime error")) is False

    def test_error_code_mapping(self):
        """测试错误码映射"""
        # 测试预定义错误码
        assert ERROR_CODES["network_timeout"].retryable is True
        assert ERROR_CODES["network_unreachable"].retryable is True
        assert ERROR_CODES["service_unavailable"].retryable is True
        assert ERROR_CODES["model_quota_exceeded"].retryable is False
        assert ERROR_CODES["internal_error"].retryable is False
        assert ERROR_CODES["internal_db_error"].retryable is True

    def test_get_error_code(self):
        """测试获取错误码"""

        # 具有 code 属性的异常
        class CustomError(Exception):
            code = "network_timeout"

        assert get_error_code(CustomError("test")) == "network_timeout"
        assert get_error_code(ValueError("test")) == "internal_error"


class TestSanitization:
    """测试日志脱敏"""

    def test_sanitize_sensitive_keys(self):
        """测试脱敏敏感键名"""
        from apps.workbench.backend.observability import sanitize_log_data

        data = {
            "password": "secret123",
            "token": "abc123",
            "api_key": "xyz789",
            "normal_field": "visible",
        }
        sanitized = sanitize_log_data(data)
        assert sanitized["password"] == "***REDACTED***"
        assert sanitized["token"] == "***REDACTED***"
        assert sanitized["api_key"] == "***REDACTED***"
        assert sanitized["normal_field"] == "visible"

    def test_sanitize_sensitive_patterns(self):
        """测试脱敏敏感模式"""
        from apps.workbench.backend.observability import sanitize_log_data

        text = "联系方式：13800138000，邮箱：test@example.com"
        sanitized = sanitize_log_data(text)
        assert "13800138000" not in sanitized
        assert "test@example.com" not in sanitized
        assert "PHONE" in sanitized
        assert "EMAIL" in sanitized
