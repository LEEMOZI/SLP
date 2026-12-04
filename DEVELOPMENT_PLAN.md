# SLP 开发规划（2026-11-19 修订版）

> 本版整合三份输入文件并按项目实际进展调整，作为下一步开发的指引：
> - [《SLP 项目审计报告》](docs/reports/SLP项目审计报告.md)（下称【审计】）
> - [《SLP 下一阶段产品与开发规划_审阅稿》](docs/reports/SLP下一阶段产品与开发规划_审阅稿.md)（下称【规划稿】）
> - [《SLP 可采用的开源 Skill 与MCP 模块调研报告》](docs/reports/SLP可采用的开源Skill与MCP模块调研报告.md)（下称【调研】）
>
> 前三份文件详述背景与论证，本文档只记录：基线、调整点、整合后的路线与验收。
>
> **2026-11-19 决策记录**（详见 §7）：① 合同修改首期必须生成兼容 Word 修订痕迹的 `.docx`；② 多人协作暂缓，单用户优先；③ Apple 签名公证暂缓，R0 不含签名。

## 1. 产品定位与核心原则（继承规划稿，不变）

**本地优先、案件驱动、来源可追溯、律师在环的法律工作系统。**

- 系统帮助律师完成整理、检索、比较、初稿和核验，不代替律师判断；未经确认的模型内容不标记为正式成果。
- AI 任务先显示目标、资料范围、拟执行步骤，用户可编辑后再运行；每项结论可回溯源文定位。
- 所有正式导出、覆盖文件等外部动作必须由用户明确确认。

## 2. 当前基线（对规划稿的重要修正）

【规划稿】写作时认为"发布链路未被验证"。实际 P2 阶段已完成大部分发布链路，基线更新如下：

**已完成 ✅**

| 项 | 证据 |
|---|---|
| Tauri 桌面 APP（Tauri 2 + React + FastAPI + PyInstaller sidecar） | `apps/workbench/`，115 项 Python 测试通过 |
| CI/CD：GitHub Actions `build.yml`（tag 触发 + workflow_dispatch） | 已连续发布 v0.2.0 → v0.2.1 → v0.2.2 |
| DMG + updater tarball + `latest.json` 自动生成上传 | Release v0.2.1 附件完整，`releases/latest/download/latest.json` 返回有效 |
| updater minisign 签名密钥 | `TAURI_SIGNING_PRIVATE_KEY` secret 已配置 |
| 分发版启动空白页修复（后端就绪后 reload 再显示窗口） | commit `20572b2`（v0.2.2） |

**进行中 🔧（工作区未提交改动，构成 v0.2.3）**

- 图标重设计（SLP 字母变形图案，已用 `tauri icon` 生成全套）
- 托盘"检查更新"无响应修复（前端新增 `slp-check-update` 事件监听 → `@tauri-apps/plugin-updater`）
- LM Studio 模型按需加载（`lmstudio_control.py` 空闲自动卸载，解决 Qwen 3.6 35B 常驻挤占问题）

**缺口 ❌（并入 R0/R1）**

- **Apple Developer ID 签名 + 公证未做**：当前 DMG 未签名，用户首次打开需右键绕过 Gatekeeper；**2026-11-19 决策暂缓**，R0 不含签名步骤，后续作为独立阶段评估。
- 启动慢（后端就绪前等待）、双托盘图标两个体验问题待 v0.2.3 验证或继续排查。
- 【审计】P0 安全项全部未处理（令牌泄露、默认令牌、`/files/` 免鉴权、固定内部 token、CSP null）。

## 3. 相对既有规划的主要调整

| # | 原规划 | 调整后 | 依据 |
|---|---|---|---|
| 1 | 下一步 = P3 多用户团队版 | **多用户后置为按需触发（R5）**；下一步 = 分发收尾 + 安全止血 + 单用户案件闭环（R0-R2） | 【规划稿】§13 暂缓事项、§16.4；【审计】P0 未清不应扩用户面 |
| 2 | 【审计】阶段 1"发布可重复"（3-5 天） | 已被 P2 CI/CD 大部分完成，**收敛为 R0 分发收尾**：v0.2.3 验证 + 启动性能/托盘；签名公证按决策暂缓 | 实际进展（见 §2） |
| 3 | 无开源组件引入轨道 | **新增 PoC 并行轨道**：docx-editor（服务 R4，**依决策 ① 升级为 R4 关键路径**）、china-law-mcp（服务 R3 引用核验）、Docling（服务 R3 解析 A/B），各带达标门槛 | 【调研】§7；2026-11-19 决策 ① |
| 4 | 无第三方合规清单 | **新增 R0 合规盘点**：`THIRD_PARTY_COMPONENTS.md` + SBOM + 许可证核对，作为引入任何外部组件的前置 | 【调研】§7 第 0 步 |
| 5 | `PROJECT_STATUS.md` 手工维护、与实际漂移 | R1 内对齐，且**状态清单由健康检查/发布脚本生成**，不再手工维护多份结论 | 【审计】P1-7 |
| 6 | 【审计】P2 可靠性项未排期（E2E 测试、correlation id/错误码、配置启动自检） | 分别并入 R1（配置自检 + 健康四状态）、R2（可观测性最小集）、R3（E2E/合约测试 + 资源预算） | 【审计】P2-10/11/12、阶段 2 |
| 7 | 【调研】MCP 权限清单未排期 | 并入 R1：逐工具标注只读/写入/外网/数据范围/人工确认，Filesystem MCP 收紧为只读暂存区 | 【调研】§7 第 4 步 |
| 8 | 合同修改首期形态待定 | **必须生成兼容 Word 修订痕迹的 `.docx`**；docx 修订引擎 PoC 前置到 R3 并行启动，作为 R4 关键路径 | 2026-11-19 决策 ① |

### 3.1 暂缓候选（依触发条件再评估，本期不引入）

| 候选 | 触发条件 | 限制 |
|---|---|---|
| MarkItDown | Docling PoC 不适用时的轻型格式兜底 | 仅作预览/兜底转换，不作引用定位依据；引入前核实主仓库 LICENSE |
| docassemble / AssemblyLine | 文书向导需要访谈式字段收集时 | 不整体引入，只抽取问答收集字段模式；自托管运维成本另评 |
| Caselaw MCP | 出现跨境/外国法业务 | 不用于中国法案例检索；各数据源条款各自适用 |
| contract-playbook-ai | 需要参考 playbook 数据模型/UI 时 | 仅读参考；不得把云端 API 密钥放进客户端 |
| Legal-Skills-Chinese | 自建 Skill 需要能力分类参考 | CC BY-NC-ND，仅阅读分类思想，禁止复制/修改/商用分发 |

## 4. 阶段路线（整合版）

### R0 分发收尾与合规盘点（本周，P0）

