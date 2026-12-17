"""Run on Studio with a trusted SSH peer. Only synthetic data and ephemeral credentials."""

import ipaddress
import json
import os
import re
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path


def check(host, peer, binary=None):
    if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]*@[0-9.]+", peer):
        raise ValueError("expected username@tailnet-ip")
    assert ipaddress.ip_address(host) in ipaddress.ip_network("100.64.0.0/10")
    assert ipaddress.ip_address(peer.split("@")[-1]) in ipaddress.ip_network("100.64.0.0/10")
    port = 18782
    address = f"{host}:{port}"

    def remote(token, path, expected=200, create=False):
        command = f"curl --noproxy '*' -sS --max-time 8 -w '\\n%{{http_code}}' -H @- http://{address}/api/{path}"
        if create:
            command += """ -H 'Content-Type: application/json' -d '{"name":"SLP synthetic 062"}'"""
        reply = subprocess.run(
            ["ssh", "-oBatchMode=yes", "-oStrictHostKeyChecking=yes", "-oConnectTimeout=5", peer, command],
            input=f"X-SLP-Token: {token}\nOrigin: tauri://localhost\n",
            text=True,
            capture_output=True,
            timeout=18,
            check=True,
        )
        body, status = reply.stdout.rsplit("\n", 1)
        assert int(status) == expected, (path, status)
        return json.loads(body)

    with tempfile.TemporaryDirectory() as tmp:
        old = "invalid"
        for generation in range(2):
            token = secrets.token_hex(32)
            env = dict(
                os.environ,
                HOME=tmp,
                SLP_WORKBENCH_DATA_DIR=tmp + "/data",
                SLP_WORKBENCH_DISABLE_AUTO_BACKUP="1",
                SLP_WORKBENCH_HOST=host,
                SLP_WORKBENCH_PORT=str(port),
                SLP_MODEL_CONFIG_FILE=tmp + "/model.json",
                SLP_STORAGE_CONFIG_FILE=tmp + "/storage.json",
                SLP_WORKBENCH_TOKEN=token,
                SLP_WORKBENCH_ALLOWED_HOSTS=address,
                SLP_CAPABILITY_ADAPTER_URL="http://127.0.0.1:1",
            )
            proc = subprocess.Popen(
                [str(Path(binary).resolve())]
                if binary
                else [
                    sys.executable,
                    "-m",
                    "uvicorn",
                    "apps.workbench.backend.app:app",
                    "--host",
                    host,
                    "--port",
                    str(port),
                    "--log-level",
                    "warning",
                ],
                cwd=tmp if binary else None,
                env=env,
            )
            try:
                for _ in range(800):
                    if proc.poll() is not None:
                        raise RuntimeError("startup failed")
                    try:
                        with socket.create_connection((host, port), timeout=0.5):
                            break
                    except OSError:
                        time.sleep(0.15)
                else:
                    raise TimeoutError()
                remote(old, "meta", 401)
                meta = remote(token, "meta")
                if generation == 0:
                    workspace = meta["workspace_id"]
                    case = remote(token, "cases", 201, True)
                else:
                    assert meta["workspace_id"] == workspace
                    assert re.fullmatch(r"[a-zA-Z0-9_-]+", case["id"])
                    assert remote(token, "cases/" + case["id"])["name"] == case["name"]
                old = token
                print("MacBook to Studio OK", generation, meta.get("version"))
            finally:
                proc.terminate()
                proc.wait(timeout=15)


if __name__ == "__main__":
    check(*sys.argv[1:])
