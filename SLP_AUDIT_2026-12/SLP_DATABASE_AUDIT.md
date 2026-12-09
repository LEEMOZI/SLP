# SLP 数据库审计

> 基线：本地 `main@20572b2`（+49 项未提交）；`origin/main@c59322b`。数据库层两版**完全一致**。
> 取证方式：只读打开 `~/.slp-workbench/dev/workbench.db`（`immutable=1`），读取 `sqlite_master`、`foreign_key_list`、行数；通读 `cases.py` 与 `migrations.py`。

---

## 1. 当前状态：四个异构存储

| # | 存储 | 引擎 | 规模 | 用途 | 访问方 |
|---|---|---|---|---|---|
| 1 | `workbench.db` | SQLite（WAL） | 299 KB / 16 表 | 案件、任务、材料、证据、摘要、审查、文书、交付 | workbench 后端 |
| 2 | `MCP/law-search/chroma` | ChromaDB（SQLite+HNSW） | 6.5 GB / 4 collection / 478,577 chunks | 法规、判例、合同模板、参考资料向量库 | law-search、sidecar |
| 3 | `judgment-search/data/judgments/*.db` | SQLite + FTS5（contentless）+ zstd | 426.5 GB / 37 库 / 68,627,941 文档 | 裁判文书全文 | judgment-search、sidecar |
| 4 | `session-storage/data/sessions.db` | SQLite + FTS5(trigram) | 118 会话 | 多设备会话记忆 | session-storage |

**架构判断**：这是"四库分离 + 应用层拼装"的设计，没有跨库事务、没有统一 ID 空间、没有统一备份策略。对单机单用户是合理取舍，但每个库都是独立故障域。

---

## 2. workbench.db 结构

### 2.1 表清单（16 表）

| 表 | 行数（实测） | 角色 | 关键约束 |
|---|---|---|---|
| `cases` | 1 | 案件 | `normalized_name UNIQUE`；`archived_at` 软归档 |
| `tasks` | 1 | 任务主表 | `active_attempt_id`；`(case_id, task_type, client_request_id)` 部分唯一 |
| `task_attempts` | 1 | 每次重试/执行 | `UNIQUE(task_id, attempt_number)` |
| `materials` | 1 | 材料 | `storage_key UNIQUE`；`(case_id, client_request_id)` 部分唯一 |
| `material_parse_versions` | 1 | 解析版本 | `attempt_id UNIQUE`（一次尝试只能产出一次解析） |
| `material_segments` | 51 | 段落 + locator | `UNIQUE(parse_version_id, sequence)` |
| `evidence_items` | 0 | 检索证据（按 attempt 冻结） | 无唯一约束（重试重复写入属设计） |
| `evidence_documents` | 0 | 裁判文书原文缓存 | `UNIQUE(source, source_key)` |
| `research_summaries` | 0 | 摘要头 | `current_version_id` 指针 |
| `research_summary_versions` | 0 | 摘要版本（不可变） | `UNIQUE(summary_id, version_number)`、`UNIQUE(attempt_id)` |
| `contract_reviews` | 0 | 审查头 | `current_version_id` 指针 |
| `contract_review_versions` | 0 | 审查版本 | `UNIQUE(review_id, version_number)` |
| `litigation_documents` | 0 | 文书头 | `current_version_id` 指针 |
| `litigation_document_versions` | 0 | 文书版本 | `UNIQUE(document_id, version_number)` |
| `delivery_versions` | 0 | 交付件（不可变） | `storage_key UNIQUE` |
| `schema_migrations` | 8 | 迁移台账 | `version PK` |

### 2.2 关系（实测 FK 声明）

```
cases 1─n tasks 1─n task_attempts
cases 1─n materials 1─n material_parse_versions 1─n material_segments
cases 1─n evidence_items ─n task_attempts
cases 1─n research_summaries 1─n research_summary_versions
cases 1─n contract_reviews 1─n contract_review_versions
cases 1─n litigation_documents 1─n litigation_document_versions
cases 1─n delivery_versions ─┬─ research_summaries / research_summary_versions
                             ├─ contract_reviews
                             └─ (litigation 无关联列)
```

设计亮点（值得保留）：
- **头表 + 版本表 + `current_version_id` 指针**：草稿、确认、历史回溯都靠新版本，不覆盖旧数据；
- **attempt 级冻结**：版本/证据绑定 `attempt_id`，重试不污染历史；
- **导出不可变**：每次导出新建 `delivery_versions` + 新文件。

### 2.3 索引