1. 完成 v0.2.3：提交工作区改动（图标、更新监听、按需加载）→ `workflow_dispatch` tag `v0.2.3` → DMG 安装实测。
2. 实测验收四项体验问题：启动响应、单一托盘图标、"检查更新"端到端（v0.2.2 → v0.2.3 实际升级一次）、新图标。
3. **Apple 签名公证——暂缓**（2026-11-19 决策 ③）：R0 不含签名步骤；分发说明中明确"首次打开需右键 → 打开"；后续作为独立阶段评估证书/公证流程。
4. 建立 `THIRD_PARTY_COMPONENTS.md`（名称、来源、版本/commit、许可证、数据来源条款、用途、更新负责人）；为候选组件建立该清单后方可进入 PoC。

**验收**：v0.2.3 全量安装 + 从 v0.2.2 实际升级验证通过；四项体验问题关闭；`THIRD_PARTY_COMPONENTS.md` 覆盖全部已引入第三方组件。

### R1 安全止血（1-2 周，P0）——【审计】阶段 0 =【规划稿】阶段 A

1. **令牌轮换**：`abcd1234ef`、PKU Law、WK 令牌全部轮换并确认账户侧失效；Git 历史按泄露处理（备份后安排清理，通知克隆者）。
2. `mcp_registry.json`、`com.*.plist`、`cloud_server.py` 中真实 Authorization 值改为 `${ENV_VAR}` 引用；客户端配置只保存密钥引用。
3. **远程服务无默认令牌**：`--auth-token` 默认值移除；token 缺失/弱值时拒绝以 `0.0.0.0` 启动。
4. **`/files/` 鉴权**：law-search、judgment-search、交付静态路由三处免鉴权下载全部改为短期签名 URL 或鉴权下载，绑定交付记录/案件权限/过期时间，记录下载审计。
5. **Tauri 随机内部 token**：启动时生成一次性 token 替代固定 `local-internal-token`，受控传给子进程，退出销毁，日志不落令牌。
6. **CSP 与渲染加固**：`tauri.conf.json` 的 `"csp": null` 改为最小 allowlist（自有 API/更新源/必要插件）；前端 Markdown/HTML 渲染禁用危险 HTML 与任意外链自动打开（【规划稿】§7.2）。
7. **secret 扫描 + CI 阻断**：pre-commit 与 `build.yml` 加 gitleaks/等效扫描，命中即失败。
8. **文档对齐**：`PROJECT_STATUS.md`（停留在 2026-10-12 MCP 基础设施状态，未反映 Workbench APP）重写为单一可信状态清单，含端口、版本、服务数、健康结果，由脚本生成。
9. **MCP 权限清单**（【调研】§7 第 4 步）：逐工具标注只读/写入/外部网络/可访问数据范围/是否需人工确认；Filesystem MCP 收紧为只读专用暂存区，正式写入一律走 SLP API；移除无人维护、重复或硬编码凭据条目；建立季度复核节奏。
10. **配置启动自检与健康状态细分**（【审计】P2-12、阶段 2）：启动时校验 token/路径/端口/模型/上限，危险组合（公网监听 + 空/默认 token）拒绝启动；`/api/capabilities` 返回脱敏配置；健康检查区分"服务可达 / 数据库可用 / 模型可用 / 检索数据新鲜度"四状态。

**验收**（合并【审计】§6 +【规划稿】§9A）：
- secret 扫描零命中，旧令牌失效；
- 远程服务无有效 token 时启动失败；匿名下载无法获取任何交付文件；
- 桌面内部 token 每次启动变化；CSP 收紧后全功能回归通过；
- 危险配置组合拒绝启动；健康检查输出四状态；MCP 权限清单落档并完成收紧；
- 状态文档与实际端口/版本/服务数一致（自动一致性检查）。

### R2 案件工作区闭环（3-6 周，P1）——【规划稿】阶段 B

工作项不变（【规划稿】§9B 1-7），要点：

1. Client/Contact、Consultation、MatterMember 最小数据模型与迁移（单用户仍建唯一 owner，为协作留模型）。
2. Case 扩展字段：案件号、类型、管辖、阶段、客户、负责人、对方、保密级别。
3. 首页：最近案件、待办、待审核成果、解析失败、服务状态、新建咨询入口。
4. 统一案件时间线；任务模板（咨询摘要、材料清单、事实时间线、证据目录、法律研究、合同审查、诉讼文书初稿）。
5. 任务启动前显示资料范围/模型端点/预计输出，允许删改；任务与输出双向关联，跨案件来源不混用。
6. **可观测性最小集**（【审计】P2-11、阶段 2）：请求/任务/attempt 贯穿 correlation id、结构化日志、错误码分类（可重试/不可重试）；日志默认不落正文、密钥与完整客户信息。

**验收**：咨询可转案件并保留记录；案件时间线可过滤；从首页进任务返回后状态保持；attempt 全程可追踪；归档案件只读；失败任务可凭 correlation id 在日志中串联定位根因。

### R3 材料分析与研究质量（7-10 周，P1）——【规划稿】阶段 C + PoC + 端到端测试基建

工作项（【规划稿】§9C 1-7）+ 嵌入：

- **PoC-C 前置启动：docx 修订引擎隔离试验**（详见 R4；因决策 ① 首期必须 Word 修订痕迹，该 PoC 是 R4 关键路径，R3 期间并行启动，不达标即启动备选引擎对照）。测试集：普通段落、编号条款、表格、跨 run 文本、页眉页脚、批注、既有修订、受保护文档、中文字体与特殊编号；通过标准：原件哈希不变、修订可接受/拒绝、原排版保持、无法唯一定位时报错而非误改；只生成到临时案件副本，不接真实客户合同（【调研】§7 第 1 步）。
- **PoC-A：china-law-mcp 引用核验对照**（【调研】§7 第 2 步）：≥200 条真实检索/引用样本（覆盖有效/废止/修订/司法解释/错误引文），人工标注对照；达标线 precision ≥ 99%、关键有效性错误 0、未覆盖返回 unknown。达标后作为**第二校验器**接入摘要/审查/文书生成后的引用核验，不替换主检索。
- **PoC-B：Docling 解析 A/B**（【调研】§7 第 3 步）：脱敏疑难样本（扫描合同、表格、双栏、印章、低质量扫描）对比段落定位正确率、表格保真、OCR 字符错误率、峰值内存；检验能否映射到现有 `MaterialSegment`/locator schema。**不直接替换 Parser**，仅作为疑难格式 adapter。
- **端到端与合约测试基建**（【审计】P2-10、阶段 2）：真实 sidecar / LM Studio / judgment 库链路覆盖解析流中断恢复、重复上传幂等、服务重启、远程 token 失效、大文件 OCR 内存峰值；为 OCR、模型并发、68M 级裁判文书检索加资源预算与限流。
- **任务模板补齐**（2026-12-04 决定并入 R3）：咨询摘要 / 材料清单 / 事实时间线 / 证据目录四类模板
  的生成链路统一在 R3 评估与实现（含确定性汇总类，不提前），与 PoC-B 事实抽取结论挂钩；
  完成后把 `templates.py` 中对应 `available` 置真并补测试。

**验收**：【规划稿】§9C 验收 + 三个 PoC 有明确达标/不采纳结论 + 端到端用例进入回归。

