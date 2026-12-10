"""D1 工作流模板：模板 → 案件实例 → 步骤清单。

取舍：不实现任务串联引擎（既脆弱又不可解释），而是把工作流做成
「可勾选的过程清单」——每步可选关联一个任务类型，律师按流程推进；
与 B1 的期限↔任务同源：步骤也能挂 task_id，方便从步骤跳到任务。
"""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from .cases import utc_now
from .db import connect as db_connect

VALID_TASK_TYPES = {"parse", "search", "summarize", "review", "litigation"}


def _val(row: Any, key: str, default: Any = None) -> Any:
    try:
        value = row[key]
    except (IndexError, KeyError):
        return default
    return default if value is None else value


def _loads(raw: Any, default: Any) -> Any:
    if not raw:
        return default
    if isinstance(raw, (list, dict)):
        return raw
    try:
        return json.loads(raw)
    except (TypeError, ValueError):
        return default


class WorkflowTemplate:
    def __init__(self, id: str, name: str, description: str, steps: list[dict], created_at: str):
        self.id = id
        self.name = name
        self.description = description
        self.steps = steps
        self.created_at = created_at

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "steps": self.steps,
            "created_at": self.created_at,
        }


class WorkflowRun:
    def __init__(self, id: str, case_id: str, template_id: str | None, name: str, created_at: str, steps: list[dict]):
        self.id = id
        self.case_id = case_id
        self.template_id = template_id
        self.name = name
        self.created_at = created_at
        self.steps = steps

    def to_dict(self) -> dict[str, Any]:
        done = sum(1 for step in self.steps if step["status"] == "done")
        return {
            "id": self.id,
            "case_id": self.case_id,
            "template_id": self.template_id,
            "name": self.name,
            "created_at": self.created_at,
            "steps": self.steps,
            "total": len(self.steps),
            "done": done,
        }


class WorkflowRepository:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path

    def connect(self):
        return db_connect(self.db_path)

    # ---------- 模板 ----------
    def list_templates(self) -> list[WorkflowTemplate]:
        with self.connect() as connection:
            rows = connection.execute("SELECT * FROM workflow_templates ORDER BY created_at DESC").fetchall()
        return [self._template(row) for row in rows]

    def get_template(self, template_id: str) -> WorkflowTemplate | None:
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM workflow_templates WHERE id = ?", (template_id,)).fetchone()
        return self._template(row) if row else None

    def create_template(self, name: str, steps: list[dict], description: str = "") -> WorkflowTemplate:
        template_id = str(uuid.uuid4())
        now = utc_now()
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO workflow_templates(id, name, description, steps, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (template_id, name, description, json.dumps(steps, ensure_ascii=False), now),
            )
        created = self.get_template(template_id)
        if created is None:
            raise RuntimeError("工作流模板创建失败")
        return created

    def delete_template(self, template_id: str) -> bool:
        with self.connect() as connection:
            result = connection.execute("DELETE FROM workflow_templates WHERE id = ?", (template_id,))
            return result.rowcount > 0

    # ---------- 实例 ----------
    def list_runs(self, case_id: str) -> list[WorkflowRun]:
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT * FROM workflow_runs WHERE case_id = ? ORDER BY created_at DESC",
                (case_id,),
            ).fetchall()
            runs = []
            for row in rows:
                steps = connection.execute(
                    """
                    SELECT id, step_key, title, task_type, status, task_id, completed_at
                    FROM workflow_run_steps
                    WHERE run_id = ?
                    ORDER BY rowid
                    """,
                    (row["id"],),
                ).fetchall()
                runs.append(
                    WorkflowRun(
                        id=row["id"],
                        case_id=row["case_id"],
                        template_id=_val(row, "template_id"),
                        name=row["name"],
                        created_at=row["created_at"],
                        steps=[
                            {
                                "id": step["id"],
                                "step_key": step["step_key"],
                                "title": step["title"],
                                "task_type": _val(step, "task_type"),
                                "status": step["status"],
                                "task_id": _val(step, "task_id"),
                                "completed_at": _val(step, "completed_at"),
                            }
                            for step in steps
                        ],
                    )
                )
        return runs

    def create_run(
        self,
        case_id: str,
        name: str,
        steps: list[dict],
        template_id: str | None = None,
    ) -> WorkflowRun:
        if not steps:
            raise ValueError("工作流至少需要一个步骤")
        run_id = str(uuid.uuid4())
        now = utc_now()
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO workflow_runs(id, case_id, template_id, name, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (run_id, case_id, template_id, name, now),
            )
            for index, step in enumerate(steps, start=1):
                connection.execute(
                    """
                    INSERT INTO workflow_run_steps(
                        id, run_id, step_key, title, task_type, status
                    ) VALUES (?, ?, ?, ?, ?, 'pending')
                    """,
                    (
                        str(uuid.uuid4()),
                        run_id,
                        str(step.get("key") or f"step-{index}"),
                        str(step.get("title") or f"步骤 {index}"),
                        step.get("task_type") if step.get("task_type") in VALID_TASK_TYPES else None,
                    ),
                )
        created = next((run for run in self.list_runs(case_id) if run.id == run_id), None)
        if created is None:
            raise RuntimeError("工作流实例创建失败")
        return created

    def update_step(self, run_id: str, step_id: str, status: str | None, task_id: str | None) -> dict:
        if status not in {"pending", "done"}:
            raise ValueError("status 只能是 pending 或 done")
        with self.connect() as connection:
            row = connection.execute(
                "SELECT id FROM workflow_run_steps WHERE id = ? AND run_id = ?",
                (step_id, run_id),
            ).fetchone()
            if row is None:
                raise LookupError("步骤不存在")
            connection.execute(
                """
                UPDATE workflow_run_steps
                SET status = ?, task_id = COALESCE(?, task_id), completed_at = ?
                WHERE id = ?
                """,
                (status, task_id, utc_now() if status == "done" else None, step_id),
            )
            updated = connection.execute(
                """
                SELECT id, step_key, title, task_type, status, task_id, completed_at
                FROM workflow_run_steps WHERE id = ?
                """,
                (step_id,),
            ).fetchone()
        return {
            "id": updated["id"],
            "step_key": updated["step_key"],
            "title": updated["title"],
            "task_type": _val(updated, "task_type"),
            "status": updated["status"],
            "task_id": _val(updated, "task_id"),
            "completed_at": _val(updated, "completed_at"),
        }

    def delete_run(self, run_id: str) -> bool:
        with self.connect() as connection:
            connection.execute("DELETE FROM workflow_run_steps WHERE run_id = ?", (run_id,))
            result = connection.execute("DELETE FROM workflow_runs WHERE id = ?", (run_id,))
            return result.rowcount > 0

    def _template(self, row: Any) -> WorkflowTemplate:
        return WorkflowTemplate(
            id=row["id"],
            name=row["name"],
            description=_val(row, "description", "") or "",
            steps=_loads(_val(row, "steps"), []),
            created_at=row["created_at"],
        )