23 个显式索引，覆盖 `case_id+created_at/updated_at`、`attempt_id`、版本号唯一键、idempotency 部分索引。缺失项：

| 缺失索引 | 影响查询 | 影响面 |
|---|---|---|
| `delivery_versions(case_id, kind, exported_at)` | 交付列表按 kind 过滤 | 当前数据量可忽略 |
| `evidence_items(evidence_id)`（PK 已有） | — | — |
| `contract_reviews(material_id)` | 反查某材料被几次审查 | 低 |
| `tasks(case_id, status)` | dashboard 统计 | 低（数据量小） |

结论：索引设计对当前规模**足够**，不需要大改；但 dashboard 的聚合查询本身是错的（见 §3.1）。

---

## 3. 发现的问题

### 3.1 【P0】查询引用了不存在的表/列（dashboard 恒定 500）

`app.py:1073-1082`：
```sql
SELECT COUNT(*) FROM searches               -- 表不存在
SELECT COUNT(*) FROM research_summaries WHERE status='confirmed'        -- 列不存在
SELECT COUNT(*) FROM contract_reviews  WHERE current_status='confirmed' -- 列不存在
```
复现：`sqlite3.OperationalError: no such table: searches` → HTTP 500。
根因：统计口径写在了"头表"上，而真实状态在版本表；`searches` 从设计上就不是表（检索是 `tasks` + `evidence_items`）。

### 3.2 【P1】外键全部"声明但未启用"

- `cases.py:38-48` 的 `connect()` 只设 `timeout=5` 与 `row_factory`，**没有** `PRAGMA foreign_keys=ON`；
- 只有 `tasks.py:132-135` 的 `initialize()` 在迁移连接上设过一次；
- 因此全部 17 条 FK 在业务写入时**不生效**，孤儿行只能靠应用层 `require_case` 兜底。

实测 `PRAGMA foreign_key_check` 当前为空（数据量太小），但这是"还没发生"而不是"不会发生"。

### 3.3 【P1】迁移 7 的外键指向了错误的表

`migrations.py:299-315` 重建 `delivery_versions` 时保留了：
```sql
version_id TEXT NOT NULL REFERENCES research_summary_versions(id)
```
而迁移 7 的目的正是让它同时承载合同审查交付。于是：
- 合同审查交付写入的 `version_id` 指向 `contract_review_versions`，违反自身 FK；
- 诉讼文书交付同理（且根本没有 `document_id` 列）；
- 现在因为 FK 未启用而"侥幸可用"；一旦按 §3.2 打开 FK，**现有审查/文书导出会立即失败**。

这两个问题必须**成对修复**：先加 `document_id`、把 `version_id` 改成无 FK 的弱引用（或用 `CHECK` + 应用层校验），再开启 FK。

### 3.4 【P1】迁移机制缺少原子性与并发保护

`migrations.py:24-46`：逐版本 `if version not in applied: … execute(...)`，没有包在显式事务里；失败时可能留下"半套 DDL + 未记版本号"。
- 迁移 1 有列存在性检查（可重入），迁移 7 的 `ALTER TABLE ADD COLUMN` **没有**检查 → 失败重跑会报 `duplicate column name`；
- 没有任何进程级锁；两个进程同时首启（例如 Tauri 启动 + 手动 `uvicorn`）会并发执行迁移。

### 3.5 【P1】零备份、零校验

- `workbench.db`：无定时备份、无 `VACUUM INTO` 快照、无导出；
- judgment 426 GB：无备份；同盘无副本；磁盘剩余 174 GB（81% 已用）；
- Chroma：有循环快照（`chroma_snapshots/`），但恢复流程未文档化、未演练。

### 3.6 【P2】约束强度不足

| 表.列 | 现状 | 风险 |
|---|---|---|
| `*.status` | 自由 TEXT | 非法状态可入库（应用层 Literal 只约束读模型） |
| `contract_reviews.material_id` | TEXT，无 FK | 材料删除/跨案引用无保护 |
| `litigation_documents` | 无 `material_id`/源引用 | 文书与材料不可追溯 |
| `delivery_versions.kind` | TEXT + 默认 `summary` | 与 pydantic 枚举不一致（导出 500 的根因之一） |
| `evidence_documents` | 无 TTL/大小上限 | 原文缓存只增不减 |
| 所有时间列 | ISO8601 文本（毫秒） | 排序/比较正确，但无 CHECK 格式 |

### 3.7 【P2】事务与并发

