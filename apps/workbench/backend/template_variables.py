"""template_variables.py - 模板变量渲染"""

import re

from pydantic import BaseModel, Field


class TemplateRenderRequest(BaseModel):
    """模板变量渲染请求"""

    template_content: str = Field(..., description="模板内容（含变量占位符）")
    variables: dict[str, str] = Field(..., description="变量名到值的映射")


class TemplateRenderPayload(BaseModel):
    """按模板 ID 渲染的请求体"""

    variables: dict[str, str] = Field(default_factory=dict, description="变量名到值的映射")
    version_id: str | None = Field(default=None, description="指定版本；为空使用当前版本")


class TemplateRenderResponse(BaseModel):
    """模板变量渲染响应"""

    rendered_content: str = Field(..., description="渲染后的内容")
    missing_variables: list[str] = Field(default_factory=list, description="缺失的变量")


def render_template(template_content: str, variables: dict[str, str]) -> TemplateRenderResponse:
    """渲染模板变量

    支持的变量格式：
    - {{variable_name}}：标准格式
    - {variable_name}：简化格式

    缺失变量时返回 422 错误
    """
    missing = []
    rendered = template_content

    # 匹配 {{variable}} 或 {variable} 格式
    pattern = r"\{\{?(\w+)\}\}?"

    def replace_var(match: re.Match) -> str:
        var_name = match.group(1)
        if var_name not in variables:
            missing.append(var_name)
            return f"{{{var_name}}}"  # 保留占位符
        return variables[var_name]

    rendered = re.sub(pattern, replace_var, rendered)

    if missing:
        raise ValueError(f"变量缺失: {', '.join(missing)}")

    return TemplateRenderResponse(
        rendered_content=rendered,
        missing_variables=[],
    )


def validate_variables(template_content: str, variables: dict[str, str]) -> list[str]:
    """验证模板变量，返回缺失的变量列表"""
    missing = []
    pattern = r"\{\{?(\w+)\}\}?"

    def check_var(match: re.Match) -> str:
        var_name = match.group(1)
        if var_name not in variables:
            missing.append(var_name)
        return match.group(0)

    re.sub(pattern, check_var, template_content)
    return missing