### R4 合同与文书编辑（11-16 周，P1）——【规划稿】阶段 D + Word 修订痕迹关键路径 + Skill MVP

首期交付形态（2026-11-19 决策 ①）：**必须生成兼容 Word 修订痕迹的 `.docx`**。差异预览与逐条接受/拒绝作为辅助界面，导出以原生修订（Track Changes）+ 批注为准。

- **关键路径 1——修订引擎适配层**：PoC-C（R3 已启动）选型后，实现结构化建议 `{原文定位, 修改前, 修改后, 理由, 风险, 来源}` → DOCX 修订 + 批注的确定性适配层；模型只负责"建议什么"，代码负责"如何安全修改文档"。PoC 不达标时对照备选引擎（docx-trackdiff / docx-revisions，一次只选一个）；仍不达标则明确回报风险与降级方案，不得静默换成"仅差异预览"。
- **关键路径 2——导出验证**：DOCX 导出渲染回归（标题/编号/表格/字体/页码/页眉页脚），Word 与 LibreOffice 双端打开验证修订显示、接受/拒绝行为与格式保留；复杂表格、批注互操作、受保护文档列为已知限制并记录测试结论。
- **辅助界面**：条款风险 schema（每条风险连原文、审查立场、理由、可选修改稿）；原文/修订稿差异视图；逐条接受/编辑/驳回并记录原因与版本轨迹。
- **文书侧**（【规划稿】§9D 4-5）：结构化事实表（当事人、请求、金额、时间、证据、管辖、争点；缺失关键项先询问，不补造）；可编辑模板库（版本、适用条件、变量字段、维护人、审核日期）。
- **自有 Skill MVP**（【调研】§7 第 5 步）：三项（法律检索报告、事实/证据梳理、合同条款审查），每项含输入 schema、引用格式、拒绝条件、10-20 个脱敏样例，律师审阅后才用于任务向导。注意 Legal-Skills-Chinese 为 CC BY-NC-ND，只参考分类不复制内容。

**验收**：【规划稿】§9D 验收，并追加：导出 `.docx` 在 Word 与 LibreOffice 中正确显示修订痕迹，接受/拒绝修订后正文与格式保持正确；修订引擎只选一个，不并行多个；每个导出成果保留来源快照、正文哈希、模板/模型版本、检查问题与确认人。

### R5 多人协作（按需触发，原 P3）

**触发条件**（2026-11-19 决策 ②：暂缓，单用户优先）：确定要支持同一律所多成员共同处理案件时启动。触发后范围：

- 本地/私有部署认证、组织/成员/角色、案件级权限、会话管理、审计日志模型（【审计】P2-9）。
- 远程同步端到端加密或私有存储；不直接同步 SQLite 文件。
- 数据库选型决策点：小团队（<10 人）可先 SQLite + WAL，确定长期扩展再迁 PostgreSQL。
- 不做公开 SaaS / 多租户计费 / 插件市场。

## 5. 发布操作规程（继承规划稿，长期有效）

- 每个功能：定义用户任务 → 盘点现状 → 定状态/权限 → 先定数据与 API 契约 → 最小闭环 → 验证 → 脱敏演示 → 发布与回滚（【规划稿】§11.1）。
- 发布检查表（【规划稿】§11.3）：依赖锁定/漏洞/secret 扫描、迁移可升级、测试+构建（+签名公证——暂缓期间豁免，恢复签名后适用）、首启/升级/异常/退出/离线验证、`/files/` 权限、备份可恢复、版本说明可见。
- AI 质量控制（【规划稿】§8.3）：固定脱敏评测集；换模型/embedding/prompt/索引必须跑评测并对比基线，质量回退不发布。
- 桌面 release 前置门槛：干净环境构建 + 新建数据目录首启 + 已有数据升级 + 服务异常提示 + 退出清理 + 升级失败回滚 + 离线使用全部通过。

**产品指标基线**（【规划稿】§12 精简，随 R2/R3 建立采集）：

| 维度 | 指标 | 初期目标 |
|---|---|---|
| 可追溯性 | 正式成果关键主张有可访问来源的比例 | 100%，或显式标记"待核实" |
| 安全 | 令牌扫描命中、未授权下载、权限越权测试 | 严重项为 0 |
| 稳定性 | 任务恢复率、失败可解释率、构建可重复率 | 纳入发布门槛 |
| 检索/文档质量 | 评测集分项指标、解析成功率与定位完整率 | 固定评测集建立基线后按周回归 |
| 工作效率 | 单项工作人工修改量、完成时间 | 与人工基线对比，不以"生成得快"当质量等价 |

## 6. 明确不做（负面清单）

1. 不引入第二套完整案件管理系统；不整套装入任何开源法律平台替代现有模块（【调研】§6.1）。
2. 不同时引入多个 DOCX 修订引擎（【调研】§6.2）。
3. 不把通用 MCP（Filesystem 等）当权限系统；Filesystem MCP 收紧为只读暂存区，正式写入走 SLP API（【调研】§6.3、§4.4）。
4. 不接入未经评测的法律数据集；"现行"标签不作为法律效力事实（【调研】§6.4）。
5. 不复制 CC BY-NC-ND 内容用于产品分发（【调研】§6.6）。
6. 暂不允许模型自动发送邮件/提交法院/签署合同/删除原件/改写历史交付件（【规划稿】§13）。
7. 暂不全面替换 Chroma、SQLite FTS5、FastAPI、MCP、Tauri 技术栈（【规划稿】§13）。
8. 不把需要云端 API 的样例应用嵌入客户端，不在前端/桌面包内放置任何 API 密钥（【调研】§6.5）。

## 7. 决策记录与剩余待确认

**已确认（2026-11-19）**：

| # | 决策 | 对路线的影响 |
|---|---|---|
| 1 | 合同修改首期**必须生成兼容 Word 修订痕迹的 `.docx`** | docx 修订引擎 PoC（PoC-C）前置至 R3 并行启动，成为 R4 关键路径；不达标需回报风险，不得静默降级为"仅差异预览"（见 R4） |
| 2 | 多人协作**暂缓，单用户优先** | R5 维持按需触发；R2 数据模型仅预留 MatterMember 字段，不实现协作功能 |
| 3 | Apple 签名公证**暂缓** | R0 不含签名步骤，v0.2.3 以未签名 DMG 发布并在分发说明写明"首次打开需右键 → 打开"；签名公证作为后续独立阶段评估 |

**剩余待确认**：

| # | 问题 | 当前默认 |
|---|---|---|
| 1 | 三个 MCP 服务（law-search 8765 / judgment-search 8766 / session-storage 8767）是否全部保留远程 Tailscale 暴露？ | R1 中逐一收紧，无法收紧的改回环+隧道 |

## 8. 本周首批启动工作（合并【规划稿】§14）

