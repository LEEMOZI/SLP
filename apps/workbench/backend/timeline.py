from pydantic import BaseModel


class TimelineEvent(BaseModel):
    id: str
    type: str
    title: str
    at: str
    detail: dict = {}


class TimelinePage(BaseModel):
    items: list[TimelineEvent]
    total: int
    next_cursor: int | None = None


def _parse_finished_status(status: str) -> str:
    return "success" if status == "success" else "partial" if status == "partial" else "failed"


def collect_events(connection, case_id: str) -> list[TimelineEvent] | None:
    """聚合单个案件的生命周期事件；案件不存在返回 None。"""
    case = connection.execute("SELECT id, name, created_at, archived_at FROM cases WHERE id = ?", (case_id,)).fetchone()
    if case is None:
        return None

    events: list[TimelineEvent] = [
        TimelineEvent(
            id=f"case.created:{case['id']}",
            type="case.created",
            title=f"案件创建：{case['name']}",
            at=case["created_at"],
            detail={},
        )
    ]
    if case["archived_at"]:
        events.append(
            TimelineEvent(
                id=f"case.archived:{case['id']}",
                type="case.archived",
                title="案件归档",
                at=case["archived_at"],
                detail={},
            )
        )

    for row in connection.execute(
        "SELECT id, original_name, status, created_at FROM materials WHERE case_id = ?",
        (case_id,),
    ).fetchall():
        events.append(
            TimelineEvent(
                id=f"material.uploaded:{row['id']}",
                type="material.uploaded",
                title=f"上传材料：{row['original_name']}",
                at=row["created_at"],
                detail={"material_id": row["id"], "status": row["status"]},
            )
        )

    for row in connection.execute(
        """
        SELECT v.id, v.status, v.char_count, v.finished_at,
               m.id AS material_id, m.original_name
        FROM material_parse_versions v
        JOIN materials m ON m.id = v.material_id
        WHERE m.case_id = ? AND v.finished_at IS NOT NULL
        """,
        (case_id,),
    ).fetchall():
        outcome = _parse_finished_status(row["status"])
        label = (
            "材料解析完成" if outcome == "success" else "材料解析部分完成" if outcome == "partial" else "材料解析失败"
        )
        events.append(
            TimelineEvent(
                id=f"material.parsed:{row['id']}",
                type="material.parsed",
                title=f"{label}：{row['original_name']}",
                at=row["finished_at"],
                detail={
                    "material_id": row["material_id"],
                    "status": outcome,
                    "char_count": row["char_count"],
                },
            )
        )

    for row in connection.execute(
        "SELECT id, title, created_at FROM consultations WHERE case_id = ?",
        (case_id,),
    ).fetchall():
        events.append(
            TimelineEvent(
                id=f"consultation.created:{row['id']}",
                type="consultation.created",
                title=f"咨询转入：{row['title']}",
                at=row["created_at"],
                detail={"consultation_id": row["id"]},
            )
        )

    for parent, versions, event_type, title_prefix in (
        ("research_summaries", "research_summary_versions", "summary", "研究摘要"),
        ("contract_reviews", "contract_review_versions", "review", "合同审查"),
        (
            "litigation_documents",
            "litigation_document_versions",
            "litigation",
            "诉讼文书",
        ),
    ):
        for row in connection.execute(
            f"SELECT id, title, created_at FROM {parent} WHERE case_id = ?",
            (case_id,),
        ).fetchall():
            events.append(
                TimelineEvent(
                    id=f"{event_type}.created:{row['id']}",
                    type=f"{event_type}.created",
                    title=f"{title_prefix}创建：{row['title']}",
                    at=row["created_at"],
                    detail={"id": row["id"]},
                )
            )
        for row in connection.execute(
            f"""
            SELECT v.id, v.confirmed_at, p.title
            FROM {versions} v
            JOIN {parent} p ON p.id = v.{"summary_id" if parent == "research_summaries" else "review_id" if parent == "contract_reviews" else "document_id"}
            WHERE p.case_id = ? AND v.confirmed_at IS NOT NULL
            """,
            (case_id,),
        ).fetchall():
            events.append(
                TimelineEvent(
                    id=f"{event_type}.confirmed:{row['id']}",
                    type=f"{event_type}.confirmed",
                    title=f"{title_prefix}确认：{row['title']}",
                    at=row["confirmed_at"],
                    detail={"id": row["id"]},
                )
            )

    for row in connection.execute(
        """
        SELECT id, summary_title, format, kind, exported_at
        FROM delivery_versions WHERE case_id = ?
        """,
        (case_id,),
    ).fetchall():
        events.append(
            TimelineEvent(
                id=f"delivery.exported:{row['id']}",
                type="delivery.exported",
                title=f"导出交付：{row['summary_title']}（{str(row['format']).upper()}）",
                at=row["exported_at"],
                detail={
                    "delivery_id": row["id"],
                    "kind": row["kind"],
                    "format": row["format"],
                },
            )
        )

    return events


def build_page(
    events: list[TimelineEvent],
    types: set[str] | None = None,
    cursor: int = 0,
    limit: int = 50,
) -> TimelinePage:
    if types:
        events = [event for event in events if event.type in types]
    ordered = sorted(events, key=lambda item: (item.at, item.id), reverse=True)
    window = ordered[cursor : cursor + limit]
    next_cursor = cursor + limit if cursor + limit < len(ordered) else None
    return TimelinePage(items=window, total=len(ordered), next_cursor=next_cursor)
