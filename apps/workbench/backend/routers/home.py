from datetime import date

from fastapi import APIRouter, HTTPException

from ..cases import CaseRepository
from ..consultations import ConsultationRepository
from ..db import connect as db_connect
from ..health import HealthChecker
from ..home import Home, HomeCounts


def create_home_router(
    *,
    health_checker: HealthChecker,
    repository: CaseRepository,
    consultation_repository: ConsultationRepository,
) -> APIRouter:
    router = APIRouter()

    @router.get("/api/home", response_model=Home)
    async def home():
        """首页聚合（R2 第 3 项）：最近案件、进行中咨询、待办计数、服务状态。"""
        readiness_report = await health_checker.check()
        recent_cases = repository.list()[:10]
        open_consultations = consultation_repository.list(status="open")[:5]
        with repository.connect() as connection:

            def count(sql: str, params: tuple = ()) -> int:
                row = connection.execute(sql, params).fetchone()
                return row["c"] if row else 0

            active_tasks = count("SELECT COUNT(*) AS c FROM tasks WHERE status IN ('queued', 'running')")
            failed_materials = count("SELECT COUNT(*) AS c FROM materials WHERE status = 'failed'")
            overdue_deadlines = count(
                "SELECT COUNT(*) AS c FROM deadlines WHERE is_completed = 0 AND due_date < ?",
                (date.today().isoformat(),),
            )
            todos = failed_materials + overdue_deadlines
            unconfirmed_outputs = 0
            for parent, versions in (
                ("research_summaries", "research_summary_versions"),
                ("contract_reviews", "contract_review_versions"),
                ("litigation_documents", "litigation_document_versions"),
            ):
                unconfirmed_outputs += count(
                    f"SELECT COUNT(*) AS c FROM {parent} p "
                    f"JOIN {versions} v ON v.id = p.current_version_id "
                    "WHERE v.status != 'confirmed'"
                )
        return Home(
            recent_cases=recent_cases,
            open_consultations=open_consultations,
            counts=HomeCounts(
                todos=todos,
                active_tasks=active_tasks,
                unconfirmed_outputs=unconfirmed_outputs,
                failed_materials=failed_materials,
            ),
            services=readiness_report,
        )

    @router.get("/api/home/items")
    def home_items(kind: str, limit: int = 50):
        """首页统计明细：待办 / 进行中任务 / 待审核成果。"""
        if kind not in ("todo", "active", "review"):
            raise HTTPException(status_code=422, detail="kind 只能是 todo/active/review")
        limit = max(1, min(limit, 200))
        today = date.today().isoformat()
        with db_connect(repository.db_path) as connection:
            if kind == "todo":
                rows = connection.execute(
                    """
                    SELECT 'deadline:' || d.id AS id, d.title AS name, '期限' AS item_type,
                           c.name AS case_name, d.created_at AS start_at, d.due_date AS end_at,
                           '已逾期' AS status
                    FROM deadlines d JOIN cases c ON c.id = d.case_id
                    WHERE d.is_completed = 0 AND d.due_date < ?
                    UNION ALL
                    SELECT 'material:' || m.id, m.original_name, '材料解析', c.name,
                           m.created_at, m.updated_at, '解析失败'
                    FROM materials m JOIN cases c ON c.id = m.case_id
                    WHERE m.status = 'failed'
                    ORDER BY start_at DESC LIMIT ?
                    """,
                    (today, limit),
                ).fetchall()
            elif kind == "active":
                rows = connection.execute(
                    """
                    SELECT 'task:' || t.id AS id, t.title AS name, t.task_type AS item_type,
                           c.name AS case_name, t.created_at AS start_at, t.finished_at AS end_at,
                           CASE t.status WHEN 'queued' THEN '排队中' ELSE '执行中' END AS status
                    FROM tasks t JOIN cases c ON c.id = t.case_id
                    WHERE t.status IN ('queued', 'running')
                    ORDER BY t.created_at DESC LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
            else:
                rows = connection.execute(
                    """
                    SELECT 'summary:' || s.id AS id, s.title AS name, '研究摘要' AS item_type,
                           c.name AS case_name, v.saved_at AS start_at, '' AS end_at, '待审核' AS status
                    FROM research_summaries s
                    JOIN cases c ON c.id = s.case_id
                    JOIN research_summary_versions v ON v.id = s.current_version_id
                    WHERE v.status != 'confirmed'
                    UNION ALL
                    SELECT 'review:' || r.id, r.title, '合同审查', c.name,
                           v.saved_at, '', '待审核'
                    FROM contract_reviews r
                    JOIN cases c ON c.id = r.case_id
                    JOIN contract_review_versions v ON v.id = r.current_version_id
                    WHERE v.status != 'confirmed'
                    UNION ALL
                    SELECT 'litigation:' || d.id, d.title, '诉讼文书', c.name,
                           v.saved_at, '', '待审核'
                    FROM litigation_documents d
                    JOIN cases c ON c.id = d.case_id
                    JOIN litigation_document_versions v ON v.id = d.current_version_id
                    WHERE v.status != 'confirmed'
                    ORDER BY start_at DESC LIMIT ?
                    """,
                    (limit,),
                ).fetchall()
        return {"items": [dict(row) for row in rows]}

    return router