1. **v0.2.3 发布验证**：提交工作区改动 → workflow_dispatch → 安装 + 从 v0.2.2 实际升级一次 → 关闭四项体验问题（签名公证已决策暂缓，不阻塞发布）。
2. **令牌与 `/files/` 安全专项**：R1 第 1、3、4 项（轮换、去默认、鉴权下载）。
3. **`THIRD_PARTY_COMPONENTS.md` 合规盘点**：后续所有 PoC 的前置。
4. **MCP 权限清单与配置自检设计**：R1 第 9、10 项的前置设计稿，随安全专项一起评审。

四项完成后按 R1 剩余项 → R2 顺序推进，以律师实际使用反馈决定 R3/R4 中先做材料事实梳理还是合同差异编辑。

### 8.1 执行状态（2026-11-19）

- v0.2.3 前置改动已提交（`bb7e018`，detached HEAD 工作树：图标、更新监听、按需加载、规划与报告归档）。
- **CI/发布验证受阻**：本机 `gh` 未登录、到 GitHub 的网络不可达、本地无 `v0.2.3` tag。
  解锁后执行 `git tag v0.2.3 && git push origin v0.2.3` 触发构建（推送属共享操作，需用户确认后进行）。
- **R1 安全项 1-4 尚未实施**（早前会话曾记录"已完成"，经核对不实，伪造改动已回退）。
  本日实际完成：`build.yml` gitleaks 扫描步骤 + `.gitleaks.toml`（历史令牌临时放行，轮换后移除）+ `.pre-commit-config.yaml`；
  `THIRD_PARTY_COMPONENTS.md`、`MCP_PERMISSIONS.md` 按仓库实际重写
  （新发现 **P0：PyMuPDF 为 AGPL-3.0/商业双许可**，R1 结束前必须决策采购/隔离/替换）。
- **PoC-C 就绪**：12 个合成样件 + 自动校验器完成自验证（参照实现 183/183 通过；阴性对照 12/12 FAIL 证明校验有效），
  执行细则见 `docs/poc/poc-c/test-plan.md`；下一步按 R4 关键路径 1 接入候选引擎实测。

### 8.2 执行状态（2026-11-25，`r1-security` 分支）

- **R1 安全项 ③④⑤⑥ 与 ② 的代码侧完成**（逐文件实施，未用批量 sed）：
  - ③ 三服务去默认令牌 + 危险组合守卫：`--auth-token-from-file` 支持；非回环监听 + 空/弱 token 以 exit 2 拒绝启动（`session-storage/cloud_server.py`、`judgment-search/server.py`、`law-search/server.py`）。
  - ④ `/files/` 免鉴权下载收紧（law-search / judgment-search）：Bearer 或 HMAC-SHA256 短期签名 URL（默认 7 天，`*_FILES_LINK_TTL_S` 可调），含下载审计日志；`deliver_file` 返回签名 URL。
  - ⑤ Tauri 启动生成随机内部 token（`/dev/urandom` 32B→hex，退出随进程销毁），替代固定 `local-internal-token`；开发脚本改用共享 token 文件（`~/.slp-workbench/dev/adapter.token`，0600）。
  - ⑥ CSP 收紧：`tauri.conf.json` csp/devCsp 白名单 + workbench 后端对 HTML 响应下发 CSP/nosniff/no-referrer/DENY（前端由 :8780 直接提供，Tauri 不为远程 URL 注入 CSP）。
  - ② 令牌字面量全部移除：`mcp_registry.json` 改 `${ENV:*}` 占位符（`install_mcp.sh` 渲染注入，缺变量即报错）；三个 launchd plist 改 `--auth-token-from-file`；`check_build.py`/`sync.js`/cherry/cordis 模板同步去字面量。
  - 验证：静态检查（py_compile / JSON / plist / bash -n）全过；运行时冒烟 14/14（守卫拒绝 exit 2、签名往返、过期/错 token 拒绝、token 文件读取、回环开发模式）；workbench + adapter 既有测试 **115/115 通过**。
- **剩余人工步骤**：见 `docs/security/token-rotation.md`——生成 `~/.slp/tokens/*.token`、launchd 重载、pkulaw/WK 账户侧轮换、重跑 `install_mcp.sh`、完成后删除 `.gitleaks.toml` 放行段。
- ~~待办不变：v0.2.3 推送待凭证解锁（gh/PAT 未就绪）；cargo check 随下次构建验证 lib.rs 改动。~~
  **已解决（2026-12-01，见 §8.4）**：v0.2.3 已推送并 CI 构建成功；`cargo check` 由 CI `Build frontend`→Tauri 构建链路覆盖。
- **PyMuPDF AGPL P0 已决策（2026-11-25，方案 C 替换）并实施**：`parser.py`/`ocr_service.py` 改用 `pypdfium2`（Apache-2.0/BSD）；
  A/B 验证提取逐字符一致、150dpi 渲染 + RapidOCR 链路通过、加密/损坏错误语义保持；fitz 降级为仅开发/测试依赖，
  严禁入分发包（详见 `THIRD_PARTY_COMPONENTS.md` §4）；真实扫描件大样本回归并入 R3 PoC-B。

### 8.3 执行状态（2026-11-27）

- **PoC-C 候选 1 docx-editor 自动验证达标**：许可证 MIT 核实（GitHub License API）→ 适配器
  `scripts/poc_c/docx_editor_engine.py`（契约同 `mock_engine.py`）→ 12/12 案例 PASS、183/183 检查通过。
  受保护/unmatched/ambiguous 均正确报错拒绝。逐例结果与已知限制见 `docs/poc/poc-c/result-docx-editor.md`；
  `THIRD_PARTY_COMPONENTS.md` §3 已登记（0.9.0，运行时依赖仅 defusedxml 0.7.1/PSFL）。
- **R1 项 8-10 完成（2026-11-27）**：
  - ⑧ `PROJECT_STATUS.md` 脚本化：`scripts/generate_status.py` 从仓库事实生成（版本/服务拓扑/launchd 清单/
    安全基线自动核对/可选 --live 健康实测）；`--check` 供 CI 一致性校验；旧叙述版归档至
    `docs/reports/PROJECT_STATUS_2026-10-12_archived.md`。
  - ⑨ MCP 权限收紧代码落地：registry 移除 filesystem 写工具（收紧为只读暂存区
    `DSH WorkSpace/.dsh-uploads`，与 review_contract 白名单一致）与 `ingest_rebuild`（D 级只走 CLI/launchd）；
    `install_mcp.sh` 渲染前校验，声明禁用工具即拒绝安装；`MCP_PERMISSIONS.md` 台账同步。
  - ⑩ 配置自检 + 健康四状态：workbench 后端启动自检（数据目录可写/数据库可打开/适配器
    "非回环 + 空/弱 token"拒绝启动）；`/api/capabilities` 白名单脱敏；`/api/readiness` 新增
    database / model / data_freshness 三维度（四状态 = services 可达 + 三维度）；law-search /health
    增加向量库更新时间信号（不含路径），session-storage /health 去除 db_path 泄露。
  - 验证：pytest workbench 87/87 + adapter 37/37；registry JSON/bash 语法/权限校验通过；
    law-search 新鲜度信号实测（真实库 2026-11-21T18:03Z，无数据优雅降级）。
  - 注意：law-search /health 与 session-storage /health 的新字段需**服务重启后**生效（launchd kickstart）。
