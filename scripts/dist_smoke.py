#!/usr/bin/env python3
"""分发版烟测：启动 PyInstaller sidecar/workbench，验证合成裁判 pack、全文与摘要基础链路。"""

from __future__ import annotations

import argparse
import json
import os
import re
import runpy
import shutil
import signal
import socket
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx
import zstandard

CJK_RE = re.compile(r"([\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+)")
DDL = """
CREATE TABLE docs (
    id INTEGER PRIMARY KEY,
    ah TEXT, ajmc TEXT, fy TEXT, ssdq TEXT, ajlx TEXT, slcx TEXT,
    cprq TEXT, dsr TEXT, ay TEXT, fl TEXT, nr_pack TEXT, nr_off INTEGER,
    nr_plen INTEGER, nr_len INTEGER, md5 TEXT
);
CREATE VIRTUAL TABLE docs_fts USING fts5(
    ah, fy, ssdq, ajlx, slcx, dsr, ay, fl, nr,
    content='', contentless_delete=0, tokenize='unicode61'
);
CREATE TABLE progress (k TEXT PRIMARY KEY, v TEXT);
INSERT INTO progress VALUES ('done', '1');
"""


def seg(text: str) -> str:
    return CJK_RE.sub(lambda match: " ".join(match.group(1)), text or "")


def free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def make_synthetic_judgment(root: Path, blobs: Path) -> None:
    root.mkdir(parents=True, exist_ok=True)
    year_dir = blobs / "2021"
    year_dir.mkdir(parents=True, exist_ok=True)
    pack_name = "blobs_2021_0000.pack"
    text = "民间借贷 利息 约定有效 合成烟测文本"
    compressed = zstandard.ZstdCompressor().compress(text.encode())
    (year_dir / pack_name).write_bytes(compressed)
    connection = sqlite3.connect(root / "judgments_2021.db")
    connection.executescript(DDL)
    connection.execute(
        "INSERT INTO docs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        (
            1,
            "（2021）烟测民初1号",
            "烟测民间借贷判决书",
            "烟测人民法院",
            "北京市",
            "民事案件",
            "一审",
            "2021-01-01",
            "甲、乙",
            "民间借贷纠纷",
            "民法典",
            pack_name,
            0,
            len(compressed),
            len(text),
            "smoke-md5",
        ),
    )
    connection.execute(
        "INSERT INTO docs_fts(rowid,ah,fy,ssdq,ajlx,slcx,dsr,ay,fl,nr) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (
            1,
            seg("（2021）烟测民初1号"),
            seg("烟测人民法院"),
            seg("北京市"),
            seg("民事案件"),
            seg("一审"),
            seg("甲、乙"),
            seg("民间借贷纠纷"),
            seg("民法典"),
            seg(text),
        ),
    )
    connection.commit()
    connection.close()


def wait_ready(url: str, process: subprocess.Popen, log_path: Path, headers: dict[str, str] | None = None) -> None:
    deadline = time.time() + 40
    last_error = ""
    while time.time() < deadline:
        if process.poll() is not None:
            log = log_path.read_text(encoding="utf-8", errors="replace") if log_path.exists() else ""
            raise RuntimeError(f"服务提前退出（code={process.returncode}）\n{log[-2000:]}")
        try:
            response = httpx.get(url, headers=headers or {}, timeout=2.0)
            if response.status_code == 200:
                return
            last_error = f"HTTP {response.status_code}"
        except httpx.HTTPError as error:
            last_error = str(error)
        time.sleep(0.5)
    log = log_path.read_text(encoding="utf-8", errors="replace") if log_path.exists() else ""
    raise RuntimeError(f"服务未就绪：{last_error}\n{log[-2000:]}")


def stop(process: subprocess.Popen) -> None:
    if process.poll() is not None:
        return
    process.send_signal(signal.SIGTERM)
    try:
        process.wait(timeout=10)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)


route_search = runpy.run_path(str(Path(__file__).resolve().parents[1] / "MCP/law-search/core/structured_search.py"))[
    "search"
]


class SyntheticIndex:
    def sample(self, source):
        return [{"title": source, "content": source, "metadata": {"id": source}, "page": 1}], {}

    def search_and_rerank(self, question, top_k):
        return self.sample("law")

    def search_cases(self, question, top_k):
        return self.sample("guiding_cases")

    def search_reference(self, question, top_k):
        return self.sample("reference")


class SyntheticSearch(BaseHTTPRequestHandler):
    """离线验证打包后的三类检索请求与定位信息。"""

    def do_POST(self):
        if self.path != "/search" or self.headers.get("Authorization") != "Bearer smoke-law":
            self.send_error(403)
            return
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        payload = json.dumps(route_search(SyntheticIndex(), body["source"], body["question"], body["limit"])).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


