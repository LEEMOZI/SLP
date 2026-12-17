"""仅操作独立临时服务，使用真实解析器和持久化。"""

import pytest

pytestmark = pytest.mark.e2e


def test_parse_stream_recovery(studio):
    case = studio.case()
    studio.stop("adapter")
    try:
        result = studio.upload(case).raise_for_status().json()
        task = result["task"]["id"]
        assert studio.wait(task)["status"] in {"failed", "partial"}
    finally:
        studio.start("adapter")
    studio.http.post("tasks/" + task + "/retry", json={}).raise_for_status()
    done = studio.wait(task)
    assert done["status"] == "completed" and done["attempt_number"] == 2


def test_duplicate_upload_idempotent(studio):
    case = studio.case()
    first = studio.upload(case).raise_for_status().json()
    assert studio.wait(first["task"]["id"])["status"] == "completed"
    repeat = studio.upload(case)
    assert repeat.status_code == 409
    assert repeat.json()["detail"]["code"] == "duplicate_material"


def test_remote_token_failure_handling(studio):
    case = studio.case()
    response = studio.http.post(
        f"cases/{case}/materials", headers={"X-SLP-Token": "expired"}, files={"file": ("bad.txt", b"bad")}
    )
    assert response.status_code == 401
    assert studio.http.get(f"cases/{case}/materials").json()["items"] == []


def test_service_restart_simulation(studio):
    case = studio.case()
    result = studio.upload(case).raise_for_status().json()
    assert studio.wait(result["task"]["id"])["status"] == "completed"
    studio.start("workbench")
    assert studio.http.get("materials/" + result["material"]["id"] + "/original").content == b"sample"
