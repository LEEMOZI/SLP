"""Agent Runtime 错误类型：区分运行时、模型输出与法律业务校验失败。"""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from .schemas import ValidationReport


class AgentRuntimeError(RuntimeError):
    """Agent 运行时错误基类。"""


class AgentConfigurationError(AgentRuntimeError):
    """工作流未注册、依赖缺失或配置无效。"""


class AgentCancelled(AgentRuntimeError):
    """任务被协作式取消。"""


class AgentStructuredOutputError(AgentRuntimeError):
    """模型输出无法通过 Pydantic schema 校验。"""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class AgentBusinessValidationError(AgentRuntimeError):
    """结构化输出合法，但未通过 SLP 法律业务校验。"""

    def __init__(self, report: ValidationReport) -> None:
        self.report = report
        messages = "；".join(issue.message for issue in report.issues if issue.severity == "error")
        super().__init__(messages or "Agent 审查结果未通过业务校验")
