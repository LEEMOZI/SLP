# SLP AI 多 Agent 自主开发体系设计

> 目标：在**不牺牲正确性**的前提下，让 Architect / Backend / Frontend / Database / QA / Security 六个 Agent 并行推进 SLP。
> 前提：本报告只做设计，不落地。所有"可以并行"的判断都以当前仓库真实耦合为依据。
> 基线：本地 `main@20572b2`（+49 项未提交）；`origin/main@c59322b`（v0.2.3）。

---

## 1. 就绪度评估（当前 2/5）

| 维度 | 现状 | 对多 Agent 的影响 | 分数 |
|---|---|---|---|
| 统一开发规范 | 无 ruff/eslint/prettier/pre-commit；无 `QWEN.md`/`AGENTS.md` | 6 个 Agent 会写出 6 种风格，无人拦截 | 1 |
| 文档完整性 | 根 README 3 行；`PROJECT_STATUS` 与实现漂移；无模块边界文档 | Agent 无从判断"改哪里、不许改哪里" | 2 |
| 契约稳定性 | 手写 TS 类型 + FastAPI 模型双份；3 种错误体 | 前后端并行必冲突 | 2 |
| 测试与门禁 | 115 项高质量测试，但 CI 不跑 | Agent 无法自证"没改坏" | 2 |
| 工作区纪律 | 49 项未提交改动、`.bak` 文件、42 MB 未跟踪目录、2 个长期 worktree | 并行分支会互相踩踏 | 1 |
| 可观测性 | 仅 1 处 logger；失败静默 | Agent 看不到自己造成的退化 | 1 |
| 安全边界 | 工作台 API 无鉴权；`fs: **`；`.qwen` 允许 `rm *`/`ssh *` | 自主 Agent 可直接破坏本机 | 1 |
| 模块可切分性 | 领域层清晰（8 个模块），但 `app.py` 1224 行是公共热点 | 部分可并行 | 3 |

**结论**：**现在不适合直接开 6 个 Agent 并行写功能**。应先完成"第 0 阶段基线"（见路线图），再按 §4 的波次逐步放开。当前可立即并行的是**互不重叠的文档/测试/单文件修复**。

### 1.1 阻碍自主开发的六个问题（含风险等级）

| # | 问题 | 证据 | 风险 | 对 Agent 的后果 |
|---|---|---|---|---|
| A1 | 无统一规范与 lint/format 门禁 | 无 ruff/eslint/prettier/pre-commit | **P1** | 风格分裂、评审成本高于产出 |
| A2 | 无契约单一来源 | 手写 `types.ts` + FastAPI 模型；3 种错误体 | **P1** | 前后端并行必冲突 |
| A3 | 测试不进 CI | `build.yml` 无 pytest | **P0**（对 Agent 体系） | Agent 无法自证未改坏，等于无护栏 |
| A4 | 权限过宽 | `.qwen/settings.json` 91 条 allow，含 `rm *`/`ssh *`/`security *` | **P0**（安全） | 一次误操作可破坏本机或泄露密钥 |
| A5 | `app.py` 是公共写热点 | 49 路由 / 1,224 行 | **P1** | 任何并行都会冲突 |
| A6 | 文档不可信 | README 3 行；STATUS 与运行时不一致 | **P2** | Agent 按错误前提行动 |

---

## 2. 代码资产的并行适宜性

### 2.1 适合并行（文件级隔离）

| 泳道 | 可并行文件 | 说明 |
|---|---|---|
| 前端面板 | `MaterialsPanel/SearchPanel/ResearchPanel/ContractReviewPanel/LitigationDraftingPanel/TaskCenter/CaseDashboard/SourcePreview` | 每个面板一个文件，只依赖 `api.ts`+`types.ts` |
| Sidecar 能力 | `parser.py`、`summarizer.py`、`review_generator.py`、`litigation_generator.py`、`judgments.py` | 每文件独立；但都依赖 `retrieval.py` |
| 后端领域 | `materials.py`、`searches.py`、`summaries.py`、`contract_reviews.py`、`litigation_documents.py` | 各领域文件独立；共享 `cases.py`/`tasks.py` 只读 |
| 测试 | `tests/test_<领域>.py` 新增 | 与实现同 PR 或独立 PR |
| 文档 | 每个子系统一份 md | 完全不冲突 |
| MCP 检索 | `core/answer_guard.py`、`core/evidence_fusion.py`、`core/query_understanding.py` | 文件独立但**语义强耦合**，需同一 owner 串行 |