def run(args: argparse.Namespace) -> None:
    sidecar_path = Path(args.sidecar).resolve()
    workbench_path = Path(args.workbench).resolve()
    if not sidecar_path.exists() or not workbench_path.exists():
        raise SystemExit(f"找不到打包二进制：{sidecar_path} / {workbench_path}")

    tmp = Path(tempfile.mkdtemp(prefix="slp-dist-smoke-"))
    processes: list[subprocess.Popen] = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), SyntheticSearch)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        data_dir = tmp / "data"
        judgments = tmp / "judgments"
        blobs = tmp / "blobs"
        data_dir.mkdir()
        make_synthetic_judgment(judgments, blobs)

        sidecar_port = free_port()
        workbench_port = free_port()
        adapter_token = "smoke-adapter-token"
        workbench_token = "smoke-workbench-token"
        adapter_url = f"http://127.0.0.1:{sidecar_port}"
        workbench_url = f"http://127.0.0.1:{workbench_port}"

        token_file = tmp / "law.token"
        token_file.write_text("smoke-law")
        sidecar_env = {
            **os.environ,
            "SLP_LAW_SEARCH_URL": f"http://127.0.0.1:{server.server_port}",
            "SLP_LAW_SEARCH_TOKEN_FILE": str(token_file),
            "SLP_SIDECAR_PORT": str(sidecar_port),
            "SLP_CAPABILITY_ADAPTER_TOKEN": adapter_token,
            "SLP_JUDGMENT_DB_DIR": str(judgments),
            "SLP_JUDGMENT_BLOB_DIR": str(blobs),
            "SLP_SUMMARY_PROVIDER": "builtin-extractive",
            "SLP_WORKBENCH_MATERIAL_ROOT": str(tmp / "materials"),
        }
        sidecar_log = tmp / "sidecar.log"
        with sidecar_log.open("wb") as log:
            sidecar = subprocess.Popen(
                [str(sidecar_path)],
                cwd=tmp,
                env=sidecar_env,
                stdout=log,
                stderr=subprocess.STDOUT,
            )
        processes.append(sidecar)
        adapter_headers = {"X-SLP-Internal-Token": adapter_token}
        wait_ready(f"{adapter_url}/v1/capabilities", sidecar, sidecar_log, adapter_headers)

        capabilities = httpx.get(f"{adapter_url}/v1/capabilities", headers=adapter_headers, timeout=10.0).json()
        judgment_caps = capabilities["judgments"]
        assert judgment_caps["index"]["status"] == "available", judgment_caps
        assert judgment_caps["fulltext"]["available"] is True, judgment_caps
        assert capabilities["summary"]["default_provider"] == "builtin-extractive", capabilities

        for route in ("law", "guiding-cases", "reference"):
            response = httpx.post(
                f"{adapter_url}/v1/search/{route}",
                headers=adapter_headers,
                json={"query": "sample", "limit": 1},
                timeout=15,
            )
            response.raise_for_status()
            body = response.json()
            assert body.get("results"), body
            first = body["results"][0]
            assert first["source_ref"]["id"] == route.replace("-", "_"), first
            assert first["locator"]["page"] == 1, first

        search = httpx.post(
            f"{adapter_url}/v1/search/judgments",
            headers=adapter_headers,
            json={"query": "民间借贷 利息", "year_from": 2021, "year_to": 2021, "limit": 1},
            timeout=30.0,
        )
        assert search.status_code == 200, search.text
        search_body = search.json()
        assert search_body["status"] == "success", search_body
        result = search_body["results"][0]
        assert result["fulltext_status"] == "ok", result
        source = httpx.post(
            f"{adapter_url}/v1/judgments/source",
            headers=adapter_headers,
            json=result["source_ref"],
            timeout=15.0,
        )
        assert source.status_code == 200, source.text
        assert "民间借贷" in source.json()["content"], source.text

        summary = httpx.post(
            f"{adapter_url}/v1/summaries",
            headers=adapter_headers,
            json={
                "question": "合成烟测问题",
                "provider": "builtin-extractive",
                "sources": [
                    {
                        "handle": "S1",
                        "title": "合成来源",
                        "text": "合成来源正文，用于烟测摘要。",
                        "locator": {"kind": "smoke"},
                    }
                ],
            },
            timeout=15.0,
        )
        assert summary.status_code == 200, summary.text
        summary_body = summary.json()
        assert summary_body["provider"] == "builtin-extractive", summary_body
        assert "[[S1]]" in summary_body["body"], summary_body

        workbench_env = {
            **os.environ,
            "SLP_WORKBENCH_PORT": str(workbench_port),
            "SLP_WORKBENCH_TOKEN": workbench_token,
            "SLP_WORKBENCH_DATA_DIR": str(data_dir),
            "SLP_CAPABILITY_ADAPTER_URL": adapter_url,
            "SLP_CAPABILITY_ADAPTER_TOKEN": adapter_token,
            "SLP_WORKBENCH_ALLOWED_HOSTS": f"127.0.0.1:{workbench_port},localhost:{workbench_port}",
        }
        workbench_log = tmp / "workbench.log"
        with workbench_log.open("wb") as log:
            workbench = subprocess.Popen(
                [str(workbench_path)],
                cwd=tmp,
                env=workbench_env,
                stdout=log,
                stderr=subprocess.STDOUT,
            )
        processes.append(workbench)
        workbench_headers = {"X-SLP-Token": workbench_token}
        wait_ready(f"{workbench_url}/api/meta", workbench, workbench_log, workbench_headers)
        meta = httpx.get(f"{workbench_url}/api/meta", headers=workbench_headers, timeout=10.0).json()
        assert meta.get("name") == "SLP", meta
        home = httpx.get(f"{workbench_url}/api/home", headers=workbench_headers, timeout=10.0)
        assert home.status_code == 200, home.text

        print("dist smoke ok: sidecar capabilities/law/guiding-cases/reference/judgments/summary + workbench meta/home")
    finally:
        for process in reversed(processes):
            stop(process)
        server.shutdown()
        server.server_close()
        shutil.rmtree(tmp, ignore_errors=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sidecar", default="dist/slp-sidecar")
    parser.add_argument("--workbench", default="dist/slp-workbench")
    run(parser.parse_args())


if __name__ == "__main__":
    sys.exit(main())
