# SLP 项目全量复审计报告（2026-12-10）

> 基线：主工作区 `/Users/simon/Documents/1-SLP`，`main == origin/main == v0.2.6`（`d7b19bd`）。
> 本报告是 2026-12-09 七份审计报告的**增补**：核对 v0.2.3 → v0.2.6 的变化、实测复核全部 P0/P1、并列出功能缺口清单。
> 说明：仓库根目录另有一份过期 worktree（`.qwen/worktrees/quick-ray-d63998`，停留在 v0.2.2），**本报告所有结论以主工作区为准**。

---

## 1. 实测环境探测（2026-12-10 实时）

| 对象 | 结果 |
|---|---|
| `127.0.0.1:8765/health`（law-search） | ✅ ok，`vector_store_modified_at: 2026-12-09T12:42:13Z` |
| `127.0.0.1:8766/health`（judgment-search） | ✅ ok，37 年数据、68,627,941 篇 |
| `127.0.0.1:8767/health`（session-storage） | ✅ ok，172 会话 |
| `127.0.0.1:8780/api/readiness`（workbench） | ✅ ready，4/4 服务可用 |
| `127.0.0.1:1235/v1/models`（LM Studio 代理） | ✅ 模型已加载（qwen4-35b-a3b、qwen3-coder-next、qwen3.8-27b 等） |
| **真实检索探针** `search_law`（问题：买卖合同违约责任） | ✅ **6 条命中法条原文**，首 token 12.5s，reranker 链路正常 |
| workbench 全量测试 | ✅ **167 passed, 25 skipped**（e2e 环境未启动跳过） |

---

## 2. 上次审计 P0 复核

| # | 上次结论 | v0.2.6 实测/代码核实 | 判定 |
|---|---|---|---|
| P0-1 | 案件 dashboard 恒定 500 | 已改为从任务/版本表聚合；`tests/test_p0_regression.py::test_dashboard_returns_200_for_new_case` 回归通过 | ✅ 已修复 |
| P0-2 | 诉讼文书导出恒定 500 | `delivery.py:444` 已补 `litigation_document` kind；渲染层 `getattr(version,"risks",[])` 兜底；docx+markdown 导出回归测试通过 | ✅ 已修复 |
| P0-3 | 法规检索 reranker 缓存损坏 | **环境级已修复**：`~/.cache/huggingface/hub/models--BAAI--bge-reranker-base` 快照于 12-05 补全（`tokenizer.json`/`model.safetensors` 就位）；真实检索探针通过。**代码级遗留**：`/health` 仍只探活不探能力（无检索自测探针）；`retrieval_service.py` 自 v0.2.3 以来仅 ruff 格式改动，reranker 失败仍无降级路径（向量分/BM25 兜底） | ⚠️ 功能可用，降级为 P1 增强 |
| P0-4 | 分发版 sidecar 无检索能力 | **未修复**。三处证据：① `apps/capability_adapter/requirements.txt` 仍无 `chromadb`/`FlagEmbedding`/`sentence_transformers`；② `retrieval.py` 仍为进程内 `from core.retrieval_service import get_retriever`（打包后 `MCP/law-search` 路径不存在 → ImportError 被吞 → "来源不可用"）；③ CI PyInstaller 只 `--collect-all` adapter/backend，不含检索依赖与数据。`test_p0_regression.py::test_packaged_app_import_works` 是空断言（`assert True`），不构成防护。v0.2.6 验收只证明 4/4 服务**健康**，未证明分发版能完成一次**带引用的检索** | ❌ **仍为 P0** |

---

## 3. 上次审计 P1 复核

| # | 上次结论 | 现状 | 判定 |
|---|---|---|---|
| P1-1 | sidecar async 端点同步阻塞 | `review_generator.py` 已改 `async def` + `httpx.AsyncClient`（phase 2.7 完成） | ✅ 已修复 |
| P1-2 | 逻辑三重复制（prompt/风险解析/证据打包/引用校验） | `backend/slp_shared/` 已建（`citation_check.py`、`risk_parser.py`），三处调用收敛为单点维护 | ✅ 已修复 |
| P1-3 | 健康检查探 1234 与生成走 1235 不一致 | `health.py:103` 仍探 `1234/api/v0/models`（LM Studio 原生），生成走 `1235/v1`（代理），且已补 `loaded_instances` 检查。二者同源，实际风险低，但语义混乱仍在 | ⚠️ 遗留（P2） |
| P1-4 | 工作台 API 无鉴权 | 已有 `X-SLP-Token` 内部 token（meta 注入 / VITE 环境变量），`security.py` 在位；交付下载走 Bearer/HMAC | ✅ 已修复 |
| P1-5 | 任务并发无上限 | `task_service.py` **无 Semaphore/并发上限**，连点 5 个生成任务仍会打满 LM Studio | ❌ 遗留 |
| P2-1 | app.py 单文件巨型 | `app.py` 由 1224 行**增至 1991 行（77 路由）**；`routers/` 拆分仅完成 `cases.py`（12 路由） | ❌ 遗留且恶化 |
| P2-2 | 类型手写、无 OpenAPI 生成 | 未做；错误体仍三种风格并存（string detail / `{code,message}` / `{code,message,issues}`） | ❌ 遗留 |
| P2-10 | 前端无 ErrorBoundary/测试/lint；SSE 只推 progress | `package.json` 仍无 ESLint/Prettier/测试框架；无 ErrorBoundary；SSE `progress_detail` 变化不推送 | ❌ 遗留 |

