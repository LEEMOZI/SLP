import asyncio
import sqlite3
from datetime import datetime, timedelta, UTC
from typing import TypedDict

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt

from apps.workbench.backend.agent_runtime.runtime import AgentRuntime
from apps.workbench.backend.agent_runtime.store import AgentRunStore
from apps.workbench.backend.contract_reviews import VersionConflict


class CounterState(TypedDict, total=False):
    value: int
    decision: str


class GateState(TypedDict, total=False):
    value: int
    decision: str


class Recorder:
    def __init__(self):
        self.events = []
        self.reports = []

    async def report(self, *, stage, detail, progress=None):
        self.reports.append((stage, detail, progress))

    async def event(self, *, event_type, message, node=None, payload=None):
        self.events.append((event_type, message, node, payload or {}))

    def check_cancel(self):
        return None


def _counter_graph(_context):
    graph = StateGraph(CounterState)
    graph.add_node("increment", lambda state: {"value": state["value"] + 1})
    graph.add_edge(START, "increment")
    graph.add_edge("increment", END)
    return graph


def _gate_graph(_context):
    def prepare(_state):
        return {"value": 1}

    def gate(_state):
        return {"decision": interrupt({"question": "approve?"})}

    def finish(state):
        return {"value": state["value"] + 10}

    graph = StateGraph(GateState)
    graph.add_node("prepare", prepare)
    graph.add_node("gate", gate)
    graph.add_node("finish", finish)
    graph.add_edge(START, "prepare")
    graph.add_edge("prepare", "gate")
    graph.add_edge("gate", "finish")
    graph.add_edge("finish", END)
    return graph


def test_store_recovers_runs_left_running_after_restart(tmp_path):
    store = AgentRunStore(tmp_path / "agent_runtime.db")
    store.initialize()
    assert (store.db_path.stat().st_mode & 0o777) == 0o600
    run = store.create_run(
        task_id="task-1",
        attempt_id="attempt-1",
        case_id="case-1",
        workflow="contract_review",
        thread_id="thread-1",
        input_snapshot={},
    )
    store.update_run(run.id, status="running")

    assert store.recover_interrupted() == 1
    recovered = store.get_run(run.id)
    assert recovered.status == "recovery_pending"
    assert "服务重启" in (recovered.error or "")
    assert any(event.type == "run_recovered" for event in store.list_events(run.id))


def test_store_adds_review_id_to_existing_agent_runs_table(tmp_path):
    db_path = tmp_path / "agent_runtime.db"
    with sqlite3.connect(db_path) as connection:
        connection.execute(
            """
            CREATE TABLE agent_runs (
                id TEXT PRIMARY KEY,
                task_id TEXT NOT NULL,
                attempt_id TEXT NOT NULL,
                case_id TEXT NOT NULL,
                workflow TEXT NOT NULL,
                status TEXT NOT NULL,
                thread_id TEXT NOT NULL,
                input_snapshot TEXT NOT NULL DEFAULT '{}',
                state TEXT NOT NULL DEFAULT '{}',
                result TEXT,
                error TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                started_at TEXT,
                finished_at TEXT
            )
            """
        )

    AgentRunStore(db_path).initialize()

    with sqlite3.connect(db_path) as connection:
        columns = {row[1] for row in connection.execute("PRAGMA table_info(agent_runs)")}
    assert "review_id" in columns
    assert "document_id" in columns
    assert "resource_title" in columns


def test_store_lists_filters_and_counts_runs(tmp_path):
    store = AgentRunStore(tmp_path / "agent_runtime.db")
    store.initialize()
    review_run = store.create_run(
        task_id="task-review",
        attempt_id="attempt-review",
        case_id="case-1",
        review_id="review-1",
        resource_title="软件服务合同审查",
        workflow="contract_review",
        thread_id="thread-review",
        input_snapshot={},
    )
    document_run = store.create_run(
        task_id="task-doc",
        attempt_id="attempt-doc",
        case_id="case-1",
        document_id="doc-1",
        resource_title="民事起诉状",
        workflow="litigation_draft",
        thread_id="thread-doc",
        input_snapshot={},
    )
    store.update_run(review_run.id, status="waiting_approval")
    with pytest.raises(VersionConflict):
        store.update_run(document_run.id, status="approved")
    store.update_run(document_run.id, status="waiting_approval")
    store.update_run(document_run.id, status="approved")
    with pytest.raises(VersionConflict):
        store.update_run(document_run.id, status="rejected")

    contract_runs = store.list_runs(workflow="contract_review")
    assert [run.id for run in contract_runs] == [review_run.id]
    assert contract_runs[0].resource_title == "软件服务合同审查"
    assert store.count_runs(status="waiting_approval") == 1
    assert store.count_by_status() == {"waiting_approval": 1, "approved": 1}


