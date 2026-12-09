"""MCP server: deterministic OOXML tracked changes for Word documents."""

from __future__ import annotations

import json
from typing import Any

from mcp.server.mcpserver import MCPServer
from redline import apply_redline as _apply
from redline import list_paragraphs as _list

mcp = MCPServer("ooxml-redline")


@mcp.tool()
def list_paragraphs(path: str) -> str:
    """列出 DOCX 中所有非空段落（索引、样式、文本、是否可修订），用于生成精确的修订指令。

    索引按文档顺序，包含表格单元格与文本框内段落；editable=false 表示该段含
    超链接/域/内容控件/既有修订，引擎会跳过，需人工处理。

    Args:
        path: 原始 .docx 的绝对路径。
    """
    return json.dumps(_list(path), ensure_ascii=False, indent=2)


@mcp.tool()
def apply_redline(
    input_path: str,
    edits: list[dict[str, Any]],
    output_path: str = "",
    author: str = "ZY",
    complexity: str = "auto",
    start_time: str = "",
    duration_minutes: int = 0,
    granularity: str = "char",
    seed: int = 0,
) -> str:
    """对 DOCX 施加最小差异的修订痕迹（w:ins / w:del）与批注。

    引擎会对 find/replace 做最小差异 diff，只把真正变化的字词标为修订，
    不会因为传入整句而造成整句删除再插入。

    每条指令支持：
      - {"find": "原文片段", "replace": "新片段"}：替换
      - {"find": "原文片段", "replace": ""}：纯删除
      - {"anchor": "锚点原文", "insert": "新增内容"}：锚点后插入
      - 可选 "paragraph": 段落索引，"occurrence": 第几次出现（默认 1）
      - 可选 "reason": 修订理由，会写成本条修订的 Word 批注

    Args:
        input_path: 原始 .docx 绝对路径。
        edits: 修订指令数组，按顺序执行；find 应尽量只写变化的片段。
        output_path: 输出路径；留空则命名为「原文件名_ZYYYYYMMDD.docx」。
        author: 修订人，默认 ZY。
        complexity: simple(30分钟) / complex(60分钟) / long(180分钟) / auto。
        start_time: 任务开始时间，ISO 格式，如 2026-11-20T14:00:00；留空则以当前时间为结束倒推。
        duration_minutes: 直接指定修订总时长，优先于 complexity。
        granularity: char 字符级（默认，最精确）/ word 词级 / auto 词级（大幅改写时更易读）。
        seed: 时间戳随机种子，0 表示每次不同。
    """
    result = _apply(
        input_path,
        edits,
        output_path or None,
        author=author,
        complexity=complexity,
        start_time=start_time,
        duration_minutes=duration_minutes,
        granularity=granularity,
        seed=seed or None,
    )
    return json.dumps(result, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    mcp.run()
