# SLP 系统架构审计

> 基线：本地 `main@20572b2` + 49 项未提交改动；`origin/main@c59322b`（v0.2.3）。标注【两版】的结论对二者都成立。
> 本文只做分析与复现，不含修复代码。

---

## 1. 当前状态

### 1.1 进程与端口拓扑

| 进程 | 端口 | 启动方式 | 鉴权 | 当前状态 |
|---|---|---|---|---|
| law-search MCP | 8765（0.0.0.0） | launchd `com.law-agent.cloud` | Bearer（固定值） | 在，检索❌ |
| judgment-search MCP | 8766（0.0.0.0） | launchd `com.judgment-search.cloud` | Bearer（环境变量，带弱值拒绝） | 在，✅ |
| session-storage MCP | 8767（0.0.0.0） | launchd `com.session-storage.cloud` | Bearer | 在，✅ |
| lmstudio_proxy | 1235（回环） | launchd | 无 | 在，无模型 |
| LM Studio | 1234（回环） | GUI | 无 | 在，无模型 |
| slp-workbench | 8780（回环，可配） | Tauri 子进程 / PyInstaller | **无** | 未运行 |
| slp-sidecar | 8790（回环） | Tauri 子进程 / PyInstaller | Bearer（内部 token） | 未运行 |

### 1.2 架构分层

```
表现层   React 单页（App.tsx 461 行，13 个面板组件）
应用层   FastAPI app.py（49 路由，1,224 行）+ 8 个领域模块（cases/tasks/materials/searches/summaries/contract_reviews/litigation_documents/delivery）
能力层   Capability Adapter（10 路由）：capabilities / parse / search×4 / judgment_source / summaries / reviews / litigation
基础设施 SQLite（workbench）、Chroma、SQLite-FTS5×37、LM Studio、NAS、iCloud 交付目录
```

### 1.3 技术事实

- **无消息队列**：任务是同进程 `asyncio.Task`，服务退出即中断，靠 `recover_interrupted()` 把 running 标成 `recovery_pending`（`app.py:181-186`、`task_service.py:141-146`）。
- **无缓存层**：除 `evidence_documents`（裁判文书原文缓存）外，所有查询直连 SQLite/Chroma。
- **无统一日志**：仅 `task_service` 使用 `logger.exception`，其余层无日志、无 trace id。
- **无鉴权/租户**：工作台 API 对任何能访问 127.0.0.1 的进程开放。

---

## 2. 核心业务流程

### 2.1 案件与材料
```
创建案件(名称唯一, casefold) → 上传(≤20MB, ≤100 份/案, sha256 去重)
  → 保存原件(files/cases/…) → 创建 parse 任务 → sidecar 流式解析
  → material_parse_versions(success/partial/failed) + material_segments(locator)
```
- 幂等：`Idempotency-Key` + `(case_id, task_type, client_request_id)` 唯一索引；同键不同内容 → 409（`tasks.py`、`test_tasks.py`）。
- 失败语义：空文本/空 DOCX/加密 PDF → `failed`，不产生"成功但空"的版本（`test_materials.py`）。

### 2.2 检索
```
search 任务 → planner 生成 plan(sources: law/cases/reference? + 每源 query)
  → asyncio.gather 并行调用 sidecar 4 个 search 端点
  → evidence_items 按 attempt 持久化 → 部分成功 → status=partial
```
- 全部源失败 → `AllSourcesFailed`；零命中 → `completed`（`searches.py:518-527`）。

### 2.3 摘要
```
选来源(冻结 current_sources, 分配 handle L1..Ln) → generate 任务
  → sidecar /v1/summaries(builtin-extractive 或 openai-compatible)
  → version(draft, body, citations, coverage) → 人工编辑/确认
  → confirm: 引用校验(unknown_citation / no_body / 未核实事实) → confirmed
  → export: 复核 + 事实抽取 + 可追溯性 → official 或 draft(keep_issues)
```
- 版本不可变：每次生成/手工保存新增 version；确认后只读（`delivery`/`summaries` 测试覆盖）。

### 2.4 合同审查 / 诉讼文书
与摘要同构：`create → generate(sidecar: 检索 + LLM 长文) → draft → confirm → export`。
- 合同审查要求材料已解析且属于本案（`contract_reviews.py:341-356`）。
- 诉讼文书导出复用"合同审查渲染器"（缺陷 §3.3）。

---

## 3. 架构缺陷与缺陷复现

### 3.1 【P0】案件概览接口恒定 500【两版】

`GET /api/cases/{id}/dashboard`（`app.py:1058-1090`）聚合统计时：
- `_count("searches")` → `sqlite3.OperationalError: no such table: searches`（检索结果存在 `tasks`/`evidence_items`，从未建 `searches` 表）；
- `_count("research_summaries", "status='confirmed'")` → 列不存在（status 在 `research_summary_versions`）；
- `_count("contract_reviews", "current_status='confirmed'")` → 列不存在（确认状态在版本表）。

