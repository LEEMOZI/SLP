"""tests for errors.py"""

import sys
from pathlib import Path

# 添加 backend 到路径
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from errors import api_error


class TestApiError:
    def test_api_error_creation(self):
        """测试 ApiError 创建"""
        error = api_error(code="not_found", message="资源不存在", status_code=404)
        assert error.code == "not_found"
        assert error.message == "资源不存在"
        assert error.status_code == 404
        assert error.issues == []

    def test_api_error_to_dict(self):
        """测试 ApiError 转字典"""
        error = api_error(code="validation_failed", message="验证失败", issues=["字段缺失", "格式错误"])
        result = error.to_dict()
        assert result["code"] == "validation_failed"
        assert result["message"] == "验证失败"
        assert result["issues"] == ["字段缺失", "格式错误"]

    def test_api_error_default_status_code(self):
        """测试 ApiError 默认状态码"""
        error = api_error(code="error", message="错误")
        assert error.status_code == 400
