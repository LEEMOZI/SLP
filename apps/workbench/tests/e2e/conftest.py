"""真实工作台和适配器使用测试进程，绝不重启用户的服务。"""

import os
import secrets
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx
import pytest


def pytest_collection_modifyitems(items):
    if os.getenv("SLP_E2E") != "1":
        for item in items:
            if Path(str(item.path)).parent == Path(__file__).parent:
                item.add_marker(pytest.mark.skip(reason="设置 SLP_E2E=1 启用真实服务回归"))


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class Studio:
    def __init__(self, root):
        self.root = root
        self.token = secrets.token_hex(32)
        self.processes = {}
        self.urls = {name: f"http://127.0.0.1:{port()}" for name in ("adapter", "workbench")}
        self.http = httpx.Client(
            base_url=self.urls["workbench"] + "/api/", headers={"X-SLP-Token": self.token}, timeout=30, trust_env=False
        )
        self.env = {k: v for k, v in os.environ.items() if not k.startswith("SLP_")}
        self.env.update(
            HOME=str(root),
            SLP_WORKBENCH_DATA_DIR=str(root / "data"),
            SLP_WORKBENCH_DISABLE_AUTO_BACKUP="1",
            SLP_CAPABILITY_ADAPTER_TOKEN=self.token,
            SLP_CAPABILITY_ADAPTER_URL=self.urls["adapter"],
            SLP_WORKBENCH_MATERIAL_ROOT=str(root / "data/files/cases"),
            SLP_WORKBENCH_TOKEN=self.token,
            SLP_WORKBENCH_ALLOWED_HOSTS=self.urls["workbench"].split("//")[1],
        )
        (root / "data/files/cases").mkdir(parents=True)

    def stop(self, name):
        child = self.processes.pop(name, None)
        if child is not None:
            child.terminate()
            try:
                child.wait(timeout=8)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait(timeout=5)

    def start(self, name):
        self.stop(name)
        app = "apps.workbench.backend" if name == "workbench" else "apps.capability_adapter"
        url = self.urls[name]
        with (self.root / (name + ".log")).open("ab") as log:
            child = subprocess.Popen(
                [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    app + ".app:app",
                    "--host",
                    "127.0.0.1",
                    "--port",
                    url.split(":")[-1],
                ],
                cwd=Path(__file__).resolve().parents[4],
                env=self.env,
                stdout=log,
                stderr=log,
            )
        self.processes[name] = child
        for _ in range(150):
            assert child.poll() is None, name + " failed to start"
            try:
                endpoint = "/api/meta" if name == "workbench" else "/v1/capabilities"
                if (
                    httpx.get(
                        url + endpoint, headers={"X-SLP-Token": self.token}, trust_env=False, timeout=1
                    ).status_code
                    == 200
                ):
                    return
            except httpx.HTTPError:
                pass
            time.sleep(0.1)
        raise RuntimeError(name + " startup timed out")

    def case(self):
        return (
            self.http.post("cases", json={"name": "合成材料-" + secrets.token_hex(4)}).raise_for_status().json()["id"]
        )

    def upload(self, case, body=b"sample", key=""):
        return self.http.post(
            f"cases/{case}/materials",
            files={"file": ("sample.txt", body, "text/plain")},
            headers={"Idempotency-Key": key or secrets.token_hex(16)},
        )

    def wait(self, task_id):
        for _ in range(300):
            task = self.http.get("tasks/" + task_id).raise_for_status().json()
            if task["status"] not in ("running", "queued"):
                return task
            time.sleep(0.1)
        raise AssertionError("task did not settle")


@pytest.fixture(scope="session")
def studio(tmp_path_factory):
    app = Studio(tmp_path_factory.mktemp("studio-live"))
    try:
        app.start("adapter")
        app.start("workbench")
        yield app
    finally:
        app.http.close()
        for name in list(app.processes):
            app.stop(name)