实测（临时库 + TestClient）：
```
dashboard status: 500 | body: Internal Server Error
Traceback ... app.py:1073 in case_dashboard -> sqlite3.OperationalError: no such table: searches
```
影响：`CaseDashboard.tsx` 是首页组件，每次进入案件都渲染错误卡片；该接口无任何测试覆盖。

### 3.2 【P0】诉讼文书导出恒定 500【两版】

- `app.py:838` 传入 `kind="litigation_document"`；
- `delivery.py:449` 的 `DeliveryVersion.kind` 只允许 `"summary" | "contract_review"` → pydantic `ValidationError`；
- 端到端实测（stub gateway 生成→确认→导出）：`export status: 500`。

附带问题：
1. `export_litigation_doc` 先 `delivery_storage.save()` 再 `delivery_repository.create()`（`app.py:831-838`），失败会留下孤儿文件；
2. 即使把枚举补上，渲染仍调用 `render_review_markdown`（`app.py:812`），输出 `合同类型：民事起诉状` 与空的"风险清单"章节（`delivery.py:272-274`）；
3. `delivery_versions` 没有 `document_id` 列，诉讼交付件无法与源文书建立可查询关联；
4. `download_filename` 对 `litigation_document` 回落为 `summary` 标签（`delivery.py:150-151`）。

### 3.3 【P0】法规检索链路不可用，且异常被静默吞掉【两版，环境级】

- `core/retrieval_service.py:428` `FlagReranker(...)` 因缓存缺少 `tokenizer.model` 抛出 `ValueError`；
- `apps/capability_adapter/retrieval.py` 捕获 `Exception` → `{"status":"failed","error":{"code":"retrieval_failed"}}`（实测 4.6s 返回）；
- law-search 的 `search_law` 同样失败，只返回"请查看日志"；
- `/health` 恒为 `ok`，前端 Readiness 不会变红。

架构含义：**健康检查只探活不探能力**，且检索没有降级路径（关闭 reranker 用向量分/BM25 兜底）。

### 3.4 【P0】分发版（v0.2.3）sidecar 无检索能力【两版】

- `retrieval.py` 在请求时 `from core.retrieval_service import get_retriever`，而该模块顶层 `import chromadb / FlagEmbedding / sentence_transformers`；
- `apps/capability_adapter/requirements.txt` 不含三者；CI PyInstaller 只 `--collect-all apps.capability_adapter` 并显式 `hidden-import` pypdfium2/docx；
- 打包产物中 `Path(__file__).parents[2]/MCP/law-search` 与 `MCP/judgment-search/data` 均不存在（onefile 解包目录）→ 检索与类案**必然 ImportError/FileNotFound**，被 `except Exception` 变成"来源不可用"。

影响：DMG 装机版可以建案、上传、解析，但检索/摘要/审查/文书都拿不到法律依据，产品核心价值沉默失效。开发机因共用 `venv/` 与仓库目录而看不出来。

### 3.5 【P1】async 端点内同步阻塞调用，阻塞整个 sidecar

`@app.post("/v1/reviews")`、`/v1/litigation-docs`、`/v1/summaries(openai-compatible)` 均为 `async def`，内部调用同步函数，其中 `httpx.post(..., timeout=180)`（`review_generator.py:329`）。

后果：一次真实生成（30-180s）期间 sidecar 无法响应解析流、健康检查、其他案件请求；工作台的任务虽在 `await` HTTP，但 sidecar 是串行瓶颈。同时 `TaskService._schedule` 无并发上限（`task_service.py:151`），用户连点 5 个任务 → LM Studio 单 GPU 队列雪崩。

### 3.6 【P1】健康检查探测错误端点

`health.py:73` 检查 `127.0.0.1:1234/api/v0/models`，而真实生成走 `1235`（`summarizer.py:50`）。且 0 模型时仍判 `healthy`（"服务正常"，`health.py:117-120`）。

实测：1234/1235 都返回 `{"data": []}`，Readiness 仍会显示"本地模型健康"。

### 3.7 【P1】逻辑三重复制，已产生格式漂移风险

| 逻辑 | 位置 1 | 位置 2 | 位置 3 |
|---|---|---|---|
| 合同审查 prompt | `MCP/law-search/core/contract_review.py:246` | `apps/capability_adapter/review_generator.py:39` | — |
| 风险解析 `parse_risks_from_body` | `core/contract_review.py`（同类实现） | `capability_adapter/review_generator.py:99` | `workbench/backend/contract_reviews.py:132` |
| 证据打包 `build_evidence_pack` | `core/evidence_fusion.py:490` | `review_generator.py:181` | `litigation_generator.py:191` |
| `check_citations` | `core/litigation_builder.py:253` | `contract_reviews.py:91` | `litigation_documents.py`（同文件内调用） |

提示词正文当前一致（已逐字比对），但三处维护意味着任何一次调优都可能漏改。

### 3.8 【P1】单点故障清单

