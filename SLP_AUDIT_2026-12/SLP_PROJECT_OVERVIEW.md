# SLP 项目总览（只读审计）

> 审计日期：2026-12-01
> 审计性质：只读。未修改任何源码、配置、数据库或目录结构；新增文件仅为本套审计报告。
> 代码基线：本地 `main` = `20572b2`（2026-11-18），工作区另有 49 项未提交改动；`origin/main` = `c59322b`（领先本地 11 个提交，已发布 v0.2.3）。
> 运行环境：macOS（Darwin），Python 3.12.12（`venv/`）、Node v26.5.1、LM Studio 127.0.0.1:1234 + 代理 1235。

---

## 1. 审计范围与方法

| 维度 | 做法 | 证据 |
|---|---|---|
| 结构 | 目录遍历 + `git ls-files` | 271 个已跟踪文件；`apps/` 90 个、`MCP/` 172 个 |
| 代码 | 通读关键模块（约 1.1 万行） | 见各报告文件:行引用 |
| 规模 | `wc -l` | 已跟踪 Python 38,283 行；TS/TSX 4,650 行；CSS 662 行；未跟踪新模块另约 850 行 Python |
| 测试 | 实际运行 | `115 passed in 4.30s`（workbench 78 + adapter 37） |
| 类型 | `npx tsc --noEmit` | 退出码 0 |
| 运行时 | 端口探测 + 健康检查 + MCP 实调用 | 见 §5 可用性矩阵 |
| 数据 | 只读打开 SQLite（`immutable=1`） | 见 §6 与《SLP_DATABASE_AUDIT.md》 |
| 缺陷复现 | 临时目录 + TestClient 端到端 | `dashboard` → 500；诉讼文书导出 → 500（详见架构报告） |

**未做/不可确认**：Apple 签名公证链路、Windows/Linux 构建、真实律师使用反馈、DeepSeek 云端路由计费、iCloud 同步行为、`tools/` 内第三方技能的实际使用情况。

---

## 2. 产品全貌：两条并行的产品线

