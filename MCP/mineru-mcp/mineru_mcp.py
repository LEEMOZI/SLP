"""MCP server: MinerU local document parsing and library search."""

from __future__ import annotations

import json
import os
import subprocess

from mcp.server.mcpserver import MCPServer

mcp = MCPServer("mineru")

MINERU = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".venv", "bin", "mineru")
if not os.path.exists(MINERU):
    MINERU = "mineru"


def _ensure_server() -> None:
    try:
        st = subprocess.run([MINERU, "server", "status"], capture_output=True, text=True, timeout=30)
        if st.returncode == 0 and "运行" in st.stdout and "未运行" not in st.stdout:
            return
        subprocess.run([MINERU, "server", "start"], capture_output=True, text=True, timeout=120)
    except Exception:
        pass


def _run(args: list[str], timeout: int = 900) -> dict:
    _ensure_server()
    proc = subprocess.run(
        [MINERU, *args],
        capture_output=True,
        text=True,
        timeout=timeout,
        env={**os.environ, "NO_COLOR": "1"},
    )
    return {
        "ok": proc.returncode == 0,
        "code": proc.returncode,
        "stdout": proc.stdout[-12000:],
        "stderr": proc.stderr[-4000:],
    }


@mcp.tool()
def parse_document(
    path: str,
    pages: str = "all",
    tier: str = "flash",
    output: str = "",
    wait_seconds: int = 600,
) -> str:
    """用 MinerU 解析 PDF/图片/Office 文档，返回 Markdown 与结构信息。

    Args:
        path: 文档绝对路径。
        pages: 页码，如 "all"、"1-5,8"；默认全部。
        tier: 解析档位 flash / basic / standard / advanced。
        output: 输出路径；留空则由 MinerU 写入默认缓存目录。
        wait_seconds: 最长等待秒数。
    """
    if not os.path.exists(path):
        return json.dumps({"ok": False, "error": f"文件不存在：{path}"}, ensure_ascii=False)
    args = ["parse", path, "--pages", pages, "--tier", tier, "--wait", str(wait_seconds), "--json"]
    if output:
        args += ["-o", output]
    return json.dumps(_run(args), ensure_ascii=False, indent=2)


@mcp.tool()
def search_library(query: str, limit: int = 10) -> str:
    """在 MinerU 本地文档库中检索已解析内容。

    Args:
        query: 检索词或自然语言问题。
        limit: 返回条数上限。
    """
    return json.dumps(_run(["search", query, "--limit", str(limit), "--json"]), ensure_ascii=False, indent=2)


@mcp.tool()
def list_library(limit: int = 50) -> str:
    """列出 MinerU 本地文档库中的文档。"""
    return json.dumps(_run(["list", "--limit", str(limit), "--json"]), ensure_ascii=False, indent=2)


if __name__ == "__main__":
    mcp.run()