- 每个仓储方法新开连接（`timeout=5`，未设 `busy_timeout`）；WAL 已在 `initialize()` 持久化；
- 单进程 asyncio 下不会并发写同表（DB 调用无 `await` 中断），但**多进程**（Tauri + CLI）会；
- 跨仓储业务（确认→导出）不是单事务：导出失败会留下已写入的文件（见架构报告 §3.2）。

### 3.8 跨库引用完整性

| 引用 | 形式 | 失效条件 |
|---|---|---|
| `evidence_items.source_ref` → Chroma chunk | `{file_hash}_{chunk_no}` | 文件内容或分块策略变化 → 旧 chunk 消失 |
| `evidence_items.source_ref` → judgment | `{year, rowid}` | 重建该年库后 rowid 可能变化 |
| `delivery_versions.storage_key` → 文件 | `deliveries/<id>.<ext>` | 文件被手工删除后 DB 不知情 |

缓解事实：证据条目在检索时已**冻结 excerpt/content**，引用不依赖外部仍存在；但"打开原文"会失败。未发现针对失效引用的巡检任务（**待验证**：是否有外部脚本）。

---

## 4. 其他三个存储

### 4.1 Chroma（law-search）
- 4 个 collection：`law_library`（268,969）、`case_library`（1,033）、`contract_library`（37,736）、`reference_library`（170,839）（计数来自 `PROJECT_STATUS.md` 2026-10-11 记录，本次未逐库调用 `count()` 复核）；
- chunk id = `file_hash + "_" + chunk_no`（`ingest.py:3033-3039`）→ 稳定但**与文件内容强绑定**；
- 有跨进程文件锁（`core/chroma_lock.py`）+ 快照；无 schema 版本号，embedding 模型换代后无法自动重建（需全量 ingest）。

### 4.2 judgment-search（37 库）
- 按年分库，`docs` 表 zstd 压缩全文 + contentless FTS5 倒排；
- **优点**：单库故障隔离、查询 0.1-0.7s（实测 0.243s）；**风险**：全库巡检/迁移脚本是外部脚本，不在本仓库测试范围（`build_judgment_db.py` 3.3k 行级别，未纳入 pytest）。

### 4.3 session-storage
可作 workbench 的对照样板：
- `PRAGMA journal_mode=WAL` + `busy_timeout=5000` + `foreign_keys=ON`（`db.py:66-72`）；
- OS 级文件锁（`filelock`）防双 Host 并发写（`db.py:47-63`）；
- **建议**：把这三条原样搬到 workbench 的 `connect()`。

---

## 5. 风险等级与改进优先级

| # | 问题 | 等级 | 建议 | 优先级 |
|---|---|---|---|---|
| 1 | dashboard 查询不存在的表/列 | P0 | 改为基于 `tasks` + 版本表聚合；加集成测试 | 立即 |
| 2 | FK 未启用 + 迁移 7 FK 指向错误 | P1 | 一次迁移：新增 `document_id`、`version_id` 去 FK、回填现有数据；随后 `connect()` 开启 `foreign_keys` | 2 周内 |
| 3 | 迁移非原子/无锁 | P1 | 每个版本包 `BEGIN IMMEDIATE…COMMIT`；启动加文件锁；迁移 7 的 ALTER 加列检查 | 2 周内 |
| 4 | 无备份 | P1 | 每日 `VACUUM INTO` 到 `backups/`（保留 7 份）+ 交付/原件校验和清单；judgment 库做年度快照或校验脚本 | 2 周内 |
| 5 | 交付表缺 `document_id`、kind 与代码枚举不一致 | P1 | 与导出 500 同批修；`kind` 加 CHECK 或引用 `task_type` | 立即（随 P0-2） |
| 6 | 状态列无 CHECK | P2 | 迁移加 `CHECK(status IN (...))`；pydantic 枚举下沉为常量表 | 1 个月 |
| 7 | `evidence_documents` 无上限 | P2 | 加 `fetched_at` 索引 + 定期清理（>90 天） | 1 个月 |
| 8 | 跨库引用无巡检 | P2 | 每日任务：抽查 `source_ref` 可解析率，低于阈值告警 | 1 个月 |
| 9 | Chroma 无 schema 版本 | P2 | collection 元数据写 `embedding_model`/`chunker_version`，不匹配时拒绝启动检索 | 1 个月 |
| 10 | 时间/JSON 字段无校验 | P3 | 迁移时加 CHECK（`json_valid`） | 长期 |

**结论**：数据模型本身（版本化、不可变、attempt 冻结）是这个项目最扎实的部分；问题集中在**约束未启用、迁移债务与运维缺口**，且当前数据量极小（1 案），是修 schema 的最佳窗口。