---

## 4. v0.2.3 → v0.2.6 新增内容盘点（已核实）

- **R2 案件工作区闭环**：客户/联系人/咨询/案件成员（迁移 v9）、案件扩展字段 + PATCH、咨询转案件、首页聚合 `/api/home`、案件时间线 `/api/cases/{id}/timeline`、7 类任务模板（前 4 类确定性导出已接通，`template_exports.py`）。
- **R4 合同与文书**：修订引擎适配层 `redline.py`（docx-editor 0.9.0，WPS/Word 双端验证通过）、风险 `revision` 字段、风险逐条决策（accept/edit/reject + `review_risk_decisions` 表）、结构化事实表（`case_fact_sheets`，缺失关键项 422）、可编辑文书模板库（`document_templates` + 版本 + 审核）。
- **可观测性最小集**：`observability.py`（correlation id / JSON 日志 / 错误码 5 类 / 脱敏）。
- **安全**：R1 全部合入（令牌去字面量、`/files/` 鉴权、Tauri 随机内部 token、CSP 收紧、gitleaks CI、MCP 权限台账、配置自检 + 健康四状态）。
- **CI**：测试门禁恢复（167 passed），gitleaks + e2e 门禁在位。
- **发布**：v0.2.4/v0.2.5/v0.2.6 连续发布，OTA（latest.json + 签名 tar.gz）于 2026-12-10 首次端到端验证成功。

---

## 5. 功能缺口清单（有待完善和补充）

### 5.1 界面与交互（用户已明确提出，最高优先级）

1. **无全局左侧导航**：功能模块散落在顶部栏（案件工作区/任务中心）、案件内 tab（6 个）、对话框（客户/模板）三处；无 DeepSeek harness / Cherry Studio 式左侧菜单。→ 见规划阶段 A。
2. **顶部更新按钮**（🔄 检查更新）与托盘菜单、OTA 静默通道并存，入口混乱。
3. **服务就绪检查占屏过大**：`readiness-section` 4 张大卡片位于主内容区顶部，挤压工作区；信息对日常使用而言过重。
4. **客户管理、文书模板库只有对话框**，无独立页面（API 已完备）。
5. **无设置页**：更新检查、服务详情、版本信息、数据备份、模型配置均无集中入口。
6. 首页（HomeOverview）、案件页（CaseDashboard + CaseTimeline + CaseFactSheetPanel + TaskTemplatesPanel 纵向堆叠）结构冗长，用户需要滚动才能到达功能 tab。

### 5.2 分发与运行时（P0/P1 级）

7. **P0-4 分发版检索能力缺失**（见 §2），是当前最大风险：DMG 装机版建案/解析可用，但检索/研究/审查/文书拿不到法律依据，产品核心价值沉默失效。
8. 任务并发无上限；健康探针无"能力探针"维度；reranker 失败无降级。

### 5.3 后端与工程

9. `app.py` 1991 行 77 路由未拆分；错误体三风格并存；OpenAPI → TS 类型未自动化。
10. 死代码：`HomeDashboard.tsx` 无任何引用；`App.tsx:10` import `CaseWorkspace` 但 JSX 未使用。
11. SSE `progress_detail` 变化不触发推送，UI 可能长时间停在旧文案。

### 5.4 功能补齐（按用户价值排序）

12. **模板变量渲染**：模板库只有管理（创建/版本/审核），无"变量填充 → 文书生成"链路（R4 遗留项）。
13. **整篇文档级 diff**：当前合同审查只有条款级差异视图（R4 遗留项）。
14. **数据备份入口**：`scripts/backup_workbench.py`/`restore_workbench.py` + 测试已在，但无 App 内入口。
15. **交付物中心**：交付件分散在合同审查面板的交付列表中，无全局查看/下载入口。
16. **4.8.2 大文件处理**：68M 级裁判文书检索优化、分块、内存峰值控制未完成。
17. LibreOffice 双端验证未做（4.2 遗留；WPS + Word 已通过）。
18. 三项 Skill（法律检索报告/事实证据/合同条款审查）待律师审阅后接入任务向导（阻塞于人工）。
19. R5 多人协作按决策暂缓，不在本期。

---

## 6. 结论

v0.2.6 修复了 2/3 个 P0 运行时故障和大部分 P1，测试门禁与发布链路健康。剩余最重要的两件事：
1. **P0-4 分发版检索**（唯一未修复 P0）；
2. **UI 信息架构重构**（用户明确要求，涉及全部功能入口的重组）。

以上两项连同 §5 缺口已全部转化为可执行任务，见《SLP 下一阶段开发规划（v0.3.0）》`NEXT_DEVELOPMENT_PLAN.md`。
