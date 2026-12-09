#!/usr/bin/env python3
"""PoC-A 第二校验器适配器：调用 @ansvar/chinese-law-mcp 的 validate_citation。

用法：
  python scripts/poc_a/china_law_verifier.py \
    --labeled docs/poc/poc-a/samples.template.jsonl \
    --out docs/poc/poc-a/verifier.template.jsonl

输出每行 {id, status: valid|invalid|amended|unknown, evidence:{...}}。
- valid=false 或 provision_exists=false → invalid
- status == amended → amended
- valid=true 且 in_force → valid
- 服务不可用/解析失败 → unknown
数据库新鲜度警告写入 evidence.data_freshness。
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_BIN = "/Users/simon/.cache/china-law-mcp/node_modules/.bin/chinese-law-mcp"


class McpClient:
    def __init__(self, bin_path: str):
        self.proc = subprocess.Popen(
            [bin_path],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
        )
        self._id = 0
        self._request(
            "initialize",
            {
                "protocolVersion": "2024-11-05",
                "capabilities": {},
                "clientInfo": {"name": "slp-poc-a", "version": "0.1"},
            },
        )
        self._notify("notifications/initialized", {})

    def _send(self, payload):
        self.proc.stdin.write(json.dumps(payload) + "\n")
        self.proc.stdin.flush()

    def _notify(self, method, params):
        self._send({"jsonrpc": "2.0", "method": method, "params": params})

    def _request(self, method, params):
        self._id += 1
        self._send({"jsonrpc": "2.0", "id": self._id, "method": method, "params": params})
        line = self.proc.stdout.readline()
        if not line:
            raise RuntimeError("MCP server closed stdout")
        return json.loads(line)

    def call_tool(self, name, arguments):
        response = self._request("tools/call", {"name": name, "arguments": arguments})
        if "error" in response:
            raise RuntimeError(response["error"].get("message", "tool call failed"))
        content = response.get("result", {}).get("content", [])
        if not content:
            raise RuntimeError("empty tool result")
        return json.loads(content[0].get("text", "{}"))

    def close(self):
        try:
            self.proc.terminate()
            self.proc.wait(timeout=5)
        except Exception:
            self.proc.kill()


def build_citation(citation: dict) -> str:
    law = str(citation.get("law_name") or "").strip().strip("《》")
    article = str(citation.get("article") or "").strip()
    return f"{article} {law}".strip()


def map_status(payload: dict) -> str:
    results = payload.get("results") or {}
    if results.get("valid") is False or results.get("provision_exists") is False:
        return "invalid"
    if results.get("status") in {"amended", "repealed"}:
        return "amended"
    if results.get("valid") is True:
        return "valid"
    return "unknown"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--labeled", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--bin", default=os.getenv("CHINA_LAW_MCP_BIN", DEFAULT_BIN))
    args = parser.parse_args()

    if not Path(args.bin).exists() and shutil.which("chinese-law-mcp"):
        args.bin = shutil.which("chinese-law-mcp")
    if not Path(args.bin).exists():
        print(
            f"china-law-mcp 未找到：{args.bin}\n安装：cd ~/.cache/china-law-mcp && npm install @ansvar/chinese-law-mcp",
            file=sys.stderr,
        )
        raise SystemExit(2)

    rows = [json.loads(line) for line in Path(args.labeled).read_text(encoding="utf-8").splitlines() if line.strip()]

    client = McpClient(args.bin)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    counts = {"valid": 0, "invalid": 0, "amended": 0, "unknown": 0}
    try:
        with out_path.open("w", encoding="utf-8") as handle:
            for row in rows:
                citation = build_citation(row.get("citation") or {})
                if not citation:
                    status, evidence = "unknown", {"reason": "empty citation"}
                else:
                    try:
                        payload = client.call_tool("validate_citation", {"citation": citation})
                        status = map_status(payload)
                        results = payload.get("results") or {}
                        evidence = {
                            "citation": citation,
                            "valid": results.get("valid"),
                            "provision_exists": results.get("provision_exists"),
                            "document_title": results.get("document_title"),
                            "status": results.get("status"),
                            "warnings": results.get("warnings") or [],
                            "data_freshness": (payload.get("_metadata") or {}).get("data_freshness"),
                        }
                    except Exception as error:  # 服务异常 → unknown，不猜
                        status, evidence = (
                            "unknown",
                            {"reason": f"{type(error).__name__}: {error}"},
                        )
                counts[status] += 1
                handle.write(
                    json.dumps(
                        {
                            "id": row["id"],
                            "status": status,
                            "evidence": evidence,
                        },
                        ensure_ascii=False,
                    )
                    + "\n"
                )
                print(f"{row['id']}: {status}")
    finally:
        client.close()

    print(f"written: {out_path} | counts: {counts}")


if __name__ == "__main__":
    main()