- **待办**：PoC-C 人工双端验证（Word/WPS，需用户参与，均值 ≥4.0 后正式采纳）。

### 8.4 执行状态（2026-12-01）

- **v0.2.3 已推送并构建成功**：main 快进 `20572b2` → `5239a76`；tag v0.2.3 同步重建
  （首次推 `54df368` 后 CI 前端构建失败，修复后按"删远端 tag 再推"方式重发）。
- **CI 失败根因与修复**：`App.tsx` 的检查更新流程 `import { relaunch } from "@tauri-apps/plugin-process"`，
  但该插件从未安装（npm/Rust/capability 四处全缺）——因 v0.2.3 此前只在本地构建过前端而未跑过 CI。
  修复提交 `5239a76`：补 `@tauri-apps/plugin-process ^2.4.0` + `tauri-plugin-process = "2"` +
  `tauri_plugin_process::init()` + `process:allow-restart` 权限；`npm run build` 本地通过。
- **CI 结果**：`Build & Release` run 46573181285 success（约 5 分钟）。Release **v0.2.3 为草稿**，
  4 资产齐全：`SLP-Workbench-0.2.3.dmg`（50.0MB，较 v0.2.1 的 70MB 下降——含 PyMuPDF 移除）、
  updater tarball（48.5MB）、`.sig`、`latest.json`。latest.json 内容核对：version 0.2.3 /
  darwin-aarch64 / minisign 签名 / tarball URL 正确。
- **公开 tip 止漏确认**：GitHub `main` 的 `mcp_registry.json` 明文令牌 0 命中，仅
  `${ENV:PKULAW_TOKEN}`×5、`${ENV:SLP_MCP_TOKEN}`×3、`${ENV:WK_API_TOKEN}`×1 占位符。
- **Release 台账现状**（2026-12-01 凭证核对）：v0.2.1 已发布；**v0.2.3 草稿待人工发布**；
  **v0.2.2 从未有 Release（远端也无 tag，仅本地提交历史）**；v0.2.0 草稿残留（建议删除）。
- **令牌决策**（用户拍板，详见 `docs/security/token-rotation.md` §4/§5）：
  法宝旧值风险接受保留（每周用量巡检 + 配额告警 + 季度复核 2027-02-27）；
  WK 暂停/作废待用（恢复 60 秒流程）；Git 历史不重写。
- **待办**：① 人工发布 v0.2.3 草稿 Release（updater 端点 `releases/latest/download/latest.json`
  只服务已发布版本；不发布则自动更新不可见）；② 清理 v0.2.0 草稿；③ 令牌轮换人工步骤（生成
  `~/.slp/tokens/*.token`、launchd 重载、重跑 `install_mcp.sh --apply`、确认旧值失效）；
  ④ PoC-C 人工双端验证。

### 8.5 v0.2.3 收官（2026-12-04）

- **tag 对齐**：v0.2.3 原指 `5239a76`，但发布资产由 `c59322b`（新图标 + 启动修复）构建；
  已按用户确认 force-push tag 至 `c59322b`，远端 `main` 与 tag 一致（后续 docs 提交除外）。
- **Release 说明补全**：v0.2.3 notes 改为正式更新说明（图标/启动/双托盘/单实例/签名修复/安全合入/安装与校验值）。
- **主检出同步**：`/Users/simon/Documents/1-SLP` 由 `20572b2` → `c59322b`；tracked 未提交改动存
  `git stash`（pre-sync-20261204），patch 与 51 个冲突类未跟踪文件备份在 `~/slp-sync-backup-20261204/`。
- **launchd 重载**：LaunchAgents 三个 plist 实际仍是旧版（此前第 2 步未落地），已替换为仓库新版
  （`--auth-token-from-file`）并 `bootout/bootstrap` 重载。实测：`8765 /health` 返回
  `data.vector_store_modified_at`；`8767 /health` 不再返回 `db_path`；`8766` 正常。
- **仍待人工**：应用安装/升级验收（启动占位页、单托盘、v0.2.2→v0.2.3）；WK 后台暂停/作废；
  法宝每周用量巡检入台账；DSH 端 `install_mcp.sh --apply`（需 `SLP_MCP_TOKEN` / `PKULAW_TOKEN` / `WK_API_TOKEN`）；
  PoC-C 人工双端验证。

### 8.6 R2 第一刀：客户/联系人/咨询/案件成员（2026-12-04）

- **迁移 v9**（`clients_contacts_consultations_members`）：新增 `clients` / `contacts` / `consultations` /
  `matter_members` 四表；`cases` 增 8 列（`case_no` / `case_type` / `jurisdiction` / `stage` / `client_id` /
  `lead_user` / `opposing_party` / `confidentiality`，均带默认值，兼容旧库；列级幂等，可重放）。
- **后端模块**：新增 `apps/workbench/backend/clients.py`（客户+联系人仓储）、`consultations.py`（咨询仓储）；
  `cases.py` 扩展 `CaseCreate`/`Case`（响应带 `client_name`，LEFT JOIN clients），新增 `CaseUpdate`（PATCH 语义，
  归档只读）；案件创建自动写唯一 owner 成员（`lead_user` 或 `SLP_OWNER_NAME`，默认“本机用户”）。
- **API**：`GET/POST /api/clients`、`GET /api/clients/{id}`、`GET/POST /api/clients/{id}/contacts`、
  `GET/POST /api/consultations`（`status` 过滤）、`GET /api/consultations/{id}`、
  `PATCH /api/cases/{id}`、`GET /api/cases/{id}/members`。
- **兼容性验证**：真实库副本（`~/.slp-workbench/dev/workbench.db`，1 个案件）迁移成功、二次运行幂等、旧数据无损。
- **测试**：workbench **93/93 通过**（新增 `tests/test_r2_directory.py` 7 项：客户/联系人/咨询 CRUD、
  案件扩展字段与 PATCH、owner 成员、归档只读、无效客户校验）。
- **咨询转案件（2026-12-04 同日补）**：`POST /api/consultations/{id}/convert`（可选 `name` 覆盖案件名）——
  同一 SQLite 事务内建案件（继承咨询 `client_id`）并回填 `consultations.case_id/status='converted'`；
  同名案件冲突整体回滚、咨询保持 open 可换名重试；重复转换 409。测试 95/95。
- **首页聚合（2026-12-04 同日补）**：`GET /api/home` —— 最近案件（≤10，排除归档，含扩展字段与
  `client_name`）、进行中咨询（open，≤5）、计数（`active_tasks`=queued/running；
  `unconfirmed_outputs`=三类成果 current version 非 confirmed 之和；`failed_materials`）、
  服务状态（复用 `ReadinessReport` 四状态）。测试 98/98。
- **案件时间线（2026-12-04 同日补）**：`GET /api/cases/{id}/timeline`（`backend/timeline.py`）——
  聚合 case.created/archived、material.uploaded/parsed、consultation.created、
  summary/review/litigation 的 created/confirmed、delivery.exported；支持逗号分隔 `types` 过滤、
  `cursor/limit` 分页（按时间倒序，`next_cursor`）。无新表，只读。测试 101/101。
