"""Abrupt process exit probes using the synthetic contract fixture and private databases."""

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def probe(directory, phase):
    sys.path[:0] = [str(ROOT), str(ROOT / "apps/workbench/tests")]
    from fastapi.testclient import TestClient
    from test_agent_contract_review import _create_review, AgentGateway, create_app, StubHealthChecker, wait_for_task

    from apps.workbench.backend.agent_runtime.store import AgentRunStore
    from apps.workbench.backend.cases import CaseRepository
    from apps.workbench.backend.contract_reviews import ContractReviewRepository
    from apps.workbench.backend.inbox_items import InboxItemRepository
    from apps.workbench.backend.tasks import TaskRepository

    app = create_app(
        repository=CaseRepository(directory / "workbench.db"),
        health_checker=StubHealthChecker(),
        capability_gateway=(gateway := AgentGateway()),
    )
    marker = directory / "synthetic.json"
    with TestClient(app) as client:
        if phase == "verify":
            task, review, run = json.loads(marker.read_text())
            assert not app.state.agent_store.pending_decisions()
            assert app.state.agent_store.get_run(run).status == "approved"
            detail = client.get(f"/api/reviews/{review}").json()
            assert detail["current_version"]["status"] == "confirmed"
            assert client.get(f"/api/tasks/{task}").json()["result"]["approval"]["decision"] == "approve"
            assert client.get("/api/inbox/items?kind=agent").json()["items"][0]["status"] == "done"
            events = [e["type"] for e in client.get(f"/api/agent-runs/{run}").json()["events"]]
            assert events.count("approval_recorded") == events.count("run_completed") == 1
            return
        _, review = _create_review(client, gateway)
        task = client.post(f"/api/reviews/{review['id']}/agent-generate").json()["id"]
        run = wait_for_task(client, task, {"partial", "failed"}, timeout=20)["result"]["run_id"]
        marker.write_text(json.dumps([task, review["id"], run]))

        if phase == "race":
            from concurrent.futures import ThreadPoolExecutor
            from threading import Barrier

            gate = Barrier(2, timeout=5)

            def send(decision):
                gate.wait()
                return client.post(f"/api/agent-runs/{run}/resume", json={"decision": decision})

            with ThreadPoolExecutor(max_workers=2) as pool:
                replies = list(pool.map(send, ["approve", "reject"]))
            assert sorted(r.status_code for r in replies) == [200, 409]
            adopted = replies[0].status_code == 200
            detail = client.get(f"/api/reviews/{review['id']}").json()
            assert detail["current_version"]["status"] == ("confirmed" if adopted else "draft")
            assert app.state.agent_store.get_run(run).status == ("approved" if adopted else "rejected")
            assert not app.state.agent_store.pending_decisions()
            return

        def crash(*args, **kwargs):
            os._exit(73)

        cls, method = {
            "intent": (ContractReviewRepository, "confirm"),
            "task": (TaskRepository, "record_agent_decision"),
            "inbox": (InboxItemRepository, "mark_ref_done"),
            "final": (AgentRunStore, "finish_decision"),
        }[phase]
        setattr(cls, method, crash)
        client.post(f"/api/agent-runs/{run}/resume", json={"decision": "approve"})
        raise AssertionError("crash boundary not reached")


def main():
    if os.getenv("SLP_SYNTHETIC_CRASH_DIR"):
        probe(Path(os.environ["SLP_SYNTHETIC_CRASH_DIR"]), sys.argv[1])
        return
    for phase in ("race", "intent", "task", "inbox", "final"):
        with tempfile.TemporaryDirectory() as d:
            env = dict(
                os.environ,
                SLP_SYNTHETIC_CRASH_DIR=d,
                HOME=d,
                SLP_WORKBENCH_DATA_DIR=d,
                SLP_AGENT_REQUIRE_APPROVAL="1",
                SLP_WORKBENCH_DISABLE_AUTO_BACKUP="1",
                SLP_STORAGE_CONFIG_FILE=d + "/storage.json",
                SLP_MODEL_CONFIG_FILE=d + "/models.json",
            )
            steps = [(phase, 0)] if phase == "race" else [(phase, 73), ("verify", 0), ("verify", 0)]
            for action, code in steps:
                result = subprocess.run([sys.executable, __file__, action], env=env, timeout=45)
                assert result.returncode == code, (phase, action, result.returncode)
            print(phase, "200/409 OK" if phase == "race" else "restart twice OK", flush=True)


if __name__ == "__main__":
    main()