### 2.2 不适合并行（必须串行/单 owner）

| 热点 | 原因 | 处理 |
|---|---|---|
| `apps/workbench/backend/app.py`（49 路由） | 任何领域改动都落这里 | **先拆 routers**（一次性 PR），之后按 router 并行 |
| `apps/workbench/backend/migrations.py` | 全局顺序、不可回滚 | 仅 Database Agent 可写；其他 Agent 提 schema 需求 |
| `apps/workbench/backend/delivery.py` | 被摘要/审查/文书三条链路共享，且正是 P0 缺陷所在 | Backend 单 owner，DB Agent 会签 |
| `apps/workbench/frontend/src/types.ts` + `api.ts` | 全部面板共享 | 先由契约生成，冻结后再并行面板 |
| `src-tauri/{tauri.conf.json,Cargo.toml,capabilities/*}` | 发布配置，改错即装不上 | Frontend/Release 单 owner，Security 会签 |
| `.github/workflows/build.yml` | 三方共用（构建/测试/安全） | 拆成 `test.yml`/`build.yml`/`security.yml` 三个文件 |
| 共享 prompt/风险解析 | 三份复制（D1-D5） | 先抽 `slp_shared`，再允许各 Agent 调用 |

### 2.3 冲突矩阵（谁碰谁）

| 文件 | Backend | Frontend | Database | QA | Security | Architect |
|---|---|---|---|---|---|---|
| `backend/app.py` | ✅ owner | ❌ | 🔶 仅评审 | 🔶 只读 | 🔶 只读 | 🔶 评审 |
| `backend/migrations.py` | ❌ | ❌ | ✅ owner | ✅ 测试 | ✅ 审计 | 🔶 评审 |
| `backend/delivery.py` | ✅ owner | ❌ | 🔶 会签 | ✅ | 🔶 | 🔶 |
| `frontend/src/**` | ❌ | ✅ owner | ❌ | ✅ 测试 | 🔶 | 🔶 |
| `frontend/src/types.ts` | 🔶 提供 schema | ✅ 生成/维护 | ❌ | ✅ 漂移检查 | ❌ | ✅ 冻结 |
| `capabilities/default.json` | ❌ | 🔶 | ❌ | ❌ | ✅ owner | 🔶 |
| `.github/workflows/*` | ❌ | 🔶 构建步骤 | ❌ | ✅ test | ✅ security | ✅ 合并 |
| `QWEN.md`/`docs/**` | 🔶 提供 | 🔶 | 🔶 | 🔶 | 🔶 | ✅ owner |

---

## 3. 六个 Agent 的工作边界

> 统一约束：只改自己 owner 的文件；跨边界需 `ARCHITECT-APPROVED` 标签；每个 PR 必须附"验证命令 + 实际输出"。

### 3.1 Architect（架构与契约）
- **职责**：架构决策记录（ADR）、OpenAPI/JSON Schema 冻结、模块边界、跨 Agent 冲突裁决、`QWEN.md` 与文档树维护、PR 合并顺序。
- **可写**：`docs/**`、`SLP_AUDIT_*/**`、`QWEN.md`、`openapi/*.json`、`.qwen/settings.json`。
- **禁止**：直接改业务代码（只能提 PR 建议）。
- **产出**：ADR、契约快照、每周架构评审结论、冲突裁决记录。
- **完成判据**：契约快照可被 `openapi-diff` 校验；文档链接无 404；ADR 覆盖所有 P0/P1 决策。

### 3.2 Backend（工作台后端 + Sidecar）
- **职责**：`app.py` routers、领域模块、sidecar 能力、异步化、错误语义、日志。
- **可写**：`apps/workbench/backend/**`（除 `migrations.py`）、`apps/capability_adapter/**`。
- **输入**：Architect 的契约；Database 的 schema；Security 的令牌方案。
- **完成判据**：`pytest apps/workbench/tests apps/capability_adapter/tests` 全绿；新增接口有契约测试；无同步阻塞调用。
- **专属验证**：
  ```
  venv/bin/python -m pytest apps/workbench/tests apps/capability_adapter/tests -q
  venv/bin/python -m ruff check apps
  ```