- **未做（R2 后续）**：任务模板、前端 UI；这些依赖本刀数据模型。

### 8.7 R2 前端接入（2026-12-04）

- **首页概览**（`HomeOverview.tsx`）：`/api/home` 计数卡片（进行中任务/待审核成果/解析失败材料/进行中咨询）、
  最近案件快捷打开、咨询「转为案件」按钮（确认后调用 convert 并打开新案件）。
- **案件扩展字段**：案件头部展示案号/类型/管辖/阶段/客户/负责人/对方与保密级别徽标；
  「编辑信息」对话框（`CaseEditDialog.tsx`）调用 `PATCH /api/cases/{id}`，含客户下拉。
- **客户与联系人**（`ClientsDialog.tsx`）：新建/列出客户、查看与新增联系人（`/api/clients*`）。
- **案件时间线**（`CaseTimeline.tsx`）：`/api/cases/{id}/timeline` 只读列表 + 「加载更多」分页。
- **验证**：`tsc --noEmit` + `vite build` 通过；独立端口（8799）+ 临时数据目录冒烟全链路通过
  （客户→咨询→转案→PATCH→成员→时间线→home）；后端测试 101/101。
- **未做**：v0.2.4 桌面包重构建（前端改动需重新打包才能进 DMG）；界面人工走查。

### 8.8 R2 任务模板（2026-12-04）

- **模板目录**（`backend/templates.py`）：7 类（consultation-summary / material-inventory /
  fact-timeline / evidence-catalog / legal-research / contract-review / litigation-draft），
  每项标注 `task_type` / `model_role` / `required_inputs` / `available`。
- **API**：`GET /api/task-templates`；
  `POST /api/cases/{id}/task-templates/{template_id}`：
  - `legal-research` → 建研究摘要 + `summarize` 任务（`sources` 必填，复用 SummaryHandler.prepare）
  - `contract-review` → 建合同审查 + `review` 任务（`material_id` 必填）
  - `litigation-draft` → 建文书（complaint/defense/representation/legal_opinion，默认标题）
    + `litigation` 任务
  - 其余 4 类：显式 `422 template_unavailable` + 原因（生成器未接入，**不静默降级**）
- **测试**：新增 `tests/test_task_templates.py` 6 项，workbench **107/107 通过**。
- **前端入口（同日补，`9b8565b`）**：`TaskTemplatesPanel.tsx` —— 7 类模板卡片（不可用置灰并提示原因）；
  法律研究（研究问题 + 材料 + 段落多选）、合同审查（材料 + 类型 + 重点）、诉讼文书
  （类型/当事人/请求/事实/要点）均可在案件页直接创建任务；归档案件隐藏入口。
- **R2 后端至此完成**。未做：4 类模板的生成链路 —— **2026-12-04 决定全部推迟到 R3 一并评估/实现**
  （含可由数据确定性生成的「材料清单」「证据目录」也不提前），模板目录保持显式不可用状态；
  v0.2.4 已发布。

### 8.9 v0.2.4 发布（2026-12-04）

- 版本 0.2.4（`11cc1d5`，tag 同名）；CI run `47293360314` success（约 7 分钟）。
- **Release v0.2.4 已发布**（draft→published）：DMG 53,416,578B（sha256 `b7ab8ad2…`）、
  tarball 51,875,875B、`.sig`、`latest.json`（匿名端点 version=0.2.4）。
- 验证：`hdiutil verify` VALID；`codesign --verify --deep --strict` valid on disk + satisfies DR；
  `CFBundleShortVersionString=0.2.4`；包内 `icon.icns` 与仓库同一 SHA-256（`7f5c10c2…`）。
- 覆盖内容：R2 全部（客户/联系人/咨询/转案/首页聚合/时间线/任务模板与前端入口）+ v0.2.3 的
  图标、启动占位页、单实例、双托盘修复、签名自洽。
- 待人工：安装/升级验收（v0.2.3→v0.2.4 或 v0.2.2→v0.2.4）；界面走查。

### 8.10 PoC-C 人工验证：WPS 单端全部合格（2026-12-04）

- 用户在 WPS 中逐例打开 9 个样件（case01–08、case11），确认**全部合格**：修订显示、
  接受后文本、格式保持、既有修订（case06）与批注（case07）保留均符合预期。
- **结论**：WPS 单端达标。按 2026-12-04 口径，第二端（Word 桌面 / Word 在线 / LibreOffice）
  补测通过后正式采纳；`THIRD_PARTY_COMPONENTS.md` 中 docx-editor 由"首选"改为"选定引擎"，
  状态仍为候选，待第二端补测后改"在用"。
- **R4 可先行**：引擎选型事实已定，可开始修订适配层（结构化建议 → DOCX 修订 + 批注）设计/实现；
  仅"正式采纳"结论待补测。
- 结果文档：`docs/poc/poc-c/result-docx-editor.md`（WPS 列 9/9 ✓，第二端待补测）。

### 8.11 R4 关键路径 1 第一刀：修订引擎适配层（2026-12-04）

- **`backend/redline.py`**：结构化建议 `{find, replace, reason, risk, source}` → DOCX 原生修订
  （w:ins/w:del）+ 单行批注（docx-editor 0.9.0）。规则：唯一匹配才应用；unmatched/ambiguous
  跳过并报原因；受保护文档整体拒绝；无可用修订不产出文件；原件 SHA-256 前后校验不变。
- **API**：`POST /api/reviews/{id}/redline`——缺省从审查风险映射
  （excerpt→find、suggestion→replace、risk_issue→reason、level→risk、legal_basis→source），
  支持 body `suggestions` 显式覆盖；仅 DOCX 材料；产出 `delivery.kind="redline"`（draft，
  交付列表可下载）；全不可定位返回 422 `no_redline_applied` + report。
- **前端**：合同审查面板新增「生成修订版 DOCX」按钮；交付列表展示 redline 条目并标「修订版」。
- **依赖/打包**：`requirements.txt` 增 `docx-editor==0.9.0`；CI PyInstaller 增
  `--collect-data docx_editor`（包内 `ooxml/templates/*.xml` 必需）；`DeliveryVersion.kind`
  补 `litigation_document`（既有遗漏，此前诉讼文书导出响应会校验失败）与 `redline`。
- **验证**：新增 `tests/test_redline.py` 7 项 + `tests/test_redline_api.py` 4 项；
  workbench **118/118 通过**；前端 `tsc + vite build` 通过。文档：`docs/r4/redline-adaptor.md`。
- **已知限制**：审查 `suggestion` 需为可直接替换的条款文本（上游提示词待约束；当前可用显式
  `suggestions`）；修订版尚待 Word/LibreOffice 双端渲染与接受行为回归。

### 8.12 R4 修订语义修正：风险增加 `revision`（2026-12-04）

- **问题**：审查风险只有 `suggestion`（修改方向/建议话术），首版适配层把它当替换文本，
  会产出"建议调整为…"替换原条款的错误修订。
