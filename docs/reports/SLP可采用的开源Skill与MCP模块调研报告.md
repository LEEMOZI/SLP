# SLP 可采用的开源 Skill、MCP 与功能模块调研报告

调研日期：2026-11-19  
对象：`/Users/simon/Documents/1-SLP/` 当前项目；以 Mac 本地单律师/小团队、案件数据本地优先为前提。  
目的：梳理可免费使用、可集成或值得借鉴的开源能力，给出与现有 SLP 的匹配度、限制和试用顺序。

## 一、结论先行

SLP 已经有法规/案例检索 MCP、自有材料解析与 OCR、案件工作台、任务管理、摘要/合同审查/诉讼文书生成和导出交付。最值得增加的不是再装一套通用法律聊天或 RAG，而是补齐当前产品的“工作成果质量与文档操作层”：

1. **优先试用 `docx-editor`**：为 SLP 合同审查补上 Word 原生修订痕迹和批注能力，契合项目路线中“逐条审阅、接受/拒绝、保留修订”的缺口。
2. **对照试用 `china-law-mcp`，以评测决定是否整合**：它提供本地法条搜索和法条引用核验，许可证为 MIT，宣称无需 API Key、可离线运行；但数据集覆盖范围与 SLP 已有法规库不同，必须对照官方来源抽样验证，不应未经测试就替换现有检索。
3. **Docling 仅做解析能力基准，不直接替换现有 Parser**：它支持多格式、复杂 PDF 布局和 OCR，MIT 许可；但 SLP 已有解析、页码/段落定位和覆盖率模型，直接换引擎可能破坏已有定位契约，适合并行对比疑难文件。
4. **通用 MCP 以最小权限接入**：Filesystem MCP 可为外部助手提供限定目录的文件操作，MIT 许可；官方 MCP 仓库也有 Fetch、Git、Memory 等服务，但这些通用能力不是法律业务质量本身，且 Filesystem 的写权限对案件文件有实际风险。
5. **Skill 先作为流程模板参考**：可借鉴 `china-law-mcp` 的 Skill 和 Legal-Skills-Chinese 的能力分类来整理 SLP 自有技能。但 Legal-Skills-Chinese 采用 CC BY-NC-ND 4.0，明确禁止商业用途和分发修改版，不应直接复制、修改后打包或作为 SLP 商用产品内容。

未发现一款可以安全“整套装入”SLP 并替代现有系统的免费开源法律工作平台。合理策略是按组件试用、做接口适配和质量验证，保留 SLP 已有的案件数据模型、任务系统、证据/引用追溯和桌面 APP。

## 二、评估原则

本报告使用以下标准评估候选：

- **功能补位**：是否填补 SLP 实际缺口，还是和现有模块重复。
- **集成成本**：是否可通过 Python 包、HTTP API、MCP stdio 或独立进程接入；是否要重写前端/数据层。
- **法律工作可靠性**：能否回到原文和权威来源，是否记录版本/定位/依据。
- **本地与隐私**：是否可以本地运行，是否默认把案件文件发送到外部服务。
- **许可证与数据权利**：代码许可是否允许集成/商业使用；数据来源/模型权重是否另有条款。
- **维护和安全**：近期更新、测试、漏洞记录、依赖范围与权限边界。

“代码开源免费”不等于“数据可免费商用”，也不等于“外部 API 服务永久免费”。公开法律数据及商业数据库仍应单独核实来源和使用条款。

## 三、推荐候选清单

