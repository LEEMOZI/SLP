"""通过本机 MCP 客户端完成认证、初始化和只读调用。"""

import asyncio
import os
from pathlib import Path

import httpx


def call(service, tool, arguments):
    from mcp.client.streamable_http import streamable_http_client

    from mcp import ClientSession

    port = {"law-search": 8765, "judgment-search": 8766, "session-storage": 8767}[service]
    root = Path(os.environ.get("SLP_TEST_MCP_TOKENS", Path.home() / ".slp/tokens"))
    token = (root / (service + ".token")).read_text().strip()

    endpoint = "/mcp/mcp" if service == "law-search" else "/mcp"

    async def run():
        async with (
            httpx.AsyncClient(headers={"Authorization": "Bearer " + token}, timeout=120, trust_env=False) as http,
            streamable_http_client(f"http://127.0.0.1:{port}{endpoint}", http_client=http) as (read, write, _),
            ClientSession(read, write) as session,
        ):
            await session.initialize()
            response = await session.call_tool(tool, arguments)
            assert not response.isError and response.content
            return response.content[0].text

    return asyncio.run(asyncio.wait_for(run(), 150))