### 3.3 Frontend（React + Tauri 壳）
- **职责**：面板、请求层、错误/空态、SSE 消费、可访问性、Tauri 能力配置（与 Security 会签）。
- **可写**：`apps/workbench/frontend/src/**`、`src-tauri/tauri.conf.json`、`capabilities/default.json`（Security 会签）、`package.json`。
- **禁止**：改后端返回结构；发现契约不足时提 issue 给 Architect。
- **完成判据**：`npx tsc --noEmit` 0 错误；`npm run build` 成功；关键路径有 Playwright 用例（第二阶段起）。
- **专属验证**：`npx tsc --noEmit && npm run build && npm test`

### 3.4 Database（SQLite/Schema/迁移/备份）
- **职责**：`migrations.py`、`PRAGMA`、索引、约束、FK、备份/恢复脚本、数据一致性巡检。
- **可写**：`apps/workbench/backend/migrations.py`、`cases.py` 的连接配置、`scripts/db_*`、备份文档。
- **禁止**：改业务查询逻辑（可提 query review）。
- **完成判据**：`PRAGMA foreign_key_check` 为空；迁移从 v1→最新在空库与旧库均成功且幂等；备份恢复演练通过。
- **专属验证**：
  ```
  venv/bin/python -m pytest apps/workbench/tests/test_delivery.py -q
  venv/bin/python - <<'PY'  # 迁移幂等（临时库）
  ...
  PY
  ```

### 3.5 QA（测试与发布门禁）
- **职责**：测试补齐（G1-G13）、CI 测试 job、覆盖率基线、E2E/打包冒烟、发布前检查表。
- **可写**：`apps/**/tests/**`、`.github/workflows/test.yml`、`scripts/smoke-test.sh`、`pytest.ini/pyproject.toml` 的测试段。
- **禁止**：为了让测试变绿而改实现（必须先失败测试，再交 Backend 修）。
- **完成判据**：CI 上 `pytest` + `tsc` + `gitleaks` 全绿；覆盖率不低于基线；每个 P0 缺陷有回归用例。

### 3.6 Security（安全与合规）
- **职责**：威胁模型、令牌/鉴权、`/files/` 与 `deliver_file`、CSP/能力最小化、依赖许可证（AGPL）、secret 扫描、MCP 权限台账。
- **可写**：`MCP/harness/mcp_registry.json`、`capabilities/default.json`、`.gitleaks.toml`、`MCP_PERMISSIONS.md`、`THIRD_PARTY_COMPONENTS.md`、`.github/workflows/security.yml`。
- **禁止**：直接改业务逻辑（除安全修复且经 Architect 批准）。
- **完成判据**：gitleaks 0 命中；匿名访问任何交付文件返回 401/403；`fs` 权限仅限案件目录；弱令牌启动即失败。

### 3.7 可选第 7 角色：Retrieval（检索质量）
若把"检索/知识库"塞给 Backend，会因 `pipeline.py`/`evidence_fusion.py`/`answer_guard.py` 的高耦合拖慢整体。建议独立为 Retrieval Agent（或由 Backend 内固定一人），**串行**负责 `MCP/law-search/core/**` 与 `ingest.py`。

---

## 4. 并行波次（依赖顺序）

| 波次 | 可并行 | 串行前置 | 产出 |
|---|---|---|---|
| W0 止血 | QA（写失败测试）、Backend（修 dashboard/导出）、Retrieval（修 reranker） | 无 | 3 个 P0 关闭，测试先行 |
| W1 基线 | Database（FK/迁移/备份）、QA（CI test job）、Security（权限/令牌/fs） | W0 合并 | CI 绿灯、schema 收敛、权限收紧 |
| W2 契约 | Architect（OpenAPI + TS 生成）、Backend（拆 routers）、Frontend（请求层） | W1 | `app.py` < 300 行/文件，类型单一来源 |
| W3 功能并行 | Frontend 面板 ×3、Backend 领域 ×2、QA 补测、Security 审计 | W2 | 互不冲突的 5-6 条泳道 |
| W4 发布 | Frontend（Tauri 配置）、QA（打包冒烟）、Security（SBOM） | W3 | 签名 + 公证 + 升级验证 |

**硬规则**：同一波次内，任何两个 Agent 不得同时改同一文件；跨波次合并必须由 Architect 排序。

---

## 5. 协作协议（让并行不失控）