| 优先级 | 项目/能力 | 许可/免费条件 | 与 SLP 的关系 | 建议 |
|---|---|---|---|---|
| P1 | [docx-editor](https://github.com/pablospe/docx-editor) | GitHub 标示 MIT；本地 Python 库，无需 Microsoft Word | 补合同审查/文书修改的 Word 修订、批注、接受/拒绝功能 | 建立隔离试验分支，用脱敏合同样本评估格式保真后集成 |
| P1 | [china-law-mcp](https://github.com/THUboran/china-law-mcp) | MIT；仓库宣称本地离线、免 API Key；法律文本数据需分别核实来源条款 | 与 SLP 法规检索有重叠，新增法条原文查询及引用存在性校验 | 作为独立 MCP 灰度接入；比对 SLP 与官方法库，合格后只吸收工具/数据或保留作第二校验器 |
| P1 | [docx-trackdiff](https://github.com/stephenlzc/docx-trackdiff) / [docx-revisions](https://github.com/balalofernandez/docx-revisions) | 必须在采用前核实仓库实际 LICENSE、依赖及版本；公开资料展示 Word 修订输出/管理能力 | 与 docx-editor 属同一功能候选，避免重复引擎 | 做小型 DOCX 兼容性对照，不要同时引入多个修订引擎 |
| P2 | [Docling](https://github.com/docling-project/docling) | MIT；本地运行，支持 OCR；可单独安装 | 现有 Parser 的疑难 PDF、表格/版面结构增强候选 | 建立基准集比较页码、段落、表格、扫描件质量和内存，不直接替换 |
| P2 | [MarkItDown](https://github.com/microsoft/markitdown) | 开源项目；集成前需核实主仓库 LICENSE 和插件依赖许可 | Office/PDF/邮件等转 Markdown 的轻型辅助通道 | 只作为非法律结构化内容的预览/兜底转换，不作为唯一解析器或引用定位依据 |
| P2 | [docassemble](https://github.com/jhpyle/docassemble) / [AssemblyLine](https://github.com/SuffolkLITLab/AssemblyLine-docs) | docassemble 核心 MIT；部署及依赖许可另审；免费开源但自托管有运维成本 | 结构化访谈、模板文书装配，可借鉴其问答收集字段方式 | 暂不整体引入；抽取“诉状/法律函件事实收集向导”模式，集成到 SLP 案件工作区 |
| P2 | [Official Filesystem MCP](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem) | MIT；本地 MCP 服务 | SLP 已有文件系统接入配置/工具，需要检查当前实际目录与权限是否满足 | 仅授权只读案件材料暂存区；原件、密钥、交付目录默认不可写/不可见 |
| P2 | [Official Fetch MCP](https://github.com/modelcontextprotocol/servers/tree/main/src/fetch) | 官方参考 MCP 服务；采用前核对当前仓库状态和 LICENSE | 可给外部助手抓取公开网页/法律来源，和 SLP `search_external` 有重叠 | 不接触内网；限制域名、大小、重定向、超时，保留来源 URL/抓取时间 |
| P3 | [Caselaw MCP](https://github.com/agentic-governance/caselaw-mcp) | MIT 源码；其各数据源的条款各自适用；偏外国法域 | SLP 已有 1985–2021 年裁判文书库，重复度高且中国法覆盖不足 | 不建议接入中国案件检索；可用于跨境/外国法研究的候选评估 |
| 参考 | [Legal-Skills-Chinese](https://github.com/THUYRan/Legal-Skills-Chinese) | CC BY-NC-ND 4.0：署名、非商业、禁止分发修改版 | 技能分类涉及法规检索、案例检索、研究报告、法效核验等，可启发 SLP 自建 Skill | 仅阅读参考能力分类和工作流思想；不要复制、修改或商业打包其内容 |
| 参考 | [contract-playbook-ai](https://github.com/yuch85/contract-playbook-ai) | README 描述 Gemini API 客户端应用；当前仓库许可和依赖须单独审查，不能把代码开源状态视为许可已确认 | 具备 playbook、风险分级和 DOCX 修订 UI 的原型 | 参考数据模型和交互；暂不直接并入，尤其不能把密钥放进前端或让合同默认上传云端 |

### 3.1 Skill 候选与注意事项

Skill 主要是可复用的任务说明、模板和脚本，不是自动获得法律数据库或模型服务。对 SLP 最有价值的是把重复法律工作做成经过律师确认的内部方法：

- 客户咨询信息采集与转案件清单；
- 法律问题拆解、检索式设计、法规效力核验；
- 案例对比表、裁判观点归纳与差异检查；
- 合同审查 playbook（立场、风险等级、建议条款）；
- 案件材料事实/证据时间线整理；
- 起诉状、答辩状、律师函、法律意见等文书字段检查。

建议 SLP 自建 `skills/` 目录，每项 Skill 保存 YAML 元信息、适用条件、输入字段、禁止事项、输出 schema、引用要求、人工确认点、样例和测试用例。先采用纯文本说明与本地脚本；避免 Skill 偷偷调用 shell、任意文件路径或外部 API。

Legal-Skills-Chinese 的项目说明写明 CC BY-NC-ND 4.0，禁止商业用途、禁止分发修改版本；因此不属于 SLP 可直接免费商用/再分发的内容。参考它的能力目录后，应由 SLP 自行按官方法律资料和律师实务重新撰写 Skill。[许可说明](https://github.com/THUYRan/Legal-Skills-Chinese)

## 四、重点候选分析

### 4.1 `china-law-mcp`：最值得做短周期对照测试

项目 README 宣称本地法条库包含 378 部法律、23,995 条现行法条，提供自然语言搜索、法条原文获取、目录、单条引用核验及文本批量引用核验；通过 `uvx` 或 pip 启动，免注册、免 API Key。仓库标示 MIT，并注明条文数据来自公开渠道整理，需遵守其来源条款。[项目说明与许可](https://github.com/THUboran/china-law-mcp)

**与 SLP 的增量价值**：增加可独立运行的法条引用检查，适合在摘要、合同审查和诉讼文书生成后做第二路引用核验；其 MCP 可作为受控工具添加到 DSH/Cherry Studio，也可由 SLP Gateway 通过 stdio 子进程调用。

**风险与不足**：其“现行”标签必须验证截止日期和效力来源；法规数据覆盖面可能小于 SLP 当前法规库；简单的法名/条号存在性核验不能证明法条当前有效、适用于案件或模型的解释正确；其公开仓库规模/维护时间不足以替代权威更新机制。

**建议 PoC**：抽取至少 200 条 SLP 真实检索/引用样本，覆盖有效、废止、修订、司法解释、地方规定、相似法名、中文数字条号、错误引文；以权威来源人工核对，比较 SLP 和该 MCP 的召回、精确率、更新时间和原文一致性。达标后优先集成“引用存在性校验”，而非替换 SLP 主检索。

### 4.2 DOCX 修订与批注：对律师工作最直接的功能补位

`docx-editor` 是 Python 库，支持 Word Track Changes、插入/删除/替换、段落重写、批注与接受/拒绝修订；项目说明提到可处理跨 XML 节点文本，且对受保护文档选择拒绝编辑，而非静默改写。[docx-editor README](https://github.com/pablospe/docx-editor/)

这与 SLP 当前合同审查、手工保存版本和 DOCX 导出形成直接衔接：生成器返回结构化建议 `{原文定位, 修改前, 修改后, 理由, 风险, 来源}`，确定性适配层再将建议转换成 DOCX 修订和批注。模型只负责“建议什么”，代码负责“如何安全修改文档”。

**接入边界**：以副本编辑，不改写上传原件；每次修订关联审查版本与用户操作；先支持段落级匹配，无法唯一定位时要求人工选择；导出后用 Word/LibreOffice 双端打开验证修订显示、接受/拒绝和格式保留。复杂表格、页眉页脚、批注互操作和密码保护文档需列为限制并测试。

### 4.3 Docling：增强解析的候选，不应直接整体替换

Docling 提供多格式解析、复杂 PDF 布局/阅读顺序/表格处理、OCR、本地执行和 MCP 集成，项目标示 MIT。[Docling 项目](https://github.com/docling-project/docling)

SLP 已有 PDF/DOCX/TXT/Markdown 解析、OCR 页数/文本上限、材料解析版本、段落定位和部分成功状态。替换 Parser 会影响任务契约和来源定位。更安全的做法是把 Docling 放入可选 parser adapter，对疑难 PDF/表格扫描件做同文档 A/B 比较；只有解析质量提升明显且许可证、模型权重、内存占用和打包体积均达标，再将其用于特定格式。

### 4.4 官方 MCP 文件工具：可用但当前重复，需要收紧权限

官方 Filesystem MCP 支持配置授权目录，并可通过只读挂载限制写入；当前主仓库持续发布版本，也发布过路径校验和符号链接防护更新。[Filesystem MCP README](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem)、[官方发布记录](https://github.com/modelcontextprotocol/servers/releases)

SLP 的 MCP 注册表已经配置 filesystem 工具。应先核实当前客户端实际挂载的目录及挂载权限，优先“只读材料副本/模板区”，不要授权整个 `1-SLP`、用户 Documents、`.secrets`、数据库文件或交付目录。如果用于输出，改用 SLP 自己的案件/交付 API，避免通用文件工具绕开案件权限和审计。

官方 MCP 服务器集合已将部分服务器移入 archived 仓库；应按单个子项目确认维护和版本，而不是把旧列表中的 GitHub、Postgres 等都当成仍受维护的官方包。[当前集合说明](https://github.com/modelcontextprotocol/servers)、[已归档仓库](https://github.com/modelcontextprotocol/servers-archived)

## 五、功能模块地图：哪些“拿来用”，哪些自己做

| SLP 功能 | 可采用/参考模块 | 自研或适配责任 |
|---|---|---|
| 客户咨询与案件立项 | docassemble 的访谈式表单思路 | 客户/案件模型、咨询到案件转换、利益冲突检查、案件时间线 |
| 法规检索与引用核验 | china-law-mcp 作为第二校验器；现有法律库继续主用 | 权威更新、效力日期、法条版本、来源链、冲突处理 |
| 案例检索 | 继续使用现有 judgment-search；Caselaw MCP 只考虑外法域 | 中国裁判文书数据完整性、检索评测、案例引用/原文回链 |
| 材料解析 | Docling/MarkItDown 作为对照/格式 adapter | 统一定位 schema、原件哈希、OCR 质量、敏感数据边界、业务错误恢复 |
| 合同审查/修改 | docx-editor 先做修订引擎 PoC；contract-playbook-ai 看 UI/数据模型 | SLP playbook、审查标准、风险判断、定位映射、律师决策和历史版本 |
| 法律文书生成 | docassemble 模板/访谈理念；`python-docx` 等成熟库 | 法律文书规则、字段校验、来源核验、版式模板与确认状态 |
| 助手连接能力 | 官方 MCP Filesystem/Fetch/现有 SLP MCP | 身份权限、工具清单、案件上下文注入、审计和审批门 |
| 工作流技能 | china-law-mcp Skill 格式/自建 Skill | 由律师审核的 SLP 专有工作方法、测试集、版本和适用边界 |

## 六、明确不建议直接引入的内容

1. **不引入第二套完整案件管理系统**：会造成客户、案件、任务和文件重复；现有 SLP Workbench 已经有同类对象。
2. **不同时引入多个 DOCX 修订引擎**：先比较 `docx-editor` 与一个轻量备选，选定后统一内部修订操作 schema。
3. **不把通用 MCP 当权限系统**：Filesystem MCP 的目录白名单只能限制路径，不等于客户/案件成员授权、审计和审批。
4. **不直接接入未经评测的法律数据集**：尤其不能把公开整理数据的“现行”标签直接作为法律效力事实。
5. **不将需要云端 API 的样例应用直接嵌入桌面端**：`contract-playbook-ai` README 使用 Gemini API key；若照其客户端架构，密钥可能暴露在桌面/浏览器包中，需将生成移到后端并服从案件数据策略。[项目 README](https://github.com/yuch85/contract-playbook-ai)
6. **不复制 CC BY-NC-ND 的中文法律 Skill 内容用于产品分发**：应重新编写并保留自己的来源与审阅记录。

## 七、建议接入顺序与可执行 PoC

### 第 0 步：开源合规盘点（1–2 天）

- 为候选建立 `THIRD_PARTY_COMPONENTS.md`：名称、来源 URL、版本/commit、主许可证、数据/模型/依赖许可、用途、改动、更新负责人。
- 检查所有传递依赖和模型权重；桌面发布包生成 SBOM，保留许可证文本和 NOTICE。
- 删除或替换 SLP 配置中的硬编码真实令牌后再接入新的 MCP/服务。

### 第 1 步：`docx-editor` 隔离 PoC（3–5 天）

测试集至少包括：普通段落、编号条款、表格、跨 run 文本、页眉页脚、批注、现有修订、受保护文档、中文字体与特殊编号。输出检查：原件哈希不变、修订可接受/拒绝、原排版保持、无法匹配时有错误而非误改。PoC 只生成到临时案件副本，不接真实客户合同。

### 第 2 步：`china-law-mcp` 引用核验对照（3–5 天）

通过标准建议：对照人工标注样本，条号存在性核验 precision ≥ 99%，关键有效性错误为 0；对不覆盖/不确定内容明确返回 unknown；运行时离线、版本和数据更新时间可查。未达标时只将其作为辅助提示，不能阻断/确认正式法律成果。

### 第 3 步：Docling 解析 A/B（1 周）

使用脱敏 PDF/DOCX 样本，包括扫描合同、表格、双栏、印章、低质量扫描和长文档；对比段落定位正确率、表格保真、OCR 字符错误率、失败率、峰值内存、处理时间、打包体积。重点检验能否映射到 SLP 已有 `MaterialSegment` 和 locator schema。

### 第 4 步：MCP 权限清单（1–2 天）

- 给每个 MCP 工具标记只读/写入/外部网络、可访问数据范围、是否需要人工确认。
- Filesystem MCP 改为只读且限定到专用暂存目录；Fetch MCP 限制公开域名和响应大小。
- 移除无人维护、重复或带硬编码凭据的条目；每季度复核服务版本和 token。

### 第 5 步：自有 Skill MVP（1 周）

先做三项内部 Skill：法律检索报告、案件材料事实/证据梳理、合同条款审查。每项包含标准输入、工作步骤、引用格式、拒绝/澄清条件、结果 schema 和 10–20 个脱敏样例。Skill 不直接写入正式文书，不调用未批准工具；先由律师试用和标注，再用于 APP 任务向导。

## 八、推荐决策表

| 决策 | 建议 |
|---|---|
| 立即加入新法律 MCP 吗？ | 可以先测试 `china-law-mcp`，作为第二核验器，不替换 SLP 法规主库 |
| 立即把外部 Skills 全量复制进 SLP 吗？ | 不可以；许可证限制明显，且流程质量需要律师审阅。自建并保留来源清单 |
| 合同修改能力优先引什么？ | 先测 `docx-editor` 的修订/批注，再设计 SLP 自己的结构化建议到 DOCX 适配层 |
| 解析引擎要不要换？ | 暂不换；以 Docling 对困难文件做 A/B，满足定位和资源指标再局部采用 |
| Filesystem MCP 是否扩权限？ | 不扩；先核实并收紧现有目录到只读暂存区，所有正式写入经过 SLP API |
| 是否接入外国案例 MCP？ | 只有确定存在跨境/外国法业务时才评估，不用于中国法案例检索 |

## 九、来源与许可核对链接

- 中国法律 MCP（项目说明、工具、MIT、数据来源声明）：[THUboran/china-law-mcp](https://github.com/THUboran/china-law-mcp)
- Word 修订和批注库（MIT）：[pablospe/docx-editor](https://github.com/pablospe/docx-editor)
- Docling（MIT、多格式解析、OCR、本地执行）：[docling-project/docling](https://github.com/docling-project/docling)
- MarkItDown（Microsoft Office/PDF 转换工具）：[microsoft/markitdown](https://github.com/microsoft/markitdown)
- docassemble 文档与 MIT 许可说明：[官方文档](https://docassemble.org/docs)、[许可证](https://docassemble.org/docs/license.html)
- AssemblyLine 文书访谈工具：[SuffolkLITLab/AssemblyLine-docs](https://github.com/SuffolkLITLab/AssemblyLine-docs)
- Legal-Skills-Chinese（CC BY-NC-ND 4.0）：[项目仓库](https://github.com/THUYRan/Legal-Skills-Chinese)
- 官方 Filesystem MCP：[README](https://github.com/modelcontextprotocol/servers/tree/main/src/filesystem)、[发布记录](https://github.com/modelcontextprotocol/servers/releases)
- Caselaw MCP（MIT 源码，数据源条款各自适用）：[agentic-governance/caselaw-mcp](https://github.com/agentic-governance/caselaw-mcp)
- 合同 Playbook 原型：[yuch85/contract-playbook-ai](https://github.com/yuch85/contract-playbook-ai)
- MCP 风险边界参考：MCP 是连接协议，不会自动提供法律上下文、案件权限和审计；需由 SLP 能力层实现这些控制。[行业说明](https://www.techradar.com/pro/from-connection-to-context-dispelling-the-legal-industrys-biggest-myths-about-mcp)

## 十、调研限制

本次根据公开仓库 README、许可页面、官方文档和发布信息筛选，没有在 SLP 环境实际安装或对真实案件数据运行候选模块。仓库 star 数和近期提交不能证明适合法律生产环境；每个版本仍需审查依赖、漏洞、数据来源、模型许可、打包体积和文档兼容性。报告中的“可采用”指值得进入隔离 PoC，不代表已经完成安全或法律合规审批。