- **修正**：风险 schema 增加 `revision`（修改后条款，必须是可直接替换的条文正文；无需改写为「无」）。
  - 适配器 `review_generator.py`：提示词新增第 4 项「修改后条款」并约束写作（不得写"建议…"式意见）；
    `parse_risks_from_body` 解析 `修改后条款：`，把「无/（无）/-/无需修改」归一为空。
  - 后端 `contract_reviews.py`：`RiskItem` 增 `revision`，本地解析副本同步；
  - `redline.suggestions_from_risks`：只使用 `excerpt + revision`，`suggestion` 不再作替换文本；
  - 前端：`RiskItem` 类型与风险卡片展示"修改后条款"。
- 审查 stub 的三条风险补 `revision`；新增单元测试断言"无 revision 不生成建议"。
- 验证：workbench 118/118 + adapter 38/38（合计 **156/156**）；前端构建待跑。
- 兼容性：旧审查版本无 `revision` → 不生成修订（可用显式 `suggestions` 覆盖），不误改原文。

### 8.13 R4 辅助界面 + 关键路径 2 回归材料（2026-12-04）

- **逐条决策（辅助界面）**：迁移 v10 新增 `review_risk_decisions`
  （review_id/version_id/risk_index 唯一，decision=accept|edit|reject，revision/reason/decided_at 留痕）。
  API：`GET /api/reviews/{id}/decisions`、`PUT /api/reviews/{id}/decisions/{risk_index}`
  （edit 必须给 revision；reject 必须给 reason；越界 404；归档 409）。
  `redline` 导出按决策执行：reject 排除、edit 用决策 revision 覆盖、accept 用风险自带 revision。
  前端风险卡片新增「接受 / 编辑 / 驳回」与决策徽标（编辑为内联文本域，驳回需填原因）。
- **关键路径 2 回归材料**：`scripts/r4/make_redline_sample.py` 生成
  `docs/r4/samples/redline-sample.docx`（普通替换 / 整段删除 / 表格单元格替换 / 页眉保持，3 条批注；
  实跑 3/3 applied）；`docs/r4/export-verification.md` 提供逐项检查表与判定规则（WPS 先行，
  LibreOffice/Word 待补）。
- **验证**：workbench **120/120** + adapter 38/38 = **158/158**；前端 `tsc + vite build` 通过。
- **待人工**：用 WPS 打开样本完成检查表；第二端（LibreOffice/Word）补测。

### 8.14 R4 文书侧与 Skill MVP 脚手架（2026-12-04）

- **结构化事实表**（迁移 v11 `case_fact_sheets`）：版本化（draft/confirmed），字段
  当事人/请求/金额/时间线/证据/管辖/争议焦点/备注；`missing_fields` 计算，
  **关键项缺失时确认返回 422 `fact_sheet_incomplete` + 缺失清单**（先询问，不补造）。
  API：`GET /api/cases/{id}/fact-sheets`（历史）、`GET .../latest`、
  `POST .../fact-sheets`（新 draft 版本）、`POST .../fact-sheets/{id}/confirm`。
- **可编辑模板库**（迁移 v12 `document_templates` + `document_template_versions`）：
  模板版本化（draft/approved），字段 body / variables（key/label/required）/ 适用条件 /
  维护人 / 审核日期；同分类同名唯一；审核后 reviewed_at 落库。
  API：`GET/POST /api/templates`、`GET /api/templates/{id}`、
  `POST /api/templates/{id}/versions`、`POST /api/templates/{id}/approve`。
- **Skill MVP 脚手架**：`skills/slp/` 三项（法律检索报告 / 事实与证据梳理 / 合同条款审查），
  每项含 SKILL.md（输入 schema、输出格式、引用格式、拒绝条件、审阅闸门）、`schema.json`、
  `examples.jsonl`（10 条脱敏合成样例：proceed / ask_missing / refuse，不含标准法律答案）。
  校验脚本：`scripts/skills/make_skill_examples.py`、`scripts/skills/validate_skills.py`（实跑 OK）。
  **未接入任务向导**：按规划须律师审阅通过后注册（当前模板注册表不含这三项 Skill）。
- **验证**：workbench **126/126**（新增 `test_r4_documents.py` 6 项：事实表缺失/确认/归一化/
  归档只读/404、模板创建/版本/审核/校验）；Skill 结构校验通过。
- **待人工**：律师审阅三项 Skill；WPS 修订样本核验；第二端验证（已决定暂缓）。

### 8.15 R4 前端补全：事实表 / 模板库 / 条款差异视图（2026-12-04）

- **事实表编辑器**（`CaseFactSheetPanel.tsx`）：加载 latest 与版本历史；当事人/金额/时间线支持
  动态增删行，请求/证据/争议焦点按行输入；保存为新 draft 版本、展示 `missing_fields`；
  缺失关键项时禁用确认（后端仍 422 兜底）；归档案件只读。
- **模板库对话框**（`TemplatesDialog.tsx`，首页「文书模板库」入口）：模板列表、创建（名称/分类/
  维护人/适用条件/正文/变量 `key|标签|必填` 每行一个）、正文预览与变量标签、新增版本、审核当前版本、
  版本历史。
- **条款级差异视图**：风险卡片新增「原文（删除线）→ 修改后（绿色）」对照；`edit` 显示决策文本，
  `reject` 置灰划线并标注不纳入修订版。
- **验证**：`tsc --noEmit` + `vite build` 通过（51 modules）；后端 126/126（本轮无后端变更）。
- **未做**：整篇文档级 diff（当前为条款级）；模板变量渲染/生成（本轮仅库管理）；界面人工走查。

### 8.16 v0.2.5 发布（2026-12-04）

- 版本 0.2.5（`5e5fa90`，tag 同名）；CI run `47311609072` success。
- **Release v0.2.5 已发布**：DMG 53,972,031B（sha256 `c7f7e9b3…`）、tarball 52,423,131B、`.sig`、
  `latest.json`（匿名端点 version=0.2.5）。
- 验证：`hdiutil verify` VALID；`codesign --verify --deep --strict` valid on disk + satisfies DR；
  `CFBundleShortVersionString=0.2.5`。
- **打包关键项核验**：`pyi-archive_viewer` 确认 onefile 内含
  `docx_editor/ooxml/templates/{comments,commentsExtended,commentsExtensible,…}.xml`；
  从 DMG 提取的 `slp-workbench` 二进制真机启动成功（`/api/readiness` 4/4），
  证明 `docx-editor` 模块导入与数据收集均生效。
- 覆盖内容：R4 全部（修订适配层/风险决策/条款差异视图/结构化事实表/模板库）+ R2 全部。
- 待人工：桌面版跑「审查→决策→生成修订版 DOCX」；WPS 核验 `redline-sample.docx`；
  律师审阅三项 Skill；第二端验证继续暂缓。

### 8.17 R3 第一刀：四类模板生成链路（确定性导出，2026-12-04）