1. **契约先行**：任何跨端改动先改 `openapi/*.json`（Architect 批准），再生成 TS 与后端 stub。
2. **工作区隔离**：每个 Agent 用独立 git worktree（仓库已有 `.qwen/worktrees/`、`.worktrees/` 先例），分支 `agent/<role>/<issue>`。
3. **小 PR**：≤ 400 行 diff、≤ 1 个领域；PR 模板必填"验证命令 + 输出 + 风险"。
4. **红灯即停**：CI 失败不得合并；不得用 `--no-verify`、不得跳过测试。
5. **证据文化**：完成声明必须附实际命令输出（呼应 `verification-before-completion`）。
6. **共享文件令牌**：`app.py`、`migrations.py`、`types.ts`、`delivery.py` 设"单写者"，其他 Agent 提 patch 由 owner 应用。
7. **每日架构同步**：Architect 汇总冲突、更新 ADR、调整泳道。
8. **回滚预案**：每个迁移/发布 PR 附回滚步骤（DB 用备份恢复，前端用上一 tag）。

---

## 6. Qwen Code 集成方案

### 6.1 落地文件
```
/QWEN.md                      # 项目宪法：架构图、命令、owner、禁区、DoD
/.qwen/settings.json          # 收紧后的权限（见 6.3）
/.qwen/commands/slp-test.md   # /slp-test：跑后端+前端+契约校验
/.qwen/commands/slp-verify.md # /slp-verify：本报告定义的验证清单
/.qwen/agents/*.md            # 六个角色的子代理提示（可选）
```

`QWEN.md` 必含：
- 三条启动命令（装依赖/起服务/跑测试）；
- "禁止修改：`migrations.py`（除 Database）、`main` 分支、生产数据目录"；
- 文件 owner 表（照抄 §2.3）；
- 验证命令表（每个领域的专属命令）；
- "设计先行、契约先行、测试先行"三条工作流。

### 6.2 角色到子代理的映射
| Agent | Qwen Code 形态 | 关键约束 |
|---|---|---|
| Architect | 只读子代理 + 主会话决策 | 禁用写工具；输出 ADR/评审 |
| Backend | 独立 worktree 会话 | 仅写后端路径；必须跑 pytest |
| Frontend | 独立 worktree 会话 | 仅写前端；必须 tsc+build |
| Database | 串行会话（全局锁） | 同一时间只允许一个 |
| QA | 只写 tests/CI | 先写失败测试 |
| Security | 只读审计 + 配置写 | 不碰业务逻辑 |

Qwen Code 的并行能力（`qwen serve` 子会话、独立 worktree）正好匹配"一 Agent 一工作区"；`/review`、`/simplify` 可作为 Architect/QA 的自动化评审手段。

### 6.3 权限必须收紧（当前危险）
`.qwen/settings.json` 现有 91 条 allow，其中包含：
```
Bash(rm *)  Bash(gh *)  Bash(ssh *)  Bash(security *)  Bash(git *)  Bash(curl *)
```
对自主 Agent 而言这等于"无限制"。建议：
- **deny**：`rm -rf *`、`git push`、`git reset --hard`、`gh pr merge`、`ssh *`、`security *`、写 `~/.ssh/**`、写 `~/.slp-workbench/**`；
- **allow**：`venv/bin/python -m pytest *`、`npx tsc *`、`npm run build`、`git status/diff/log/add/commit`（不含 push）；
- 生产数据与 MCP 配置改为人工审批。

---

## 7. LM Studio 集成方案（产品侧，不是 Agent 侧）

> 区分两件事：**Agent 的推理模型**（Qwen Code 自身配置，可在云端）与 **SLP 产品的生成模型**（LM Studio 本地）。本节只谈后者。

### 7.1 现状
| 项 | 现状 | 问题 |
|---|---|---|
| 端点 | 产品走 1235 代理 → 1234 LM Studio | 健康检查探 1234（错） |
| 模型 | `qwen/qwen3.6-35b-a3b` 主力、`qwen3.8-27b` 质量备用 | 当前 0 模型已加载 |
| 换模 | 代理按请求 `model` 先 unload 再 load | 并发请求会互相卸载，必须串行 |
| 超时 | 摘要 300s、审查/文书 180s | 长任务占满 sidecar |
| 结构化输出 | 生成后正则解析风险清单 | 解析失败即降级，无 schema 重试 |
| 回退 | law-search 内部有"本地→DeepSeek" | 工作台 sidecar 无回退 |

