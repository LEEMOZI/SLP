# SLP 开发路线图（审计后建议版）

> 制定日期：2026-12-01
> 输入：本次六份审计报告 + 既有 `DEVELOPMENT_PLAN.md`（2026-11-19，R0-R5）。
> 说明：既有 R0（发布收尾）与 R1（安全止血）的大部分已在 `origin/main` 完成；本路线图**不重复已完成的 R0/R1**，只补差量、并把"多 Agent 体系"作为独立阶段。
> 时间均为工作日估算，不含等待人工确认/证书审批。

---

## 0. 总览

```
阶段 0  止血         12/01–12/05   3 个 P0 + CI 门禁 + 版本对齐
阶段 1  工程基线     12/08–12/19   lint/类型/契约/备份/权限
阶段 2  架构收口     12/22–01/16   拆 routers、抽共享包、sidecar 异步化、打包闭环
阶段 3  多 Agent 上线 01/19–02/13   六角色 + 波次并行 + 首轮自主迭代
阶段 4  产品化       02/16–03/27   鉴权、可观测、E2E、签名公证、容量
```

**排序原则**：先让"系统不撒谎"（P0 + 门禁），再让"代码可分治"（契约 + 拆分），最后才放开"多 Agent 并行"。

---

## 1. 阶段 0：止血（本周，P0）

| # | 工作项 | 关联发现 | Owner | 验收（可粘贴输出） |
|---|---|---|---|---|
| 0.1 | 对齐版本：把 49 项工作区改动提交/清理，`main` 快进到 `origin/main`，删除 `.bak-20261120` | 概览 §7 | Architect | `git status` 干净；`git rev-list --count main..origin/main` = 0 |
| 0.2 | 修 `GET /api/cases/{id}/dashboard`：按 `tasks` + 版本表聚合 | D8 / 架构 §3.1 / DB §3.1 | Backend | 新案返回 200；`pytest test_cases.py -q` 通过；新增回归用例 |
| 0.3 | 修诉讼文书导出：`kind` 加 `litigation_document`、新增 `document_id`、专用渲染器、先入库后落盘 | D9 / 架构 §3.2 | Backend+DB | 端到端导出 md/docx 均 201；无孤儿文件；文件名正确 |
| 0.4 | 修检索：补齐 reranker 缓存（`tokenizer.model`/权重）或加"无 rerank 降级"开关 | D10 / 架构 §3.3 | Retrieval | `search_law` 与 `/v1/search/law` 返回 200 且有结果 |
| 0.5 | CI 加 `pytest`（PR + tag 触发），红灯阻断 | G-2 / 测试 §5.3 | QA | PR 页面出现 test job；故意改坏一个断言能失败 |
| 0.6 | 新增 3 个失败测试（dashboard / 诉讼导出 / 打包导入） | 测试 G1-G3 | QA | 修复前红、修复后绿，PR 记录两次运行 |

**退出标准**：三个 P0 全绿 + CI 有测试 + 工作区干净。
**风险**：0.4 可能需要重新下载模型（网络）；0.3 涉迁移，必须先做 `workbench.db` 备份。

---

## 2. 阶段 1：工程基线（2 周，P1）

| # | 工作项 | 关联 | Owner | 验收 |
|---|---|---|---|---|
| 1.1 | 引入 `ruff`（lint+format）、`pytest-cov`、`pre-commit`；前端 `eslint`+`prettier`+`vitest` | D17 | QA | `ruff check .` 0 错误；覆盖率有基线数字 |
| 1.2 | 修正数据库：`connect()` 开 `foreign_keys`、`busy_timeout`；迁移 7 去错误 FK、加 `document_id`；迁移包事务 + 启动文件锁 | D14 / DB §3.2-3.4 | Database | `PRAGMA foreign_key_check` 为空；空库/旧库均可升级；并发首启不冲突 |
| 1.3 | 备份：每日 `VACUUM INTO`（保留 7 份）+ 恢复演练脚本；judgment 库校验脚本 | DB §3.5 | Database | 从备份恢复后跑通 115 项测试 |
| 1.4 | 权限收紧：`.qwen` deny `rm/ssh/security/push`；`fs` 仅案件目录；工作台 API 加内部 token + Host 校验 | S5/S6 / Agent §6.3 | Security | 缺 token 返回 401；webview 无法读 `~/.ssh` |
| 1.5 | `deliver_file` 源文件白名单 | S7 | Security | 传入 `~/.ssh/id_rsa` 被拒绝并记审计 |
| 1.6 | 契约：导出 OpenAPI，生成 TS 类型，`openapi-diff` 进 CI | 架构 §3.9 | Architect | 前后端类型同源；故意改字段 CI 失败 |
| 1.7 | 文档：`QWEN.md`（架构/命令/owner/禁区/DoD）、重写根 `README`、`PROJECT_STATUS` 改为脚本生成 | 质量 §9 | Architect | 新人 30 分钟可起服务并跑测试 |
| 1.8 | 配置单一来源：打包时读取应用配置（provider/端点/模型），去掉对 shell `.env` 的隐式依赖 | C1 | Backend | 干净环境安装后摘要不返回 503 |

