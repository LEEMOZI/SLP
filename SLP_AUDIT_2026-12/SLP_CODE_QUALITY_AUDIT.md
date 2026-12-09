# SLP 代码质量审计

> 基线：本地 `main@20572b2` + 未提交改动；`origin/main@c59322b`。标注【工作区】【上游】【两版】。
> 本文给出可执行的债务清单（D1-D24），不做任何修改。

---

## 1. 规范与工具链：现状为"靠约定，无门禁"

| 项 | 现状 | 证据 |
|---|---|---|
| Python 格式化/Lint | ❌ 无 `ruff`/`black`/`flake8`/`pyproject.toml` | 根目录与 `apps/` 均无配置 |
| 类型检查 | 仅 FastAPI/Pydantic 运行期；无 `mypy`/`pyright` | — |
| 前端 Lint | ❌ 无 ESLint/Prettier | `frontend/package.json` scripts 只有 dev/build/preview/tauri |
| Git hooks | ❌ 本地无 pre-commit（上游 worktree 有 `.pre-commit-config.yaml`，未合入 main） | `.qwen/worktrees/bright-fox-e9db95/.pre-commit-config.yaml` |
| CI 门禁 | ❌ 不跑 `pytest`、不跑 lint、不跑 `tsc`（`tauri build` 隐式跑 `tsc`） | `.github/workflows/build.yml` |
| 命名/风格 | ✅ 一致性良好：snake_case、双引号、4 空格、中文 docstring、领域词统一 | 抽查 20 个文件无例外 |
| 类型标注 | ✅ 公共函数基本完整；少量 `Any` 集中在 retrieval/pipeline 边界 | `retrieval.py:1-40` |

**判断**：代码"读起来专业"，但没有机器保证。这对人类维护尚可，对多 Agent 并行开发是硬伤——不同 Agent 会写出不同风格且无人拦截。

---

## 2. 规模与可维护性

| 文件 | 行数 | 评价 |
|---|---|---|
| `MCP/law-search/ingest.py` | 3,327 | 单文件建库脚本，函数粒度尚可但不可测试地耦合 IO |
| `MCP/law-search/core/llm_client.py` | 1,543 | Provider 路由 + 重试 + 解析混在一起 |
| `MCP/law-search/server.py` | 1,624 | 工具定义 + 静态服务 + 鉴权中间件 + 交付逻辑 |
| `apps/workbench/backend/app.py` | **1,224** | **49 个路由 + 异常映射 + 前端托管**，单文件承载 8 个领域 |
| `apps/workbench/backend/summaries.py` | 798 | 领域模型 + 仓储 + handler 三合一 |
| `apps/workbench/backend/contract_reviews.py` | 794 | 同上 |
| `apps/capability_adapter/parser.py` | 531 | 格式分支清晰 |

`app.py` 是典型 god-router：任一 Agent 改动案件/任务/摘要都会碰同一文件 → **并行冲突热点**（见《SLP_AI_AGENT_DESIGN.md》§3）。

---

## 3. 重复代码（最高价值的重构点）

| # | 重复内容 | 位置 | 状态 |
|---|---|---|---|
| D1 | 合同审查 prompt（当前逐字一致） | `core/contract_review.py:246` ↔ `review_generator.py:39` | 已复制 |
| D2 | `parse_risks_from_body` | `review_generator.py:99`、`contract_reviews.py:132`（另 core 内同名实现） | 三份 |
| D3 | `build_evidence_pack` | `core/evidence_fusion.py:490`、`review_generator.py:181`、`litigation_generator.py:191` | 三份 |
| D4 | `check_citations` | `core/litigation_builder.py:253`、`contract_reviews.py:91` | 两份 |
| D5 | 事实抽取正则 `_CASE_RE/_DATE_RE/_AMOUNT_RE` | `workbench/delivery.py:28-34`（注释自述"复制自 core/delivery_gate.py"） | 已复制 |
| D6 | 前端每个面板的 `fetch + loading + error` 样板 | `MaterialsPanel/SearchPanel/ResearchPanel/ContractReviewPanel/LitigationDraftingPanel` | 5 份 |
| D7 | `require_case`/`connect` 在 4 个仓储重复 | `summaries/contract_reviews/litigation_documents/materials` | 4 份 |

`review_generator.py` 的模块 docstring 写"工作台 venv 不 import MCP law-search 的 Chromadb"，但 `retrieval.py:12-20` 实际进程内 import 了含 Chroma/FlagEmbedding/torch 的模块 —— **注释与实现相矛盾**。

---

## 4. 异常处理与错误语义

### 4.1 静默降级（P0 级别后果）
| 位置 | 行为 | 后果 |
|---|---|---|
| `retrieval.py:74-90` | `except Exception` → `retrieval_failed` | 检索故障不可见；审查/文书继续生成无依据内容 |
| `searches.py:487-500` | 单源异常 → `status=failed` 但任务仍 `partial` | 合理，但无告警 |
| `app.py:157`（sidecar） | `@app.exception_handler(Exception)` → 500 "内部能力调用失败" | 丢失上下文，无日志 |

