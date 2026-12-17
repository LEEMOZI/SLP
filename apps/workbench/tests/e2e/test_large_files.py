"""大文件分块读取、内存峰值和真实裁判库检索。"""

import json
import os
import threading

import pytest

from .live_mcp import call

pytestmark = pytest.mark.e2e


def test_large_file_chunked_upload(studio, tmp_path):
    source = tmp_path / "sample.txt"
    with source.open("wb") as out:
        for _ in range(10):
            out.write(b"x" * 1024 * 1024)
    with source.open("rb") as stream:
        data = studio.upload(studio.case(), stream).raise_for_status().json()
    assert data["material"]["size_bytes"] == source.stat().st_size
    assert studio.wait(data["task"]["id"])["status"] == "partial"
    original = studio.http.get("materials/" + data["material"]["id"] + "/original").raise_for_status()
    assert original.content == source.read_bytes()


def test_memory_peak_control(studio):
    import psutil

    peak = []
    stop = threading.Event()
    processes = [psutil.Process(child.pid) for child in studio.processes.values()]

    def monitor():
        while not stop.is_set():
            peak.append(sum(item.memory_info().rss for item in processes))
            stop.wait(0.02)

    worker = threading.Thread(target=monitor)
    worker.start()
    try:
        created = studio.upload(studio.case(), b"a" * (10 * 1024 * 1024)).raise_for_status().json()
        assert studio.wait(created["task"]["id"])["status"] == "partial"
    finally:
        stop.set()
        worker.join()
    assert 0 < max(peak) < 2 * 1024**3


def test_large_judgment_retrieval():
    import httpx

    health = httpx.get("http://127.0.0.1:8766/health", trust_env=False).raise_for_status().json()
    assert health["docs_total"] >= 60_000_000
    import re
    from pathlib import Path

    raw = call("judgment-search", "search_judgment", {"query": "买卖合同", "limit": 10})
    if "...[输出已截断]" in raw:
        prefix, tail = raw.split("\n\n...[输出已截断]", 1)
        spill = Path(tail.split("已落盘：", 1)[1].splitlines()[0])
        root = Path(os.environ["SLP_TEST_SPILL_DIR"]).resolve()
        assert spill.resolve().parent == root and re.fullmatch(r"search_judgment_[0-9_]+\.txt", spill.name)
        raw = spill.read_text()
        assert raw.startswith(prefix)
    result = json.loads(raw)
    assert result["query"] == "买卖合同"
    assert 0 < len(result["results"]) <= 10
