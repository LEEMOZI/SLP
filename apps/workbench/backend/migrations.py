import sqlite3

from .cases import utc_now

MIGRATION_VERSIONS = {
    1: "task_creation_idempotency",
    2: "material_parse_versions",
    3: "evidence_items_and_documents",
    4: "research_summaries",
    5: "delivery_versions",
    6: "contract_reviews",
    7: "delivery_polymorphic",
    8: "litigation_documents",
    9: "clients_contacts_consultations_members",
    10: "review_risk_decisions",
    11: "case_fact_sheets",
    12: "document_template_library",
    13: "delivery_document_id",
    14: "delivery_version_id_drop_fk",
    15: "material_clauses_review_issues",
    16: "deadlines_audit_logs_playbook",
    17: "review_issues_add_created_at",
    18: "deadlines_task_link",
    19: "extraction_tables",
    20: "workflow_templates",
    21: "case_categories",
    22: "app_settings",
    23: "inbox_items",
    24: "client_categories",
    25: "client_profile_fields",
}


def _columns(connection: sqlite3.Connection, table: str) -> dict[str, sqlite3.Row]:
    return {row[1]: row for row in connection.execute(f"PRAGMA table_info({table})").fetchall()}


def run_migrations(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    applied = {row[0] for row in connection.execute("SELECT version FROM schema_migrations").fetchall()}
    if 1 not in applied:
        columns = _columns(connection, "tasks")
        if "client_request_id" not in columns:
            connection.execute("ALTER TABLE tasks ADD COLUMN client_request_id TEXT")
        if "request_hash" not in columns:
            connection.execute("ALTER TABLE tasks ADD COLUMN request_hash TEXT")
        connection.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_client_request
            ON tasks(case_id, task_type, client_request_id)
            WHERE client_request_id IS NOT NULL
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (1, MIGRATION_VERSIONS[1]),
        )
    if 2 not in applied:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS materials (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                original_name TEXT NOT NULL,
                format TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                sha256 TEXT NOT NULL,
                storage_key TEXT NOT NULL UNIQUE,
                status TEXT NOT NULL,
                current_version_id TEXT,
                latest_task_id TEXT,
                client_request_id TEXT,
                request_hash TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE UNIQUE INDEX IF NOT EXISTS idx_materials_client_request
            ON materials(case_id, client_request_id)
            WHERE client_request_id IS NOT NULL;
            CREATE INDEX IF NOT EXISTS idx_materials_case_created
            ON materials(case_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_materials_case_hash
            ON materials(case_id, sha256);

            CREATE TABLE IF NOT EXISTS material_parse_versions (
                id TEXT PRIMARY KEY,
                material_id TEXT NOT NULL REFERENCES materials(id),
                task_id TEXT NOT NULL REFERENCES tasks(id),
                attempt_id TEXT NOT NULL UNIQUE REFERENCES task_attempts(id),
                parser_version TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL,
                page_count INTEGER,
                segment_count INTEGER NOT NULL DEFAULT 0,
                char_count INTEGER NOT NULL DEFAULT 0,
                locator_type TEXT,
                coverage TEXT NOT NULL DEFAULT '{}',
                error TEXT,
                created_at TEXT NOT NULL,
                finished_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_material_versions_material
            ON material_parse_versions(material_id, created_at DESC);

            CREATE TABLE IF NOT EXISTS material_segments (
                id TEXT PRIMARY KEY,
                parse_version_id TEXT NOT NULL REFERENCES material_parse_versions(id),
                sequence INTEGER NOT NULL,
                text TEXT NOT NULL,
                status TEXT NOT NULL,
                locator TEXT NOT NULL DEFAULT '{}',
                extraction_method TEXT,
                error TEXT,
                UNIQUE(parse_version_id, sequence)
            );
            CREATE INDEX IF NOT EXISTS idx_material_segments_version
            ON material_segments(parse_version_id, sequence);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (2, MIGRATION_VERSIONS[2]),
        )
    if 3 not in applied:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS evidence_items (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                task_id TEXT NOT NULL REFERENCES tasks(id),
                attempt_id TEXT NOT NULL REFERENCES task_attempts(id),
                group_name TEXT NOT NULL,
                source TEXT NOT NULL,
                title TEXT NOT NULL,
                source_label TEXT NOT NULL,
                excerpt TEXT NOT NULL,
                content TEXT NOT NULL,
                hit_reason TEXT NOT NULL,
                match_type TEXT NOT NULL,
                partial_match INTEGER NOT NULL DEFAULT 0,
                rank INTEGER NOT NULL,
                score REAL,
                locator TEXT NOT NULL DEFAULT '{}',
                source_ref TEXT NOT NULL DEFAULT '{}',
                metadata TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_evidence_attempt
            ON evidence_items(attempt_id, group_name, source, rank);
            CREATE INDEX IF NOT EXISTS idx_evidence_case
            ON evidence_items(case_id, created_at DESC);

            CREATE TABLE IF NOT EXISTS evidence_documents (
                id TEXT PRIMARY KEY,
                source TEXT NOT NULL,
                source_key TEXT NOT NULL,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                metadata TEXT NOT NULL DEFAULT '{}',
                fetched_at TEXT NOT NULL,
                UNIQUE(source, source_key)
            );
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (3, MIGRATION_VERSIONS[3]),
        )
    if 4 not in applied:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS research_summaries (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                title TEXT NOT NULL,
                question TEXT NOT NULL DEFAULT '',
                current_version_id TEXT,
                current_sources TEXT NOT NULL DEFAULT '[]',
                next_source_number INTEGER NOT NULL DEFAULT 1,
                latest_task_id TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_summaries_case_updated
            ON research_summaries(case_id, updated_at DESC);

            CREATE TABLE IF NOT EXISTS research_summary_versions (
                id TEXT PRIMARY KEY,
                summary_id TEXT NOT NULL REFERENCES research_summaries(id),
                version_number INTEGER NOT NULL,
                status TEXT NOT NULL,
                body TEXT NOT NULL DEFAULT '',
                citations TEXT NOT NULL DEFAULT '{}',
                base_version_id TEXT,
                task_id TEXT REFERENCES tasks(id),
                attempt_id TEXT REFERENCES task_attempts(id),
                generator_provider TEXT,
                requested_provider TEXT,
                actual_model TEXT,
                coverage TEXT NOT NULL DEFAULT '{}',
                saved_at TEXT NOT NULL,
                confirmed_at TEXT,
                UNIQUE(summary_id, version_number),
                UNIQUE(attempt_id)
            );
            CREATE INDEX IF NOT EXISTS idx_summary_versions_summary
            ON research_summary_versions(summary_id, version_number DESC);
            CREATE INDEX IF NOT EXISTS idx_summary_versions_case
            ON research_summary_versions(summary_id, saved_at DESC);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (4, MIGRATION_VERSIONS[4]),
        )

    if 5 not in applied:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS delivery_versions (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                summary_id TEXT NOT NULL REFERENCES research_summaries(id),
                version_id TEXT NOT NULL REFERENCES research_summary_versions(id),
                summary_title TEXT NOT NULL,
                version_number INTEGER NOT NULL,
                format TEXT NOT NULL,
                status TEXT NOT NULL,
                storage_key TEXT NOT NULL UNIQUE,
                sha256 TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                facts TEXT NOT NULL DEFAULT '{}',
                issues TEXT NOT NULL DEFAULT '[]',
                generator_provider TEXT,
                actual_model TEXT,
                task_id TEXT,
                exported_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_deliveries_case
            ON delivery_versions(case_id, exported_at DESC);
            CREATE INDEX IF NOT EXISTS idx_deliveries_summary
            ON delivery_versions(summary_id, exported_at DESC);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (5, MIGRATION_VERSIONS[5]),
        )

    if 6 not in applied:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS contract_reviews (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                material_id TEXT NOT NULL,
                title TEXT NOT NULL,
                contract_type TEXT NOT NULL DEFAULT '',
                focus_points TEXT NOT NULL DEFAULT '',
                current_version_id TEXT REFERENCES contract_review_versions(id),
                current_version_number INTEGER,
                current_sources TEXT NOT NULL DEFAULT '[]',
                latest_task_id TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_reviews_case
            ON contract_reviews(case_id, updated_at DESC);
            CREATE TABLE IF NOT EXISTS contract_review_versions (
                id TEXT PRIMARY KEY,
                review_id TEXT NOT NULL REFERENCES contract_reviews(id),
                version_number INTEGER NOT NULL,
                status TEXT NOT NULL,
                body TEXT NOT NULL DEFAULT '',
                risks TEXT NOT NULL DEFAULT '[]',
                citations TEXT NOT NULL DEFAULT '{}',
                base_version_id TEXT REFERENCES contract_review_versions(id),
                task_id TEXT,
                attempt_id TEXT,
                generator_provider TEXT,
                requested_provider TEXT,
                actual_model TEXT,
                coverage TEXT NOT NULL DEFAULT '{}',
                saved_at TEXT NOT NULL,
                confirmed_at TEXT
            );
            CREATE UNIQUE INDEX IF NOT EXISTS idx_review_versions_unique
            ON contract_review_versions(review_id, version_number);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (6, MIGRATION_VERSIONS[6]),
        )

    if 7 not in applied:
        # 让 delivery_versions 同时支持 research_summary 和 contract_review 两种来源
        # SQLite 不支持 ALTER COLUMN，用表重建方式使 summary_id 变为 nullable
        # 注意：version_id 不再设外键约束，因为多态引用（summary/review/litigation）
        connection.executescript(
            """
            PRAGMA foreign_keys=off;
            BEGIN;
            CREATE TABLE delivery_versions_new (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                summary_id TEXT REFERENCES research_summaries(id),
                version_id TEXT NOT NULL,
                summary_title TEXT NOT NULL,
                version_number INTEGER NOT NULL,
                format TEXT NOT NULL,
                status TEXT NOT NULL,
                storage_key TEXT NOT NULL UNIQUE,
                sha256 TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                facts TEXT NOT NULL DEFAULT '{}',
                issues TEXT NOT NULL DEFAULT '[]',
                generator_provider TEXT,
                actual_model TEXT,
                task_id TEXT,
                exported_at TEXT NOT NULL
            );
            INSERT INTO delivery_versions_new (
                id, case_id, summary_id, version_id, summary_title,
                version_number, format, status, storage_key, sha256,
                size_bytes, facts, issues, generator_provider, actual_model,
                task_id, exported_at
            )
            SELECT id, case_id, summary_id, version_id, summary_title,
                version_number, format, status, storage_key, sha256,
                size_bytes, facts, issues, generator_provider, actual_model,
                task_id, exported_at
            FROM delivery_versions;
            DROP TABLE delivery_versions;
            ALTER TABLE delivery_versions_new RENAME TO delivery_versions;
            CREATE INDEX IF NOT EXISTS idx_deliveries_case
            ON delivery_versions(case_id, exported_at DESC);
            CREATE INDEX IF NOT EXISTS idx_deliveries_summary
            ON delivery_versions(summary_id, exported_at DESC);
            COMMIT;
            PRAGMA foreign_keys=on;
            """
        )
        connection.execute("ALTER TABLE delivery_versions ADD COLUMN review_id TEXT REFERENCES contract_reviews(id)")
        connection.execute("ALTER TABLE delivery_versions ADD COLUMN kind TEXT NOT NULL DEFAULT 'summary'")
        connection.execute(
            "CREATE INDEX IF NOT EXISTS idx_deliveries_review ON delivery_versions(review_id, exported_at DESC)"
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (7, MIGRATION_VERSIONS[7]),
        )

    if 8 not in applied:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS litigation_documents (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                doc_type TEXT NOT NULL,
                title TEXT NOT NULL,
                parties TEXT NOT NULL DEFAULT '',
                claims TEXT NOT NULL DEFAULT '',
                facts TEXT NOT NULL DEFAULT '',
                focus_points TEXT NOT NULL DEFAULT '',
                current_version_id TEXT REFERENCES litigation_document_versions(id),
                current_version_number INTEGER,
                current_sources TEXT NOT NULL DEFAULT '[]',
                latest_task_id TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_litigation_docs_case
            ON litigation_documents(case_id, updated_at DESC);

            CREATE TABLE IF NOT EXISTS litigation_document_versions (
                id TEXT PRIMARY KEY,
                document_id TEXT NOT NULL REFERENCES litigation_documents(id),
                version_number INTEGER NOT NULL,
                status TEXT NOT NULL,
                body TEXT NOT NULL DEFAULT '',
                citations TEXT NOT NULL DEFAULT '{}',
                base_version_id TEXT REFERENCES litigation_document_versions(id),
                task_id TEXT,
                attempt_id TEXT,
                generator_provider TEXT,
                requested_provider TEXT,
                actual_model TEXT,
                coverage TEXT NOT NULL DEFAULT '{}',
                saved_at TEXT NOT NULL,
                confirmed_at TEXT
            );
            CREATE UNIQUE INDEX IF NOT EXISTS idx_litigation_versions_unique
            ON litigation_document_versions(document_id, version_number);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (8, MIGRATION_VERSIONS[8]),
        )

    if 9 not in applied:
        # R2 第一刀：客户/联系人/咨询/案件成员 + 案件扩展字段。
        # 单用户阶段仍建唯一 owner 成员行，为后续协作留模型。
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS clients (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                normalized_name TEXT NOT NULL UNIQUE,
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS contacts (
                id TEXT PRIMARY KEY,
                client_id TEXT REFERENCES clients(id),
                name TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT '',
                phone TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_contacts_client
            ON contacts(client_id, created_at DESC);

            CREATE TABLE IF NOT EXISTS consultations (
                id TEXT PRIMARY KEY,
                client_id TEXT REFERENCES clients(id),
                title TEXT NOT NULL,
                summary TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'open',
                case_id TEXT REFERENCES cases(id),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_consultations_status
            ON consultations(status, updated_at DESC);

            CREATE TABLE IF NOT EXISTS matter_members (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                member_name TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'owner',
                created_at TEXT NOT NULL,
                UNIQUE(case_id, member_name)
            );
            CREATE INDEX IF NOT EXISTS idx_matter_members_case
            ON matter_members(case_id, created_at);
            """
        )
        tables = {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        if "cases" in tables:
            existing_columns = _columns(connection, "cases")
            for column, ddl in (
                ("case_no", "TEXT NOT NULL DEFAULT ''"),
                ("case_type", "TEXT NOT NULL DEFAULT ''"),
                ("jurisdiction", "TEXT NOT NULL DEFAULT ''"),
                ("stage", "TEXT NOT NULL DEFAULT ''"),
                ("client_id", "TEXT REFERENCES clients(id)"),
                ("lead_user", "TEXT NOT NULL DEFAULT ''"),
                ("opposing_party", "TEXT NOT NULL DEFAULT ''"),
                ("confidentiality", "TEXT NOT NULL DEFAULT 'normal'"),
            ):
                if column not in existing_columns:
                    connection.execute(f"ALTER TABLE cases ADD COLUMN {column} {ddl}")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_cases_client ON cases(client_id)")
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (9, MIGRATION_VERSIONS[9]),
        )

    if 10 not in applied:
        # R4 辅助界面：逐条风险决策（接受/编辑/驳回），按审查版本留痕。
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS review_risk_decisions (
                id TEXT PRIMARY KEY,
                review_id TEXT NOT NULL REFERENCES contract_reviews(id),
                version_id TEXT NOT NULL REFERENCES contract_review_versions(id),
                risk_index INTEGER NOT NULL,
                decision TEXT NOT NULL,
                revision TEXT NOT NULL DEFAULT '',
                reason TEXT NOT NULL DEFAULT '',
                decided_at TEXT NOT NULL,
                UNIQUE(version_id, risk_index)
            );
            CREATE INDEX IF NOT EXISTS idx_review_risk_decisions
            ON review_risk_decisions(review_id, version_id);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (10, MIGRATION_VERSIONS[10]),
        )

    if 11 not in applied:
        # R4 文书侧：结构化案件事实表（版本化；缺失关键项不确认）。
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS case_fact_sheets (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                version_number INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'draft',
                facts TEXT NOT NULL DEFAULT '{}',
                missing_fields TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                confirmed_at TEXT,
                UNIQUE(case_id, version_number)
            );
            CREATE INDEX IF NOT EXISTS idx_case_fact_sheets
            ON case_fact_sheets(case_id, version_number DESC);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (11, MIGRATION_VERSIONS[11]),
        )

    if 12 not in applied:
        # R4 文书侧：可编辑模板库（模板 + 不可变版本，审核留痕）。
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS document_templates (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                normalized_name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT '其他',
                current_version_id TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(category, normalized_name)
            );
            CREATE TABLE IF NOT EXISTS document_template_versions (
                id TEXT PRIMARY KEY,
                template_id TEXT NOT NULL REFERENCES document_templates(id),
                version_number INTEGER NOT NULL,
                body TEXT NOT NULL,
                variables TEXT NOT NULL DEFAULT '[]',
                applicable_conditions TEXT NOT NULL DEFAULT '',
                maintainer TEXT NOT NULL DEFAULT '',
                reviewed_at TEXT,
                status TEXT NOT NULL DEFAULT 'draft',
                created_at TEXT NOT NULL,
                UNIQUE(template_id, version_number)
            );
            CREATE INDEX IF NOT EXISTS idx_template_versions
            ON document_template_versions(template_id, version_number DESC);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (12, MIGRATION_VERSIONS[12]),
        )

    if 13 not in applied:
        # 阶段 1.2：delivery_versions 添加 document_id 字段支持诉讼文书导出
        # 同时添加 kind='litigation' 的支持
        connection.execute(
            "ALTER TABLE delivery_versions ADD COLUMN document_id TEXT REFERENCES litigation_documents(id)"
        )
        connection.execute(
            "CREATE INDEX IF NOT EXISTS idx_deliveries_document ON delivery_versions(document_id, exported_at DESC)"
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (13, MIGRATION_VERSIONS[13]),
        )

    if 14 not in applied:
        # 阶段 1.3：修复历史库。迁移 7 的 version_id 去外键修复是在该迁移已应用之后做的，
        # 对存量库不生效——delivery_versions.version_id 仍带
        # REFERENCES research_summary_versions(id)，多态引用（诉讼/合同审查）会触发
        # foreign_key_check 违规。这里检测并重建表去除该外键；
        # 新库经修正版迁移 7 建表已无此外键，只记录版本号。
        fk_rows = connection.execute("PRAGMA foreign_key_list(delivery_versions)").fetchall()
        needs_rebuild = any(row[2] == "research_summary_versions" and row[3] == "version_id" for row in fk_rows)
        if needs_rebuild:
            connection.executescript(
                """
                PRAGMA foreign_keys=off;
                BEGIN;
                CREATE TABLE delivery_versions_new (
                    id TEXT PRIMARY KEY,
                    case_id TEXT NOT NULL REFERENCES cases(id),
                    summary_id TEXT REFERENCES research_summaries(id),
                    version_id TEXT NOT NULL,
                    summary_title TEXT NOT NULL,
                    version_number INTEGER NOT NULL,
                    format TEXT NOT NULL,
                    status TEXT NOT NULL,
                    storage_key TEXT NOT NULL UNIQUE,
                    sha256 TEXT NOT NULL,
                    size_bytes INTEGER NOT NULL,
                    facts TEXT NOT NULL DEFAULT '{}',
                    issues TEXT NOT NULL DEFAULT '[]',
                    generator_provider TEXT,
                    actual_model TEXT,
                    task_id TEXT,
                    exported_at TEXT NOT NULL,
                    review_id TEXT REFERENCES contract_reviews(id),
                    kind TEXT NOT NULL DEFAULT 'summary',
                    document_id TEXT REFERENCES litigation_documents(id)
                );
                INSERT INTO delivery_versions_new (
                    id, case_id, summary_id, version_id, summary_title,
                    version_number, format, status, storage_key, sha256,
                    size_bytes, facts, issues, generator_provider, actual_model,
                    task_id, exported_at, review_id, kind, document_id
                )
                SELECT id, case_id, summary_id, version_id, summary_title,
                    version_number, format, status, storage_key, sha256,
                    size_bytes, facts, issues, generator_provider, actual_model,
                    task_id, exported_at, review_id, kind, document_id
                FROM delivery_versions;
                DROP TABLE delivery_versions;
                ALTER TABLE delivery_versions_new RENAME TO delivery_versions;
                CREATE INDEX IF NOT EXISTS idx_deliveries_case
                ON delivery_versions(case_id, exported_at DESC);
                CREATE INDEX IF NOT EXISTS idx_deliveries_summary
                ON delivery_versions(summary_id, exported_at DESC);
                CREATE INDEX IF NOT EXISTS idx_deliveries_review
                ON delivery_versions(review_id, exported_at DESC);
                CREATE INDEX IF NOT EXISTS idx_deliveries_document
                ON delivery_versions(document_id, exported_at DESC);
                COMMIT;
                PRAGMA foreign_keys=on;
                """
            )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (14, MIGRATION_VERSIONS[14]),
        )

    if 15 not in applied:
        # 阶段 F1/F2：新增 material_clauses 和 review_issues 表
        # v13: material_clauses - 条款树
        # v14: review_issues - 风险记录外置
        connection.executescript(
            """
            -- material_clauses: 条款树结构
            CREATE TABLE IF NOT EXISTS material_clauses (
                id TEXT PRIMARY KEY,
                parse_version_id TEXT NOT NULL REFERENCES material_parse_versions(id),
                sequence INTEGER NOT NULL,
                clause_id TEXT NOT NULL,            -- 稳定锚点，如 'clause-4'
                number TEXT,                        -- '第四条'
                title TEXT,
                level INTEGER NOT NULL DEFAULT 1,
                content TEXT NOT NULL,
                has_table INTEGER NOT NULL DEFAULT 0,
                locator TEXT NOT NULL DEFAULT '{}', -- {page, table_id, row}
                UNIQUE(parse_version_id, clause_id)
            );
            CREATE INDEX IF NOT EXISTS idx_material_clauses_version
            ON material_clauses(parse_version_id, sequence);

            -- review_issues: 风险记录外置（JSON 兼容保留）
            CREATE TABLE IF NOT EXISTS review_issues (
                id TEXT PRIMARY KEY,
                review_id TEXT NOT NULL REFERENCES contract_reviews(id),
                version_id TEXT NOT NULL REFERENCES contract_review_versions(id),
                risk_index INTEGER NOT NULL,        -- 与版本内 risks JSON 对齐
                clause_id TEXT,
                risk_level TEXT NOT NULL,           -- HIGH/MEDIUM/LOW/COMPLIANT
                issue_category TEXT,
                issue_title TEXT,
                rationale TEXT,
                legal_basis TEXT,
                original_text TEXT NOT NULL,
                suggested_text TEXT,
                resolution_status TEXT NOT NULL DEFAULT 'OPEN', -- OPEN/ACCEPTED/REJECTED/MODIFIED
                created_at TEXT NOT NULL,
                UNIQUE(version_id, risk_index)
            );
            CREATE INDEX IF NOT EXISTS idx_review_issues_version
            ON review_issues(review_id, version_id);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (15, MIGRATION_VERSIONS[15]),
        )

    if 16 not in applied:
        # 阶段 F2: 新增 deadlines, audit_logs, playbook_rules 表
        connection.executescript(
            """
            -- deadlines: 期限中心
            CREATE TABLE IF NOT EXISTS deadlines (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                source_material_id TEXT REFERENCES materials(id),
                title TEXT NOT NULL,
                deadline_type TEXT NOT NULL DEFAULT 'CONTRACTUAL', -- STATUTORY/CONTRACTUAL
                due_date TEXT NOT NULL,             -- ISO 8601
                reminder_rules TEXT NOT NULL DEFAULT '["30d","7d","1d"]',
                is_completed INTEGER NOT NULL DEFAULT 0,
                assignee TEXT,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_deadlines_case
            ON deadlines(case_id, due_date DESC);
            CREATE INDEX IF NOT EXISTS idx_deadlines_completed
            ON deadlines(is_completed);

            -- audit_logs: 审计日志（仅 INSERT）
            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                case_id TEXT,
                actor TEXT NOT NULL,
                action_type TEXT NOT NULL,          -- ISSUE_ACCEPTED/DOC_EXPORTED/STATUS_APPROVED...
                target_entity TEXT NOT NULL,
                target_id TEXT NOT NULL,
                diff_snapshot TEXT,                 -- JSON
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_audit_logs_case
            ON audit_logs(case_id, created_at DESC);

            -- Playbook 规则库
            CREATE TABLE IF NOT EXISTS playbook_rules (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL,             -- PAYMENT_TERMS / LIABILITY...（同蓝图枚举）
                our_role TEXT,                      -- BUYER/SELLER/... 空=通用
                clause_topic TEXT NOT NULL,
                rule_text TEXT NOT NULL,
                severity TEXT NOT NULL DEFAULT 'MEDIUM',
                active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_playbook_rules_active
            ON playbook_rules(active);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (16, MIGRATION_VERSIONS[16]),
        )

    if 17 not in applied:
        # 阶段 F3: 为 review_issues 添加 created_at 列
        # SQLite 不支持直接添加带 NOT NULL 的列（如果没有默认值）
        # 这里先检测列是否存在，再添加
        columns = {row[1] for row in connection.execute("PRAGMA table_info(review_issues)").fetchall()}
        if "created_at" not in columns:
            connection.execute("ALTER TABLE review_issues ADD COLUMN created_at TEXT")
            # 更新现有行的 created_at
            connection.execute(
                """
                UPDATE review_issues
                SET created_at = (
                    SELECT cv.confirmed_at
                    FROM contract_review_versions cv
                    WHERE cv.id = review_issues.version_id
                )
                WHERE created_at IS NULL
                """
            )
            # 将 NULL 值设为当前时间
            connection.execute(
                """
                UPDATE review_issues
                SET created_at = ?
                WHERE created_at IS NULL
                """,
                (utc_now(),),
            )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (17, MIGRATION_VERSIONS[17]),
        )
    if 18 not in applied:
        columns = _columns(connection, "deadlines")
        if "task_id" not in columns:
            connection.execute("ALTER TABLE deadlines ADD COLUMN task_id TEXT")
        connection.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_deadlines_task
            ON deadlines(task_id)
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (18, MIGRATION_VERSIONS[18]),
        )
    if 19 not in applied:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS extraction_tables (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                name TEXT NOT NULL,
                columns TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_extraction_tables_case
            ON extraction_tables(case_id, created_at);

            CREATE TABLE IF NOT EXISTS extraction_cells (
                id TEXT PRIMARY KEY,
                table_id TEXT NOT NULL REFERENCES extraction_tables(id),
                row_key TEXT NOT NULL,
                row_label TEXT NOT NULL,
                column_key TEXT NOT NULL,
                value TEXT,
                source_id TEXT,
                locator TEXT,
                updated_at TEXT NOT NULL,
                UNIQUE(table_id, row_key, column_key)
            );
            CREATE INDEX IF NOT EXISTS idx_extraction_cells_table
            ON extraction_cells(table_id, row_key);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (19, MIGRATION_VERSIONS[19]),
        )
    if 20 not in applied:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS workflow_templates (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT,
                steps TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS workflow_runs (
                id TEXT PRIMARY KEY,
                case_id TEXT NOT NULL REFERENCES cases(id),
                template_id TEXT,
                name TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_workflow_runs_case
            ON workflow_runs(case_id, created_at);

            CREATE TABLE IF NOT EXISTS workflow_run_steps (
                id TEXT PRIMARY KEY,
                run_id TEXT NOT NULL REFERENCES workflow_runs(id),
                step_key TEXT NOT NULL,
                title TEXT NOT NULL,
                task_type TEXT,
                status TEXT NOT NULL DEFAULT 'pending',
                task_id TEXT,
                completed_at TEXT,
                UNIQUE(run_id, step_key)
            );
            CREATE INDEX IF NOT EXISTS idx_workflow_steps_run
            ON workflow_run_steps(run_id);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (20, MIGRATION_VERSIONS[20]),
        )
    if 21 not in applied:
        # 部分测试库没有 cases 表（由 CaseRepository 建），此时跳过并留待下次应用
        tables = {
            row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
        }
        if "cases" in tables:
            columns = _columns(connection, "cases")
            if "case_category" not in columns:
                connection.execute("ALTER TABLE cases ADD COLUMN case_category TEXT NOT NULL DEFAULT ''")
            if "case_subcategory" not in columns:
                connection.execute("ALTER TABLE cases ADD COLUMN case_subcategory TEXT")
            connection.execute(
                "CREATE INDEX IF NOT EXISTS idx_cases_category ON cases(case_category, case_subcategory)"
            )
            connection.execute(
                "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
                (21, MIGRATION_VERSIONS[21]),
            )
    if 22 not in applied:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (22, MIGRATION_VERSIONS[22]),
        )
    if 23 not in applied:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS inbox_items (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL DEFAULT '',
                case_id TEXT,
                ref_type TEXT NOT NULL,
                ref_id TEXT NOT NULL,
                priority TEXT NOT NULL DEFAULT 'normal',
                status TEXT NOT NULL DEFAULT 'todo',
                read_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(ref_type, ref_id)
            );
            CREATE INDEX IF NOT EXISTS idx_inbox_status ON inbox_items(status, read_at);
            """
        )
        connection.execute(
            "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
            (23, MIGRATION_VERSIONS[23]),
        )
    if 24 not in applied:
        # 部分测试库可能尚未建 clients 表，跳过并留待下次应用
        tables = {
            row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
        }
        if "clients" in tables:
            columns = _columns(connection, "clients")
            if "category" not in columns:
                connection.execute("ALTER TABLE clients ADD COLUMN category TEXT NOT NULL DEFAULT 'WORK_CLIENT'")
            connection.execute("CREATE INDEX IF NOT EXISTS idx_clients_category ON clients(category, updated_at DESC)")
            connection.execute(
                "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
                (24, MIGRATION_VERSIONS[24]),
            )
    if 25 not in applied:
        tables = {
            row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
        }
        if "clients" in tables:
            columns = _columns(connection, "clients")
            additions = {
                "entity_type": "TEXT NOT NULL DEFAULT 'ORGANIZATION'",
                "id_number": "TEXT NOT NULL DEFAULT ''",
                "employer": "TEXT NOT NULL DEFAULT ''",
                "legal_code": "TEXT NOT NULL DEFAULT ''",
                "registered_address": "TEXT NOT NULL DEFAULT ''",
                "contact_person": "TEXT NOT NULL DEFAULT ''",
                "address": "TEXT NOT NULL DEFAULT ''",
                "phone": "TEXT NOT NULL DEFAULT ''",
                "email": "TEXT NOT NULL DEFAULT ''",
            }
            for column, definition in additions.items():
                if column not in columns:
                    connection.execute(f"ALTER TABLE clients ADD COLUMN {column} {definition}")
            connection.execute(
                "INSERT INTO schema_migrations(version, name) VALUES (?, ?)",
                (25, MIGRATION_VERSIONS[25]),
            )