| SPOF | 影响面 | 现有缓解 | 缺口 |
|---|---|---|---|
| Mac Studio 主机 | 全部 | 无 | 无 HA；MacBook 只是瘦客户端 |
| Chroma + BGE 模型缓存 | 法规检索/审查/文书 | 快照 | 缓存损坏即全站检索挂（正在发生） |
| LM Studio 单实例 | 全部生成 | 云端 fallback（仅 law-search 内部） | 工作台 sidecar 无 fallback |
| `workbench.db` | 案件全部数据 | WAL | 无备份、无校验 |
| judgment 426 GB 目录 | 类案检索 | 无 | 单盘、无备份，磁盘余量 174 GB |
| NAS 挂载 | 增量 ingest | 无 | 卸载后 ingest 行为未验证 |
| `~/SLP交付输出` + iCloud | 交付 | 文件名计数避重 | 全局命名空间、无案件隔离 |

### 3.9 【P2】API 契约不自洽

- `api.ts:  generateReview(): Promise<TaskDetail>`，后端 `response_model=Task`（无 `attempts`）→ 类型撒谎；
- 前端 `DeliveryVersion.kind` 含 `litigation_document`，后端枚举不含（正是 §3.2 的另一面）；
- `Submission`/`TaskItem` 等类型手写，非 OpenAPI 生成 → 49 个路由无契约测试；
- 错误体三种风格并存：字符串 detail、`{code,message}`、`{code,message,issues[]}`。

### 3.10 【P2】前端结构

- 13 个面板组件各自 `useEffect + fetch + setState`，无请求层缓存/重试/取消；
- 无 ErrorBoundary，单组件异常白屏；
- SSE 只在 progress 变化时推送（`app.py:1176-1188`），`progress_detail` 变化不触发 → UI 可能长时间停在旧文案；
- 无前端测试、无 ESLint/Prettier。

---

## 4. 安全架构（汇总，详见代码质量报告）

| 面 | 本地工作区 | origin/main | 风险 |
|---|---|---|---|
| 远程 MCP 令牌 | 固定 `abcd1234ef` 写入 plist/registry | 环境注入 + 弱值拒绝 | 本地 P0，上游已修 |
| `/files/` 下载 | 免鉴权 | HMAC 签名 | 本地 P0，上游已修 |
| Tauri CSP | `null` | allowlist | 本地 P1，上游已修 |
| 文件系统权限 | `fs:default` + `**` + `$HOME/**` | 同左 | **P1，两版**：webview 可读写全盘 |
| 工作台 API | 无鉴权 | 无鉴权 | P1：本机任意进程/DNS rebinding 可读写案件 |
| 路径穿越 | `parser.py` 校验 sha256+根目录；`material_storage` 用服务端 key | 同左 | 设计良好 |
| 密钥入库 | `.env` 忽略，`.secrets/` 忽略 | 同左 + gitleaks | 上游更好 |

---

## 5. 改进建议（按优先级）

| 优先级 | 建议 | 验收标准 |
|---|---|---|
| P0-1 | 修 dashboard：改为从 `tasks`/`research_summary_versions`/`contract_review_versions` 聚合，或建 `searches` 视图；补测试 | 新建案件返回 200，统计与实际一致 |
| P0-2 | 修诉讼导出：`kind` 增加 `litigation_document`，新增 `document_id` 列与专用渲染器；先入库后落盘 | 端到端导出 200，文件名/DOCX 标题正确，无孤儿文件 |
| P0-3 | 检索止血：修复 reranker 缓存（补 `tokenizer.model`/权重或关闭 rerank 兜底）；Readiness 增加"能力探针" | `search_law` 200；/health 能反映 rerank 故障 |
| P0-4 | 分发版：改为 sidecar 通过 HTTP 调 8765/8766（不进程内 import），或把依赖与 MCP 目录纳入打包；CI 加"干净环境安装+烟测" | DMG 首启完成一次带引用的检索 |
| P1-1 | sidecar 生成改为 `asyncio.to_thread`/`httpx.AsyncClient`；为任务加信号量（建议 1-2） | 生成期间 `/v1/capabilities` P95 < 200ms |
| P1-2 | 抽 `slp_shared` 包：prompt、风险解析、证据打包、引用校验单点维护 | 三处调用同一实现，删重复代码 |
| P1-3 | 健康检查改探 1235 并要求 `loaded_instances` 非空；增加 law-search 检索探针 | 模型未加载时 Readiness=degraded |
| P1-4 | 工作台 API 加随机令牌（同 Tauri 内部 token 模式）+ Host 校验 | Header 缺失返回 401 |
| P2-1 | 拆分 `app.py` 为 routers（cases/tasks/materials/search/summary/review/litigation/delivery） | 单文件 < 300 行，路由表不回归 |
| P2-2 | 用 OpenAPI 生成 TS 类型；前端集中请求层 | `tsc` 0 错误 + 类型漂移检查进 CI |

> 待人工确认后再进入实施阶段。