**退出标准**：CI 五项（pytest / ruff / tsc / gitleaks / openapi-diff）全绿；DB 有备份与约束；权限最小化。

---

## 3. 阶段 2：架构收口（4 周，P1）

| # | 工作项 | 关联 | Owner | 验收 |
|---|---|---|---|---|
| 2.1 | 拆 `app.py` → `routers/{cases,tasks,materials,search,summaries,reviews,litigation,delivery}.py` | D12 | Backend | 单文件 < 300 行；49 路由与 OpenAPI 快照一致 |
| 2.2 | 抽 `slp_shared`：prompt、风险解析、证据打包、引用校验、事实抽取 | D13 / D1-D5 | Backend | 三处调用同一实现；删除重复代码 ≥ 500 行 |
| 2.3 | sidecar 异步化：`httpx.AsyncClient` + `asyncio.to_thread`；生成并发信号量（1-2） | D15 / 架构 §3.5 | Backend | 生成期间 `/v1/capabilities` P95 < 200ms；并发 5 任务不 OOM |
| 2.4 | 打包闭环：sidecar 改为 HTTP 调 8765/8766（不进程内 import），或把依赖+MCP 目录纳入 PyInstaller；`SLP_JUDGMENT_DB_DIR` 显式注入 | D11 | Backend+Frontend | DMG 首启完成一次带引用的检索；安装包体积记录 |
| 2.5 | 工作台 SSE 改事件驱动；前端请求层 + ErrorBoundary + AsyncState | D19/D20 | Frontend | 断开重连不丢终态；单面板报错不白屏 |
| 2.6 | 错误体统一（`{code,message,details}`）+ 结构化日志（request_id/task_id） | D18 | Backend | 所有 4xx/5xx 同构；日志可按 task_id 串起来 |
| 2.7 | 移除死代码与过时注释；更新 `review_generator` 与实现矛盾的 docstring | D22 | Backend | `vulture` 无高危未使用项 |

**退出标准**：架构报告 §3 的 P0/P1 全部关闭；单文件规模与契约稳定；分发版功能与开发版一致。

---

## 4. 阶段 3：多 Agent 上线（4 周，P2→P3）

| 周 | 动作 | 产出 |
|---|---|---|
| W1 | 冻结契约与 owner 表；建立 `QWEN.md`、六角色提示、worktree 规范；一名"影子 Agent"试跑只读评审 | 角色卡 + 首份 ADR |
| W2 | 放开"文档 + 测试 + 单文件修复"三泳道并行（QA/Backend/Frontend） | 首批 6-10 个 PR，冲突 0 |
| W3 | 放开领域功能并行：前端 2 面板 + 后端 1 领域 + Retrieval 1 项 | 每条泳道独立 PR，CI 全绿 |
| W4 | 复盘：冲突率、返工率、平均合并时间；调整边界与波次 | 复盘报告 + 下一轮泳道图 |

**度量（每周）**：
- PR 平均规模（目标 ≤ 400 行）、冲突导致的重排次数（目标 0）、CI 首跑通过率（目标 ≥ 70%）、P0/P1 回归数（目标 0）；
- Agent 产出被人工重写比例（目标 < 20%）。

**准入（Gate）**：阶段 0-2 全部退出标准达成。

---

## 5. 阶段 4：产品化（6 周，P2）

| # | 工作项 | 说明 | 验收 |
|---|---|---|---|
| 4.1 | Apple 签名 + 公证 | R0 遗留；`codesign` + `notarytool` + `stapler` | `spctl -a -vv` 通过；首启无 Gatekeeper 拦截 |
| 4.2 | 升级链路真实演练 | v0.2.x → 新版本一次 | 升级后数据完好、可回滚 |
| 4.3 | 可观测性 | 指标（任务成功率/耗时/模型回退率/检索失败率）+ 本地日志轮转 | 一张首页健康面板 |
| 4.4 | 容量与清理 | `evidence_documents` TTL、交付文件归档、磁盘水位告警 | 90 天模拟数据不超预算 |
| 4.5 | E2E 与评测集 | Playwright 关键路径 + 固定脱敏评测集（Hit@1、引用准确率） | nightly 全绿；模型/索引变更跑 A/B |
| 4.6 | 第三方合规 | SBOM + 许可证清单（PyMuPDF/AGPL 已在上游替换，需确认全部依赖） | `THIRD_PARTY_COMPONENTS.md` 完整 |

