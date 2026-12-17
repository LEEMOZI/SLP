"""Agent 运行记录存储。

独立于 workbench.db：LangGraph checkpoint 与 Agent 运行事件不参与主库迁移，
避免把框架内部表混入业务 schema（migrations.py 仍由 Database Owner 管理）。
"""

from __future__ import annotations

import json
import sqlite3
import uuid
from pathlib import Path
from typing import Any

from ..cases import utc_now
from ..contract_reviews import VersionConflict
from ..db import connect as db_connect
from .schemas import AgentEvent, AgentRun

_UNSET = object()


def _loads(value: str | None) -> dict[str, Any]:
    if not value:
        return {}
    try:
        parsed = json.loads(value)
    except (TypeError, ValueError):
        return {}
    return parsed if isinstance(parsed, dict) else {}


def _dumps(value: dict[str, Any] | None) -> str | None:
    return json.dumps(value, ensure_ascii=False) if value is not None else None


class AgentRunStore:
    def __init__(self, db_path: Path | str) -> None:
        self.db_path = Path(db_path)

    def connect(self):
        return db_connect(self.db_path)

    def initialize(self) -> None:
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        try:
            self.db_path.touch(mode=0o600, exist_ok=True)
            self.db_path.chmod(0o600)
        except OSError:
            pass
        with self.connect() as connection:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.executescript(
                """
                CREATE TABLE IF NOT EXISTS agent_runs (
                    id TEXT PRIMARY KEY,
                    task_id TEXT NOT NULL,
                    attempt_id TEXT NOT NULL,
                    case_id TEXT NOT NULL,
                    review_id TEXT,
                    document_id TEXT,
                    resource_title TEXT,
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
                );
                CREATE INDEX IF NOT EXISTS idx_agent_runs_task
                    ON agent_runs(task_id, attempt_id);
                CREATE INDEX IF NOT EXISTS idx_agent_runs_case_created
                    ON agent_runs(case_id, created_at DESC);
                CREATE TABLE IF NOT EXISTS approval_outbox (
                    run_id TEXT PRIMARY KEY REFERENCES agent_runs(id) ON DELETE CASCADE,
                    decision_id TEXT NOT NULL UNIQUE,
                    request TEXT NOT NULL,
                    source TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS agent_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    run_id TEXT NOT NULL,
                    sequence INTEGER NOT NULL,
                    type TEXT NOT NULL,
                    node TEXT,
                    message TEXT NOT NULL,
                    payload TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    UNIQUE(run_id, sequence)
                );
                CREATE INDEX IF NOT EXISTS idx_agent_events_run
                    ON agent_events(run_id, sequence);
                CREATE TABLE IF NOT EXISTS agent_operations (
                    operation_id TEXT PRIMARY KEY,
                    run_id TEXT NOT NULL,
                    kind TEXT NOT NULL,
                    status TEXT NOT NULL,
                    result TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_agent_operations_run
                    ON agent_operations(run_id);
                """
            )
            columns = {row["name"] for row in connection.execute("PRAGMA table_info(agent_runs)").fetchall()}
            if "review_id" not in columns:
                connection.execute("ALTER TABLE agent_runs ADD COLUMN review_id TEXT")
            if "document_id" not in columns:
                connection.execute("ALTER TABLE agent_runs ADD COLUMN document_id TEXT")
            if "resource_title" not in columns:
                connection.execute("ALTER TABLE agent_runs ADD COLUMN resource_title TEXT")

    def reserve_decision(self, run_id, request, source):
        decision_id = uuid.uuid4().hex
        with self.connect() as db:
            inserted = db.execute(
                """
                INSERT OR IGNORE INTO approval_outbox
                SELECT id, ?, ?, ?, ? FROM agent_runs WHERE id=? AND status='waiting_approval'
            """,
                (decision_id, request, source, utc_now(), run_id),
            )
            if not inserted.rowcount:
                raise VersionConflict()
        return decision_id

    def pending_decisions(self):
        with self.connect() as db:
            return db.execute("SELECT * FROM approval_outbox ORDER BY created_at").fetchall()

    def finish_decision(self, decision_id):
        with self.connect() as db:
            db.execute("DELETE FROM approval_outbox WHERE decision_id=?", (decision_id,))

    def has_event(self, run_id, event):
        with self.connect() as db:
            return (
                db.execute("SELECT 1 FROM agent_events WHERE run_id=? AND type=? LIMIT 1", (run_id, event)).fetchone()
                is not None
            )

    def recover_interrupted(self) -> int:
        """服务重启后无法确认上次图执行结果，把遗留运行标记为失败。"""
        now = utc_now()
        detail = "服务重启，无法确认上次 Agent 执行结果；可基于原输入重新发起"
        with self.connect() as connection:
            rows = connection.execute("SELECT id FROM agent_runs WHERE status IN ('queued', 'running')").fetchall()
            for row in rows:
                connection.execute(
                    """
                    UPDATE agent_runs
                    SET status = 'recovery_pending', error = ?, updated_at = ?, finished_at = ?
                    WHERE id = ?
                    """,
                    (detail, now, now, row["id"]),
                )
        for row in rows:
            self.append_event(
                row["id"],
                event_type="run_recovered",
                message=detail,
                payload={},
            )
        return len(rows)

    def create_run(
        self,
        *,
        task_id: str,
        attempt_id: str,
        case_id: str,
        workflow: str,
        thread_id: str,
        input_snapshot: dict[str, Any],
        run_id: str | None = None,
        review_id: str | None = None,
        document_id: str | None = None,
        resource_title: str | None = None,
    ) -> AgentRun:
        now = utc_now()
        run_id = run_id or str(uuid.uuid4())
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO agent_runs(
                    id, task_id, attempt_id, case_id, review_id, document_id, resource_title, workflow, status, thread_id,
                    input_snapshot, state, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, '{}', ?, ?)
                """,
                (
                    run_id,
                    task_id,
                    attempt_id,
                    case_id,
                    review_id,
                    document_id,
                    resource_title,
                    workflow,
                    thread_id,
                    json.dumps(input_snapshot, ensure_ascii=False),
                    now,
                    now,
                ),
            )
        return self.get_run(run_id)

    def get_run(self, run_id: str) -> AgentRun:
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM agent_runs WHERE id = ?", (run_id,)).fetchone()
        if row is None:
            raise LookupError(run_id)
        return self._run_from_row(row)

    def find_run(self, run_id: str) -> AgentRun | None:
        try:
            return self.get_run(run_id)
        except LookupError:
            return None

    def find_by_task(self, task_id: str, attempt_id: str | None = None) -> AgentRun | None:
        query = "SELECT * FROM agent_runs WHERE task_id = ?"
        parameters: tuple[Any, ...] = (task_id,)
        if attempt_id is not None:
            query += " AND attempt_id = ?"
            parameters += (attempt_id,)
        query += " ORDER BY created_at DESC LIMIT 1"
        with self.connect() as connection:
            row = connection.execute(query, parameters).fetchone()
        return self._run_from_row(row) if row is not None else None

    def find_by_review(self, review_id: str) -> AgentRun | None:
        with self.connect() as connection:
            row = connection.execute(
                """
                SELECT * FROM agent_runs
                WHERE review_id = ?
                ORDER BY created_at DESC LIMIT 1
                """,
                (review_id,),
            ).fetchone()
        return self._run_from_row(row) if row is not None else None

    def find_waiting_by_review(self, review_id: str) -> AgentRun | None:
        with self.connect() as connection:
            row = connection.execute(
                """
                SELECT * FROM agent_runs
                WHERE review_id = ? AND status = 'waiting_approval'
                ORDER BY created_at DESC LIMIT 1
                """,
                (review_id,),
            ).fetchone()
        return self._run_from_row(row) if row is not None else None

    def mark_approved_by_review(
        self, review_id: str, comment: str = "在合同审查页确认", *, expected_run_id: str | None = None
    ) -> AgentRun | None:
        run = self.find_waiting_by_review(review_id)
        if expected_run_id and (not run or run.id != expected_run_id):
            raise VersionConflict()
        if run is None:
            return None
        now = utc_now()
        result = dict(run.result or {})
        result["approval"] = {"decision": "approve", "comment": comment, "source": "review_confirm"}
        updated = self.update_run(
            run.id,
            status="approved",
            result=result,
            finished_at=now,
        )
        self.append_event(
            run.id,
            event_type="approval_recorded",
            message="合同审查页已确认，Agent 运行标记为 approved",
            node="approval",
            payload={"decision": "approve", "source": "review_confirm"},
        )
        return updated

    def find_by_document(self, document_id: str) -> AgentRun | None:
        with self.connect() as connection:
            row = connection.execute(
                """
                SELECT * FROM agent_runs
                WHERE document_id = ?
                ORDER BY created_at DESC LIMIT 1
                """,
                (document_id,),
            ).fetchone()
        return self._run_from_row(row) if row is not None else None

    def find_waiting_by_document(self, document_id: str) -> AgentRun | None:
        with self.connect() as connection:
            row = connection.execute(
                """
                SELECT * FROM agent_runs
                WHERE document_id = ? AND status = 'waiting_approval'
                ORDER BY created_at DESC LIMIT 1
                """,
                (document_id,),
            ).fetchone()
        return self._run_from_row(row) if row is not None else None

    def mark_approved_by_document(
        self, document_id: str, comment: str = "在文书页确认", *, expected_run_id: str | None = None
    ) -> AgentRun | None:
        run = self.find_waiting_by_document(document_id)
        if expected_run_id and (not run or run.id != expected_run_id):
            raise VersionConflict()
        if run is None:
            return None
        result = dict(run.result or {})
        result["approval"] = {"decision": "approve", "comment": comment, "source": "document_confirm"}
        updated = self.update_run(
            run.id,
            status="approved",
            result=result,
            finished_at=utc_now(),
        )
        self.append_event(
            run.id,
            event_type="approval_recorded",
            message="文书页已确认，Agent 运行标记为 approved",
            node="approval",
            payload={"decision": "approve", "source": "document_confirm"},
        )
        return updated

    @staticmethod
    def _run_filters(
        *,
        status: str | None = None,
        workflow: str | None = None,
        case_id: str | None = None,
    ) -> tuple[str, list[Any]]:
        clauses: list[str] = []
        parameters: list[Any] = []
        if status:
            clauses.append("status = ?")
            parameters.append(status)
        if workflow:
            clauses.append("workflow = ?")
            parameters.append(workflow)
        if case_id:
            clauses.append("case_id = ?")
            parameters.append(case_id)
        return (f"WHERE {' AND '.join(clauses)}" if clauses else "", parameters)

    def list_runs(
        self,
        *,
        status: str | None = None,
        workflow: str | None = None,
        case_id: str | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> list[AgentRun]:
        where, parameters = self._run_filters(status=status, workflow=workflow, case_id=case_id)
        with self.connect() as connection:
            rows = connection.execute(
                f"""
                SELECT * FROM agent_runs
                {where}
                ORDER BY created_at DESC, id DESC
                LIMIT ? OFFSET ?
                """,
                (*parameters, limit, offset),
            ).fetchall()
        return [self._run_from_row(row) for row in rows]

    def list_expired_terminal_runs(
        self,
        *,
        cutoff: str,
        statuses: tuple[str, ...] = ("completed", "failed", "cancelled"),
    ) -> list[AgentRun]:
        placeholders = ", ".join("?" for _ in statuses)
        with self.connect() as connection:
            rows = connection.execute(
                f"""
                SELECT * FROM agent_runs
                WHERE status IN ({placeholders}) AND created_at < ?
                ORDER BY created_at ASC
                """,
                (*statuses, cutoff),
            ).fetchall()
        return [self._run_from_row(row) for row in rows]

    def count_runs(
        self,
        *,
        status: str | None = None,
        workflow: str | None = None,
        case_id: str | None = None,
    ) -> int:
        where, parameters = self._run_filters(status=status, workflow=workflow, case_id=case_id)
        with self.connect() as connection:
            row = connection.execute(
                f"SELECT COUNT(*) AS total FROM agent_runs {where}",
                parameters,
            ).fetchone()
        return int(row["total"]) if row is not None else 0

    def count_by_status(
        self,
        *,
        workflow: str | None = None,
        case_id: str | None = None,
    ) -> dict[str, int]:
        where, parameters = self._run_filters(workflow=workflow, case_id=case_id)
        with self.connect() as connection:
            rows = connection.execute(
                f"""
                SELECT status, COUNT(*) AS total
                FROM agent_runs
                {where}
                GROUP BY status
                """,
                parameters,
            ).fetchall()
        return {row["status"]: int(row["total"]) for row in rows}

    def update_run(
        self,
        run_id: str,
        *,
        status: str | object = _UNSET,
        state: dict[str, Any] | object = _UNSET,
        result: dict[str, Any] | None | object = _UNSET,
        error: str | None | object = _UNSET,
        started_at: str | None | object = _UNSET,
        finished_at: str | None | object = _UNSET,
    ) -> AgentRun:
        assignments = ["updated_at = ?"]
        parameters: list[Any] = [utc_now()]
        if status is not _UNSET:
            assignments.append("status = ?")
            parameters.append(status)
        if state is not _UNSET:
            assignments.append("state = ?")
            parameters.append(json.dumps(state, ensure_ascii=False))
        if result is not _UNSET:
            assignments.append("result = ?")
            parameters.append(_dumps(result))
        if error is not _UNSET:
            assignments.append("error = ?")
            parameters.append(error)
        if started_at is not _UNSET:
            assignments.append("started_at = ?")
            parameters.append(started_at)
        if finished_at is not _UNSET:
            assignments.append("finished_at = ?")
            parameters.append(finished_at)
        parameters.append(run_id)
        with self.connect() as connection:
            approval = status in ("approved", "rejected")
            guard = " AND status = 'waiting_approval'" if approval else ""
            updated = connection.execute(
                f"UPDATE agent_runs SET {', '.join(assignments)} WHERE id = ?{guard}",
                parameters,
            )
            if approval and updated.rowcount != 1:
                raise VersionConflict()
        return self.get_run(run_id)

    def append_event(
        self,
        run_id: str,
        *,
        event_type: str,
        message: str,
        node: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> AgentEvent:
        now = utc_now()
        sequence = 0
        event_id = 0
        for attempt in range(3):
            try:
                with self.connect() as connection:
                    row = connection.execute(
                        "SELECT COALESCE(MAX(sequence), 0) + 1 AS next FROM agent_events WHERE run_id = ?",
                        (run_id,),
                    ).fetchone()
                    sequence = int(row["next"])
                    cursor = connection.execute(
                        """
                        INSERT INTO agent_events(run_id, sequence, type, node, message, payload, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            run_id,
                            sequence,
                            event_type,
                            node,
                            message,
                            json.dumps(payload or {}, ensure_ascii=False),
                            now,
                        ),
                    )
                    event_id = int(cursor.lastrowid)
                break
            except sqlite3.IntegrityError:
                if attempt == 2:
                    raise
        return AgentEvent(
            id=event_id,
            run_id=run_id,
            sequence=sequence,
            type=event_type,
            node=node,
            message=message,
            payload=payload or {},
            created_at=now,
        )

    def count_events(self, run_id: str) -> int:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT COUNT(*) AS total FROM agent_events WHERE run_id = ?",
                (run_id,),
            ).fetchone()
        return int(row["total"]) if row is not None else 0

    def list_events(self, run_id: str, limit: int = 200) -> list[AgentEvent]:
        with self.connect() as connection:
            rows = connection.execute(
                """
                SELECT * FROM agent_events WHERE run_id = ?
                ORDER BY sequence LIMIT ?
                """,
                (run_id, limit),
            ).fetchall()
        return [self._event_from_row(row) for row in rows]

    def record_operation(
        self,
        operation_id: str,
        *,
        run_id: str,
        kind: str,
        status: str,
        result: dict[str, Any] | None = None,
    ) -> None:
        now = utc_now()
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO agent_operations(operation_id, run_id, kind, status, result, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(operation_id) DO UPDATE SET
                    status = excluded.status,
                    result = excluded.result,
                    updated_at = excluded.updated_at
                """,
                (operation_id, run_id, kind, status, _dumps(result), now, now),
            )

    def get_operation(self, operation_id: str) -> dict[str, Any] | None:
        with self.connect() as connection:
            row = connection.execute(
                "SELECT * FROM agent_operations WHERE operation_id = ?",
                (operation_id,),
            ).fetchone()
        if row is None:
            return None
        return {
            "operation_id": row["operation_id"],
            "run_id": row["run_id"],
            "kind": row["kind"],
            "status": row["status"],
            "result": _loads(row["result"]),
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    @staticmethod
    def _run_from_row(row: sqlite3.Row) -> AgentRun:
        values = dict(row)
        values["input_snapshot"] = _loads(values.get("input_snapshot"))
        values["state"] = _loads(values.get("state"))
        values["result"] = _loads(values.get("result")) if values.get("result") else None
        return AgentRun(**values)

    @staticmethod
    def _event_from_row(row: sqlite3.Row) -> AgentEvent:
        values = dict(row)
        values["payload"] = _loads(values.get("payload"))
        return AgentEvent(**values)