### 7.2 建议：统一 `model_gateway` 模块
```
acquire(model_role) → 信号量(1) → 确保加载 → 调用 → 解析/校验 → release
                     ↑ 失败 → 换 quality_model → 再失败 → 云端（可选）→ 结构化错误
```
- **单并发**：LM Studio 单 GPU，必须 `asyncio.Semaphore(1)`；
- **JSON 契约**：风险清单/摘要结构用 JSON Schema 校验，失败重试 1 次（temperature 0.1）；
- **超时分层**：连接 5s、首 token 30s、总时长按 token 预算；
- **可观测**：记录 model、耗时、token 数、是否回退、校验失败率；
- **探活**：`/api/v0/models` 必须返回 `loaded_instances` 非空才算 healthy；
- **打包默认值**：模型/端点/provider 写入应用配置（不再依赖 shell `.env`），并在设置页可改。

### 7.3 与 Agent 的关系
Agent **不直接调用** LM Studio 做代码生成；它只通过产品 API 触发 SLP 功能（例如 QA Agent 跑"生成一条摘要"的集成测试时，需要 LM Studio 可用）。建议在 CI 用 stub gateway（现状已具备），nightly 才连真实模型。

---

## 8. Antigravity App 集成方案

**事实**：全仓（`*.md/json/yml/ts/tsx/py/sh`）检索 `antigravity` **零命中**，没有任何配置、脚本或文档痕迹。

**结论：待验证**。需要确认三件事：
1. 它是否能作为 MCP 客户端（能否注册 `law-search`/`judgment-search` 的 streamable-http + Bearer）；
2. 是否支持 CLI/ACP 或仅 GUI；
3. 是否能限定工作目录到某个 git worktree。

据此给两套方案：

| 方案 | 条件 | 接入方式 | 风险 |
|---|---|---|---|
| A. 作为只读"第二双眼睛" | 支持 MCP | 注册两个检索 MCP（只读工具），不给 filesystem/shell | 低；可做架构评审/法条核对 |
| B. 作为并行编码 Agent | 支持 CLI/ACP + 目录隔离 | 在独立 worktree 运行，产出分支/PR，由 Qwen Code 的 Architect 角色评审合并 | 中；需统一 `QWEN.md` 与权限 |

**不建议**：让它与 Qwen Code 同时写同一工作区，或给它 `deliver_file`/filesystem 写权限。

---

## 9. 启用自主开发前的硬门槛（Gate）

| Gate | 条件 | 当前 |
|---|---|---|
| G-1 三个 P0 关闭 | dashboard、诉讼导出、检索可用 | ❌ |
| G-2 测试门禁 | CI 跑 pytest + tsc，红灯不合并 | ❌ |
| G-3 契约冻结 | OpenAPI + 生成 TS，漂移检查 | ❌ |
| G-4 权限最小化 | `.qwen` deny 危险命令；fs 仅案件目录 | ❌ |
| G-5 数据安全网 | 每日备份 + 恢复演练 | ❌ |
| G-6 工作区干净 | 无 `.bak`、无 49 项游离改动、main 与 origin 同步 | ❌ |
| G-7 文档可信 | `QWEN.md` + 状态页自动生成 | ❌ |

**建议节奏**：G-1~G-4 在两波内完成（约 2 周），随后只放开"文档 + 测试 + 单文件修复"的并行；G-5~G-7 完成后再放开功能并行。

---

## 10. 风险与对策

| 风险 | 表现 | 对策 |
|---|---|---|
| Agent 互相覆盖 | 同一文件被两个 PR 改 | 单写者令牌 + 冲突矩阵 + worktree |
| "假绿" | Agent 声称测试通过但未跑 | 强制粘贴输出；CI 复核 |
| 契约漂移 | 前端按旧类型开发 | 生成式类型 + `openapi-diff` |
| 提示注入 | 案件材料中的文本诱导模型调用 `deliver_file` | 工具白名单 + 人工确认 + 禁自动外发 |
| 数据泄露 | Agent 把案件正文发到云端 | 本地优先；脱敏后才可上云；日志脱敏 |
| 迁移事故 | 并行改 schema | Database 单 owner + 备份 + 幂等迁移 |
| 成本失控 | 云端模型被批量调用 | token 预算/任务上限/每日配额 |

---

## 11. 交付物清单（本设计阶段）

1. 本文（边界、波次、协议、集成方案）。
2. 待 Architect 批准后产出：`QWEN.md` 草案、`openapi/` 契约草案、`.qwen/settings.json` 收紧版、六角色提示词。
3. 待人工确认后再进入实施。