---

## 6. 依赖关系（关键路径）

```
0.1 版本对齐
 ├─ 0.2 dashboard ── 0.6 回归测试
 ├─ 0.3 诉讼导出 ── 1.2 迁移修正（document_id / FK）
 ├─ 0.4 检索修复 ── 2.4 打包闭环
 └─ 0.5 CI 测试 ── 1.1 lint/覆盖率 ── 1.6 契约 ── 2.1 拆 routers ── 3 多 Agent
1.2 迁移 ── 1.3 备份（备份必须先于迁移上线）
1.4 权限 ── 3 多 Agent（否则自主 Agent 可破坏本机）
2.2 共享包 ── 3 并行功能（否则 prompt 三处漂移）
```

**不可压缩的顺序**：0.1 → 0.2/0.3/0.5 → 1.2 → 1.3 → 2.1 → 3。
**可并行**：0.3 与 0.4；1.1 与 1.2；1.6 与 2.2；2.5 与 2.6。

---

## 7. 风险登记册

| 风险 | 概率 | 影响 | 缓解 |
|---|---|---|---|
| 修 P0 时引入新回归 | 中 | 高 | 先写失败测试；小 PR；CI 门禁 |
| 迁移改 schema 丢数据 | 低 | 极高 | 迁移前 `VACUUM INTO` 备份 + 恢复演练；单 owner |
| 分发版继续"开发机正常" | 高 | 高 | 阶段 2.4 用干净机器/容器验收；CI 打包冒烟 |
| 模型环境再次漂移（reranker） | 中 | 高 | 固定模型快照 + 校验和 + 启动自检 + 降级开关 |
| 多 Agent 互相覆盖 | 中 | 中 | 冲突矩阵 + 单写者 + worktree + 每日同步 |
| 云端调用成本/隐私 | 中 | 中 | 本地优先、脱敏、配额、审计 |
| 磁盘耗尽（81% 已用） | 中 | 高 | 426 GB 库做校验+冷备；日志/交付清理；水位告警 |
| Apple 证书审批延迟 | 高 | 中 | 4.1 提前启动，不阻塞 0-3 阶段 |

---

## 8. 本阶段明确不做

1. 不做多用户/多租户（维持 `DEVELOPMENT_PLAN` R5 的"按需触发"）。
2. 不替换 Chroma/SQLite/FastAPI/MCP/Tauri 技术栈。
3. 不在多个 DOCX 修订引擎之间并行投入。
4. 不为追求"覆盖率数字"补无意义测试。
5. 不让 Agent 自动 merge/push/发布，不自动外发任何案件内容。

---

## 9. 验收与汇报

每个阶段结束提交一页"阶段报告"：
- 计划项 vs 完成项（附 PR 链接与命令输出）；
- 未完成项与原因（阻塞/降级/砍掉）；
- 新增风险与下一步；
- 指标：测试数、覆盖率、CI 通过率、P0/P1 数量。

**Definition of Done（所有工作项通用）**
1. 有失败测试或明确复现步骤；
2. 实现 + 回归测试；
3. 本地验证命令与输出；
4. CI 全绿；
5. 文档/契约同步更新；
6. 风险评估与回滚方案。

---

## 10. 等待确认的事项

在进入任何代码修改前，请人工确认：

| # | 待确认 | 影响 |
|---|---|---|
| 1 | 以哪个基线开工：本地工作区还是 `origin/main`？ | 决定 0.1 的做法 |
| 2 | 阶段 0 是否立即执行（本报告建议是） | 决定是否开始改代码 |
| 3 | 分发版是否必须"单机自包含检索"？还是允许依赖本机 8765/8766 服务？ | 决定 2.4 方案 |
| 4 | 云端模型是否允许处理案件正文（脱敏后）？ | 决定回退链与合规边界 |
| 5 | Antigravity App 的能力（MCP/CLI/ACP）与定位 | 决定第 7 个协作入口 |
| 6 | 是否引入第 7 个 Retrieval Agent | 决定检索域的 owner |

> 本阶段只输出审计与路线建议，不执行任何代码修改。确认后再按阶段 0 开始。
