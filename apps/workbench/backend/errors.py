"""errors.py - 统一错误体"""

from typing import Any


class ApiError(Exception):
    """API 错误基类"""

    def __init__(self, code: str, message: str, status_code: int = 400, issues: list[str] | None = None):
        self.code = code
        self.message = message
        self.status_code = status_code
        self.issues = issues or []

    def to_dict(self) -> dict[str, Any]:
        """转换为错误字典"""
        result = {"code": self.code, "message": self.message}
        if self.issues:
            result["issues"] = self.issues
        return result


def api_error(code: str, message: str, status_code: int = 400, issues: list[str] | None = None) -> ApiError:
    """创建 API 错误"""
    return ApiError(code=code, message=message, status_code=status_code, issues=issues)