```
┌───────────────────────────── 产品线 A：MCP 法律能力平台（2026-09 起，已上线） ─────────────────────────────┐
│  law-search MCP  :8765   →  ChromaDB 四库 478,577 chunks + BGE embed/rerank + LLM 路由                      │
│  judgment-search :8766   →  37 个分年 SQLite + FTS5，68,627,941 份裁判文书，426.5 GB                        │
│  session-storage :8767   →  SQLite+FTS5 会话记忆，118 个会话                                                │
│  harness/plugins         →  DSH(Cordis) 插件 12 个 bundle、3 份 skill JSON（STATUS 记为 10）                 │
│  消费端：DSH Desktop / LM Studio / Cherry Studio / MacBook 瘦客户端（Tailscale）                            │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────┘

┌───────────────────────────── 产品线 B：SLP 法律工作台（2026-11 起，v0.2.3） ───────────────────────────────┐
│  Tauri 2 桌面壳（Rust） → React 18 前端 → FastAPI 后端（:8780/动态端口）                                    │
│                                  → Capability Adapter sidecar（:8790）                                      │
│                                      ├─ 文档解析（pypdfium2 / docx / OCR 子进程）                          │
│                                      ├─ 检索代理（进程内 import MCP/law-search core）                      │
│                                      ├─ 类案原文（直连 judgment-search SQLite FTS5）                       │
│                                      └─ LLM 生成（摘要 / 合同审查 / 诉讼文书）                             │
│  数据：~/.slp-workbench/dev/workbench.db（SQLite，16 表）+ files/ 原件 + deliveries 交付件                  │
└──────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

两条线通过 **代码复用**（而非网络协议）耦合：sidecar 直接 `sys.path.insert` 引入 `MCP/law-search/core/*`，并直接打开 `MCP/judgment-search/data/judgments/*.db`。

---

## 3. 技术栈与依赖

| 层 | 技术 | 关键版本/事实 | 证据 |
|---|---|---|---|
| 桌面壳 | Tauri 2 + Rust | `tauri-build 2`、插件 dialog/fs/updater/window-state/process | `apps/workbench/frontend/src-tauri/Cargo.toml` |
| 前端 | React 18 + TypeScript + Vite | `tsc --noEmit` 通过；无路由库、无状态库、无测试框架 | `frontend/package.json` |
| 后端 | FastAPI + uvicorn + SQLite | 单文件 `app.py` 1,224 行，49 个路由 | `apps/workbench/backend/app.py` |
| Sidecar | FastAPI + pypdfium2（origin/main）/ PyMuPDF（工作区） | 9 个 `/v1/*` 端点 | `apps/capability_adapter/app.py` |
| 检索 | ChromaDB + sentence-transformers + FlagEmbedding | BGE-small-zh-v1.5 + bge-reranker-base | `MCP/law-search/config/model_config.py` |
| 裁判文书 | SQLite FTS5（contentless）+ zstd blob | 37 库、6,862 万文档、426.5 GB | `MCP/judgment-search/server.py` |
| 模型服务 | LM Studio + 自研代理 | 1234 直连、1235 按需换模代理 | `scripts/lmstudio_proxy.py` |
| CI/CD | GitHub Actions | tag/手动触发 → PyInstaller → Tauri app → DMG + updater | `.github/workflows/build.yml` |

---

## 4. 模块依赖关系（实际调用图）

```
Tauri(lib.rs)
  ├─ spawn slp-workbench (PyInstaller onefile)  →  FastAPI app.py
  │      ├─ CaseRepository ── workbench.db
  │      ├─ TaskService（同进程 asyncio 任务）
  │      ├─ SearchHandler ──┐
  │      ├─ SummaryHandler ─┤ HTTP + Bearer token
  │      ├─ ReviewHandler ──┤        │
  │      └─ LitigationHandler┘        ▼
  │                            Capability Adapter app.py
  │                              ├─ parser.py  → pypdfium2 / docx / OCR(子进程)
  │                              ├─ retrieval.py → import MCP/law-search/core/retrieval_service
  │                              │                   └─ Chroma + BGE + Reranker（进程内，重依赖）
  │                              ├─ judgments.py → MCP/judgment-search/data/*.db（只读）
  │                              ├─ summarizer.py → LLM(1235)
  │                              ├─ review_generator.py → retrieval + LLM(1235)
  │                              └─ litigation_generator.py → retrieval + LLM(1235)
  └─ spawn slp-sidecar (同上)

独立进程（launchd）：law-search:8765、judgment-search:8766、session-storage:8767、lmstudio_proxy:1235
```

**关键结论**：工作台与 MCP 服务之间**没有进程边界**——sidecar 复用了 law-search 的检索代码，因此 law-search 的模型/配置故障会同时打穿两条产品线（见 §5 第 1 条）。

---

## 5. 当前运行状态（审计时实测）

| 服务/端口 | 进程 | 健康结果 | 实调用结论 |
|---|---|---|---|
| law-search 8765 | 在（pid 97305） | `/health` → `{"ok":true}` | ❌ `search_law` 返回"本地法律检索暂时无法完成" |
| judgment-search 8766 | 在（pid 1259） | `{"status":"ok","docs_total":68627941}` | ✅ 命中 2021 年库，0.243s |
| session-storage 8767 | 在（pid 1257） | `{"ok":true,"sessions":118}` | 未做写操作 |
| LM Studio 1234 | 在（pid 11381） | HTTP 200 | ⚠️ `data: []`，**当前无已加载模型** |
| LM Studio 代理 1235 | 在（pid 1256） | HTTP 200 | ⚠️ `data: []` |
| workbench 8780 | 未运行 | — | — |
| sidecar 8790 | 未运行 | — | — |

**law-search 故障根因（已定位，未修复）**：`FlagReranker` 加载 `~/.cache/huggingface/hub/models--BAAI--bge-reranker-base` 时 tokenizer 转换失败：

```
ValueError: Converting from Tiktoken failed, ... provide a model path with a SentencePiece tokenizer.model file
  at core/retrieval_service.py:428 → _ensure_reranker()
```

缓存快照内只有 `config.json / tokenizer_config.json / special_tokens_map.json / onnx/`，缺少 `tokenizer.model` 与权重文件；`logs/server.log` 与本地复现（`get_default_retriever().search_and_rerank()`）均报同一错误。因为 `retrieval.py` 吞掉异常并返回 `retrieval_failed`，所以健康检查与前端都显示"服务正常"。

> 影响：法规检索、摘要/合同审查/诉讼文书的"可用法律依据"全部为空；这是当前**最高优先级可用性缺陷**。

---

## 6. 数据资产与运行环境

| 资产 | 规模 | 位置 | 备份 |
|---|---|---|---|
| 裁判文书库 | 426.5 GB，37 库 | `MCP/judgment-search/data/judgments/` | ❌ 未见备份脚本/快照 |
| Chroma 向量库 | 6.5 GB，4 collection | `MCP/law-search/chroma/` | 有 `chroma_snapshots/` 循环快照（PROJECT_STATUS §4.1） |
| 工作台库 | 299 KB，1 案 / 1 材料 / 1 任务 | `~/.slp-workbench/dev/workbench.db` | ❌ 无备份、无导出 |
| 会话记忆 | 118 会话 | `MCP/session-storage/data/sessions.db` | ❌ 未见备份 |
| 磁盘 | 926 GB，已用 726 GB，**可用 174 GB（81%）** | `/System/Volumes/Data` | — |
| NAS 源库 | 已挂载 `/Volumes/sata11-…` | 4 个知识库源 | 由 NAS 侧负责 |

工作台处于**试点期**：正式库里只有 1 个案件、1 份材料（51 段）、1 个任务，没有交付记录。因此现在做模式/契约调整的迁移成本最低，越晚成本越高。

---

## 7. 版本基线差异（必须先读）

本地 `main` **落后** `origin/main` 11 个提交，二者结论不同：

| 事项 | 本地工作区（`20572b2` + 49 项改动） | `origin/main`（`c59322b`，v0.2.3） |
|---|---|---|
| 默认/固定令牌 | `abcd1234ef`、`local-internal-token` 硬编码 | 启动守卫拒绝弱令牌，令牌改环境注入 |
| `/files/` 下载 | 免鉴权 | HMAC 短期签名或 Bearer |
| Tauri CSP | `null` | 最小 allowlist |
| `plugin-process` 依赖 | 缺失（`npm ci` 会移除，构建失败） | 已补齐并注册 `process:allow-restart` |
| PDF 引擎 | PyMuPDF（AGPL） | pypdfium2（Apache-2.0） |
| secret 扫描 | 无 | gitleaks CI |
| 测试 | 115 | 118 |
| 案件概览 `/dashboard` | ❌ 500 | ❌ 500（未修） |
| 诉讼文书导出 | ❌ 500 | ❌ 500（未修） |
| sidecar 分发版检索 | ❌ 依赖未打包 | ❌ 依赖未打包（未修） |
| CI 跑测试 | ❌ | ❌ |

**建议**：先执行 `git pull`（或把工作区改动 rebase 到 `origin/main`）后再开工，否则 Agent 会在已修复的问题上重复劳动，且本报告的"安全"结论会失真。本套报告的其余 6 份均以"两版都成立"的问题为主线，并在条目中标注版本状态。

---

## 8. 总体健康度评分（1-5，5 最好）

| 维度 | 分数 | 依据 |
|---|---|---|
| 业务完整性（单用户闭环） | 3.5 | 案件→材料→检索→摘要/审查/文书→确认→导出链路齐全，但 2 个出口 500、检索当前不可用 |
| 代码结构 | 3 | 分层清楚、命名一致、中文注释密度高；但 god-router、三份复制逻辑、无 lint |
| 数据设计 | 2.5 | 版本化/不可变设计优秀；FK 未启用、迁移 7 外键指向错误、无备份 |
| 测试 | 3 | 后端 115 项行为测试质量高；前端 0、CI 不跑、核心检索无测试 |
| 安全 | 2.5（本地）/ 4（origin/main） | 本地存在明文令牌与免鉴权下载；remote 已修；仍有 `fs: **`、API 无鉴权 |
| 可运维性 | 2.5 | launchd 自启 + 健康检查；但检索静默失败、无指标/告警/备份、磁盘 81% |
| AI 自动化就绪度 | 2 | 缺少统一规范、契约、CI 门禁、模块边界与工作区纪律（49 项未提交改动） |

---

## 9. 十大关键发现（按风险排序）

| # | 发现 | 等级 | 证据 | 版本状态 |
|---|---|---|---|---|
| 1 | 法规检索链路整体不可用（reranker tokenizer 加载失败，异常被吞） | **P0** | `logs/server.log`；MCP 实调用；`retrieval_service.py:428` | 两版均存在（环境级） |
| 2 | 案件概览接口 100% 500（查询不存在的表 `searches` 与不存在的列） | **P0** | `app.py:1073-1082`；TestClient 实测 500 | 两版均存在 |
| 3 | 诉讼文书导出 100% 500（`kind` 枚举缺 `litigation_document`） | **P0** | `app.py:838` vs `delivery.py:449`；端到端实测 500 | 两版均存在 |
| 4 | 分发版 sidecar 未打包检索依赖 → 装机后无法律依据、无类案 | **P0** | `retrieval.py:12-20`；`capability_adapter/requirements.txt`；`build.yml` PyInstaller 步骤 | 两版均存在 |
| 5 | CI 不运行任何测试/lint，118 项测试形同虚设 | **P1** | `build.yml` 无 `pytest` | 两版均存在 |
| 6 | SQLite 外键声明未启用；迁移 7 的 `version_id` 仍指向 `research_summary_versions` | **P1** | `cases.py:38-48` 无 `PRAGMA foreign_keys`；`migrations.py:299-315` | 两版均存在 |
| 7 | sidecar 在 async 端点内执行同步阻塞 LLM 调用（最长 180s），阻塞整个事件循环；工作台任务并发无上限 | **P1** | `review_generator.py:329`；`app.py:288`；`task_service.py:151` | 两版均存在 |
| 8 | 三份复制粘贴的 prompt/风险解析/证据打包逻辑，已出现漂移风险 | **P1** | `review_generator.py:39/99/181`、`litigation_generator.py:191`、`contract_reviews.py:132`、`core/contract_review.py:246` | 两版均存在 |
| 9 | 文档与实现漂移：`PROJECT_STATUS` 称 12 工具/100% 完成，运行时只有 10 工具；根 `README` 仅 3 行 | **P2** | 运行时 `list_tools` 结果；`README.md` | 两版均存在 |
| 10 | 仓库卫生：49 项未提交改动、`.bak-20261120` 入库候选、42 MB 未跟踪 `tools/`、陈旧 `latest.json`（v0.2.0） | **P2** | `git status --porcelain` | 本地更严重 |

---

## 10. 建议的下一步（详见《SLP_DEVELOPMENT_ROADMAP.md》）

1. **本周止血（P0）**：修 3 个 500/检索故障；把 sidecar 检索改为"进程外调用 8765/8766"或补齐打包依赖；给 CI 加 `pytest` 门禁。
2. **两周内基线（P1）**：统一版本（对齐 `origin/main`）、引入 ruff/pytest-cov/pre-commit、定义 OpenAPI 与 TS 类型单一来源、拆分 `app.py`。
3. **之后**：按六 Agent 边界并行（见《SLP_AI_AGENT_DESIGN.md》），先文档与契约、后功能。

> 本阶段仅产出审计结论，等待人工确认后再进入实施。