### 4.2 宽泛捕获
`materials.py:728`、`contract_reviews.py:54`、`searches.py:417/494` 均为 `except Exception`，其中 `contract_reviews.py:54` 用于 JSON 解析（可接受），其余屏蔽了可恢复/不可恢复的区分。

### 4.3 死代码
- `contract_reviews.py:588`、`litigation_documents.py:367`：`warnings = check_citations(...)` 计算后**从未使用**，且确认流程不展示软警告；
- 其余未使用符号需 `vulture` 扫描确认（**待验证**）。

### 4.4 错误体风格不统一
字符串 `detail`、`{code,message}`、`{code,message,issues[]}` 三种并存（`app.py:204-283`），前端需分支解析。

### 4.5 无日志/无追踪
workbench 后端只有 `task_service.py:179` 一处 `logger.exception`；没有请求日志、没有 task_id↔请求关联、没有耗时指标。出问题时只能靠 SQLite 和用户复述。

---

## 5. 配置一致性缺陷（容易"开发机正常、装机失败"）

| # | 问题 | 证据 | 影响 |
|---|---|---|---|
| C1 | 打包运行时**不加载 `.env`**，workbench 用默认 `builtin-extractive`，sidecar 用默认 `openai-compatible` → `summary_provider_mismatch` 503 | `slp_workbench_entry.py`/`slp_sidecar_entry.py` 无 dotenv；`summaries.py:691`；`summarizer.py:58/74`；`lib.rs:46-65` 只传 4 个 env | 分发版"AI 摘要"直接不可用【两版】 |
| C2 | 健康检查探 1234，生成走 1235 | `health.py:73` vs `summarizer.py:50` | 误报健康【两版】 |
| C3 | 裁判文书库路径基于 `Path(__file__).parents[2]/MCP/...` | `judgments.py:1-40`（默认路径）、`retrieval.py:12-20` | 打包后路径不存在【两版】 |
| C4 | 本地用 PyMuPDF（AGPL），上游改 pypdfium2 | `parser.py:279` `import fitz` | 许可证风险【工作区】；上游已修 |
| C5 | `latest.json` 固化为 v0.2.0，与 app 0.2.3 不一致 | 根 `latest.json` | 本地手工更新易误导（CI 产物才是权威） |

---

## 6. 安全风险

| # | 问题 | 等级 | 证据 | 版本 |
|---|---|---|---|---|
| S1 | 固定远程令牌 `abcd1234ef` 写入 plist/registry/配置 | P0 | `com.law-agent.cloud.plist:19`、`judgment-search/server.py:531`、`deploy/cherry_studio_mcp.json:14` | 工作区；上游改为 env + 弱值拒绝 |
| S2 | `/files/` 交付下载免鉴权 | P0 | `judgment-search/server.py:10`；`law-search/server.py` 本地版 | 工作区；上游加 HMAC 签名 |
| S3 | 桌面内部 token 固定 `local-internal-token` | P1 | `lib.rs:46,65`；`start.sh:19` | 工作区；上游随机化 |
| S4 | Tauri `csp: null` | P1 | `tauri.conf.json:30` | 工作区；上游已收紧 |
| S5 | `fs:default` 允许 `**` 与 `$HOME/**` | **P1** | `capabilities/default.json:11-15` | 两版 |
| S6 | 工作台 API 无任何鉴权，且不校验 `Host`/`Origin` | P1 | 全后端无 `Authorization`/`Depends` | 两版 |
| S7 | `deliver_file` 可把**任意可读文件**复制进 iCloud 同步目录，再由 `/files/` 下载 | P1 | `law-search/server.py:1272-1320` | 两版（上游仅加下载签名，未限制源路径） |
| S8 | MCP 远程服务监听 `0.0.0.0`，依赖 Tailscale 隔离 | P2 | plist `--host 0.0.0.0` | 两版 |
| S9 | 文件上传/解析路径校验完善（sha256+根目录约束） | ✅ 正面 | `parser.py:1-120`、`materials.py:528-620` | 两版 |

S7 的利用链：提示注入/恶意客户端 → `deliver_file("/Users/simon/.ssh/id_rsa")` → 文件进入 `~/SLP交付输出` → 通过 `/files/<name>`（工作区版免鉴权）取走 → iCloud 已同步。建议：`deliver_file` 只允许"本进程生成"的白名单目录（`tool_outputs/`、`tmp`），并对源文件做大小/类型校验。

---

## 7. 性能瓶颈