- **模板转为可用**（`templates.py`）：consultation-summary / material-inventory /
  fact-timeline / evidence-catalog 标记 `task_type="export"`、`available=True`；
  `/api/task-templates` 创建端点对 export 类型返回 422 `template_is_export`
  （引导到专用导出端点）。
- **确定性导出**（`template_exports.py`，docx 由 python-docx 生成）：
  - 材料清单：materials 表（名称/格式/大小/解析状态/上传时间）
  - 证据目录：evidence_items 按 group_name 分组，**证明目的列留空由律师填写**
  - 事实时间线：需**已确认**的结构化事实表；含争议焦点与备注
  - 咨询摘要：案件关联咨询记录（标题/状态/登记时间/摘要）
- **API**：`POST /api/cases/{case_id}/template-exports/{template_id}` → 201 `DeliveryVersion`
  （`kind="template_export"`，可下载；归档 409；不适用 422 带原因）。
- **前端**：模板卡片对 export 类型显示「生成 DOCX」，点击直接生成并提示；
  交付列表/时间线可见。
- **验证**：新增 `test_template_exports.py` 5 项；模板测试更新；workbench **131/131**；
  前端 `tsc + vite build` 通过。
- **R3 剩余**：PoC-A（china-law-mcp 引用核验）、PoC-B（Docling 解析 A/B）、
  端到端/合约测试基建；Skill 律师审阅。

### 8.18 R3 剩余基建：E2E + PoC-A/B 评估框架（2026-12-04）

- **端到端契约测试**：新增 `pytest.ini` 标记 `e2e`；`apps/workbench/tests/e2e/test_live_services.py`
  只读校验真实服务契约（law-search 的 `data.vector_store_modified_at` 且不泄露路径、
  judgment `docs_total>60M`、session 无 `db_path`、LM Studio 可达）。
  默认跳过，`SLP_E2E=1 pytest apps/workbench/tests/e2e -m e2e` 启用；**本机实跑 4/4 通过**。
- **PoC-B 评估框架**：`scripts/poc_b/make_samples.py` 生成 5 个合成样本
  （文本/表格/双栏/150dpi 噪声扫描+印章/低质量扫描）+ ground truth；
  `scripts/poc_b/evaluate.py` 支持 `builtin`（现有 pypdfium2+OCR）与 `docling`（未安装，明确退出提示）。
  指标：段落覆盖率 / CER / 表格单元格命中。**内置基线**：正常样本覆盖 1.0；
  表格命中 1.0（CER 0.276 因线性化）；**低质量扫描覆盖 0.0、CER 1.0（真实缺口）**。
  计划与达标线：`docs/poc/poc-b/test-plan.md`；基线：`docs/poc/poc-b/result-builtin.md`。
- **PoC-A 评估框架**：`docs/poc/poc-a/dataset.schema.json`（valid/invalid/amended/unknown +
  label_status）、`scripts/poc_a/evaluate.py`（precision/关键有效性错误/unknown 覆盖率，
  未达标 exit 1）、10 条格式示例（`samples.template.jsonl`，全部 `todo`，**0 条已标注**）。
  计划：`docs/poc/poc-a/test-plan.md`。**阻塞**：china-law-mcp 未安装、真实 200 条样本与律师标注未开始；
  在条件满足前不得宣称 PoC-A 通过。
- **R3 状态**：模板链路、E2E 基建、PoC-A/B 评估框架完成；PoC-A/B 的**结论**分别阻塞于
  外部依赖与真实标注数据；Skill 三项待律师审阅。

### 8.19 PoC-B 首轮 A/B：Docling 2.156.0（2026-12-04）

- **环境**：docling 2.156.0（MIT）安装于开发 venv（镜像加速）；其依赖把 torch 2.13→2.15、
  transformers 4.46→5.25。**未改生产 requirements / 分发包**；THIRD_PARTY 已登记（§3）。
- **首轮配置**：`POCB_DOCLING_TABLE=0`——`docling-models`（TableFormer）下载在 HF Xet 上受阻
  （67MB 后停滞），表格结构未参与评估；表格结论待补模型复测。
- **结果（合成样本，`result-docling.md`）**：
  - text-basic / scan-noisy：覆盖 1.0、CER 0.0（与内置持平）
  - two-column：覆盖 1.0、CER 0.186（内置 0.157，略差）
  - **scan-low-quality：CER 1.0 → 0.259（明显改善），但段落覆盖仍 0.0**
  - table-basic：0.833/1.879（未启表格结构，不可比）
- **暂定结论**：Docling 仅在低质量扫描上有实质 OCR 改善，尚不足以替换/默认接入；
  只作为疑难格式可选 adapter，不进主分发包。下一步：补齐 TableFormer 后复测表格 +
  真实脱敏扫描件轮；PoC-A 仍需 china-law-mcp 包源确认与 200 条真实标注。
- **开发环境注意**：docling 安装把 huggingface-hub 升到 2.5.0，`pip check` 报
  `datasets 5.0.1`（Required-by: FlagEmbedding）与其版本约束冲突；项目代码不 import
  datasets，测试与应用不受影响，属开发 venv 副作用（不进生产依赖）。

### 8.20 R3 收尾：TableFormer 补齐 / 真实样本接口 / PoC-A 校验器（2026-12-04）

- **TableFormer 补齐并复测**：绕过 HF Xet 停滞，经 hf-mirror 直下
  `tableformer_accurate.safetensors`（203MB）+ `docling-tools` 拉 RapidOCR 中文模型；
  模型放在 `~/.cache/docling-artifacts`（layout-heron / tableformer / RapidOCR），
  评估器新增 `POCB_DOCLING_ARTIFACTS`。
  - 结果：table-basic Docling 0.833/1.259/命中 0.833 vs 内置 1.000/0.276/命中 1.000
    （**内置更优**）；text/scan-noisy 持平；two-column 内置略优；
    低质量扫描 CER 1.0→0.259 但覆盖 0。
  - **结论：Docling 暂不接入**（不替换默认解析，也不作为默认 adapter），
    等真实脱敏样本轮再评估低质量扫描价值。
- **真实样本轮接口**：`scripts/poc_b/evaluate_real.py` + `docs/poc/poc-b/real-samples/README.md`
  （manifest 格式、≥50 份、脱敏要求）；目录内容已 gitignore。
  **阻塞**：需律师提供脱敏真实扫描件/表格（不得由开发方伪造）。
- **PoC-A 依赖解决与校验器**：`@ansvar/chinese-law-mcp@3.0.0`（Apache-2.0）装于
  `~/.cache/china-law-mcp`；新增 `scripts/poc_a/china_law_verifier.py`（stdio MCP →
  verifier.jsonl）。10 条模板样例实测：7 valid / 1 invalid / 2 amended / 0 unknown。
  **服务库龄警告约 281 天**（时效风险，必须记录）。
  **仍缺**：≥200 条真实引用与律师标注；`evaluate.py` 在 0 标注下按设计 FAIL，
  不得据此宣称 PoC-A 通过。
- **R3 收尾状态**：代码/评估链路全部完成；PoC-A/B 的**结论**等待真实数据与律师参与。