def test_runtime_executes_graph_and_records_node_events(tmp_path):
    async def scenario():
        runtime = AgentRuntime(
            db_path=tmp_path / "checkpoints.db",
            checkpointer=InMemorySaver(),
        )
        runtime.register("counter", _counter_graph)
        recorder = Recorder()

        result = await runtime.execute(
            workflow="counter",
            thread_id="thread-1",
            input_state={"value": 1},
            graph_context=None,
            node_context=recorder,
        )

        assert result.interrupted is False
        assert result.state["value"] == 2
        assert result.last_node == "increment"
        assert any(event[0] == "node_completed" for event in recorder.events)

    asyncio.run(scenario())


def test_runtime_checkpoints_interrupt_and_resumes_in_new_instance(tmp_path):
    db_path = tmp_path / "checkpoints.db"

    async def first_pass():
        runtime = AgentRuntime(db_path=db_path)
        runtime.register("gate", _gate_graph)
        recorder = Recorder()
        result = await runtime.execute(
            workflow="gate",
            thread_id="thread-gate",
            input_state={"value": 0},
            graph_context=None,
            node_context=recorder,
        )
        assert result.interrupted is True
        assert result.state["value"] == 1
        assert result.interrupts[0]["value"] == {"question": "approve?"}
        assert (db_path.stat().st_mode & 0o777) == 0o600

    async def second_pass():
        runtime = AgentRuntime(db_path=db_path)
        runtime.register("gate", _gate_graph)
        recorder = Recorder()
        result = await runtime.resume(
            workflow="gate",
            thread_id="thread-gate",
            value="approved",
            graph_context=None,
            node_context=recorder,
        )
        assert result.interrupted is False
        assert result.state["value"] == 11
        assert result.state["decision"] == "approved"

    asyncio.run(first_pass())
    asyncio.run(second_pass())


def test_runtime_cleanup_expired_checkpoints(tmp_path, monkeypatch):
    async def scenario():
        checkpoints_db = tmp_path / "agent_checkpoints.db"
        store = AgentRunStore(tmp_path / "agent_runtime.db")
        store.initialize()
        runtime = AgentRuntime(db_path=checkpoints_db, run_store=store)
        runtime.register("counter", _counter_graph)
        recorder = Recorder()

        old_run = store.create_run(
            task_id="task-old",
            attempt_id="attempt-old",
            case_id="case-1",
            workflow="counter",
            thread_id="thread-old",
            input_snapshot={},
        )
        active_run = store.create_run(
            task_id="task-active",
            attempt_id="attempt-active",
            case_id="case-1",
            workflow="counter",
            thread_id="thread-active",
            input_snapshot={},
        )
        recent_run = store.create_run(
            task_id="task-recent",
            attempt_id="attempt-recent",
            case_id="case-1",
            workflow="counter",
            thread_id="thread-recent",
            input_snapshot={},
        )
        for run in (old_run, active_run, recent_run):
            await runtime.execute(
                workflow="counter",
                thread_id=run.thread_id,
                input_state={"value": 1},
                graph_context=None,
                node_context=recorder,
            )
        store.update_run(old_run.id, status="completed")
        store.update_run(active_run.id, status="running")
        store.update_run(recent_run.id, status="completed")
        old_stamp = (datetime.now(UTC) - timedelta(days=40)).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        with sqlite3.connect(store.db_path) as connection:
            connection.execute(
                "UPDATE agent_runs SET created_at = ? WHERE id = ?",
                (old_stamp, old_run.id),
            )

        monkeypatch.setenv("SLP_AGENT_CHECKPOINT_RETENTION_DAYS", "3650")
        assert await runtime.cleanup_expired_checkpoints() == 0
        monkeypatch.setenv("SLP_AGENT_CHECKPOINT_RETENTION_DAYS", "30")
        assert await runtime.cleanup_expired_checkpoints() == 1

        with sqlite3.connect(checkpoints_db) as connection:
            counts = {
                thread_id: connection.execute(
                    "SELECT COUNT(*) FROM checkpoints WHERE thread_id = ?",
                    (thread_id,),
                ).fetchone()[0]
                for thread_id in ("thread-old", "thread-active", "thread-recent")
            }
        assert counts["thread-old"] == 0
        assert counts["thread-active"] > 0
        assert counts["thread-recent"] > 0

    asyncio.run(scenario())