| # | 问题 | 证据 | 影响 |
|---|---|---|---|
| P1 | sidecar async 端点内同步 LLM（最长 180-300s） | `review_generator.py:329`、`summarizer.py:151-170` | 生成期间 sidecar 完全阻塞 |
| P2 | 任务并发无上限 | `task_service.py:151` | 多任务 → LM Studio 排队/OOM |
| P3 | 进程内加载 Chroma+BGE+Reranker（常驻 2.1 GB RSS，OCR 再 +0.66 GB） | README §43；实测 4.6s 冷加载 | 桌面端内存压力；打包体积 |
| P4 | PDF 每页 `load_page` 两次 | `parser.py:302-311` | 大 PDF 时间 +30%~50% |
| P5 | SSE 每 0.5s 轮询 SQLite，且只在 progress 变化时推送 | `app.py:1176-1188` | N 个页面 = N 个轮询；文案更新不触发 |
| P6 | dashboard 12 次 COUNT + GROUP BY（修复后仍偏重） | `app.py:1066-1100` | 低（单案数据量小） |
| P7 | `evidence_documents` 无上限增长 | `evidence_documents` 表 | 长期磁盘 |
| P8 | 裁判文书查询实测量级良好（0.243s） | 实测 | ✅ |

---

## 8. 前端质量

- 组件职责清晰（每个面板一个文件），`types.ts` 578 行集中类型；
- **无测试、无 lint、无 ErrorBoundary**；
- `api.ts` 用 `request<T>()` 手写响应类型，与后端存在漂移（`generateReview` 返回类型 = `TaskDetail`，实际 `Task`）；
- `CaseDashboard` 对 500 只显示错误文案，没有"统计暂不可用"的降级视图；
- 大量内联条件渲染，缺少可复用的 `AsyncState` 抽象；
- `App.tsx` 承担布局 + 案件切换 + 更新检查 + 侧车状态，461 行，可拆。

---

## 9. 文档与注释

**优点**：模块级 docstring 质量高，解释了"为什么"（如 `delivery.py` 的复制原因、`retrieval_service.py` 的宽进严出策略），对 Agent 友好。

**问题**：
| 文档 | 问题 |
|---|---|
| 根 `README.md` | 只有 3 行（"# SLP / Legal Work Platform"），新人/Agent 无入口 |
| `PROJECT_STATUS.md` | 停在 2026-10-12，称"12 个工具/100%"，运行时 10 个；不含工作台 |
| `DEVELOPMENT_PLAN.md` | 2026-11-19，R0/R1 多项已在 origin/main 完成，未回填 |
| `MCP/HARNESS_PLUGIN_ARCHITECTURE.md` | 结论"3/12 扩展点"，与 PROJECT_STATUS"100%"直接冲突 |
| 无 `QWEN.md`/`AGENTS.md`/`CONTRIBUTING.md` | Agent 无统一行为准则 |

---

## 10. 技术债务清单（供排期）

| ID | 债务 | 等级 | 预估 | 依赖 |
|---|---|---|---|---|
| D8 | dashboard 500 | P0 | 0.5d | — |
| D9 | 诉讼导出 500 + 专用渲染器 + `document_id` | P0 | 1.5d | 迁移 |
| D10 | 检索 reranker 加载失败（缓存/降级） | P0 | 0.5d | — |
| D11 | 打包版 sidecar 无检索/无 provider（C1+C3） | P0 | 2d | 架构决策 |
| D12 | `app.py` 拆 routers | P1 | 2d | 契约冻结 |
| C1 | provider/env 注入统一（打包读取配置） | P1 | 1d | D11 |
| D13 | 抽 `slp_shared`（D1-D5） | P1 | 3d | D12 |
| D14 | 外键启用 + 迁移 7 修正 | P1 | 1d | 备份 |
| D15 | sidecar 异步化 + 并发信号量 | P1 | 1.5d | — |
| D16 | `deliver_file` 白名单 | P1 | 0.5d | — |
| S5/S6 | fs 权限收紧 + API 令牌/Host 校验 | P1 | 1d | 上游基线 |
| D17 | 引入 ruff/eslint/prettier + pre-commit + CI 门禁 | P1 | 1d | — |
| D18 | 错误体统一 + 结构化日志 | P2 | 2d | D12 |
| D19 | SSE 改事件驱动/长轮询 | P2 | 1d | — |
| D20 | 前端请求层 + ErrorBoundary + AsyncState | P2 | 2d | D17 |
| D21 | OpenAPI→TS 类型生成 | P2 | 1d | D12 |
| D22 | 死代码清理（§4.3） | P3 | 0.5d | — |
| D23 | 文档重写（README/QWEN.md/STATUS 自动生成） | P2 | 2d | — |
| D24 | 仓库卫生（`.bak`、42MB `tools/`、陈旧 `latest.json`） | P3 | 0.5d | — |

---

## 11. 结论

代码的**领域建模与测试意识明显高于行业平均**（版本化、不可变、幂等、引用校验都做对了），主要问题不是"写得差"，而是：
1. 三个 P0 缺陷都属于"最后一步没走通"（聚合查询、导出枚举、打包依赖）；
2. 缺机器门禁，靠人肉保证一致性；
3. 复制粘贴与配置分散让"开发态"和"分发态"分叉。

这些都可以在 1-2 周内收敛，且不需要推翻现有架构。
