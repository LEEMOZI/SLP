import sqlite3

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
