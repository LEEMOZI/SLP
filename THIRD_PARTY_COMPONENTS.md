# 第三方组件清单（THIRD_PARTY_COMPONENTS）

> 2026-12-12 更新（新增 LangGraph / checkpoint / aiosqlite）。用途：外部组件引入前的合规前置（R0）、SBOM 生成与发布审计输入。
> 状态：`在用`=已进入代码/构建；`候选`=PoC 评估，未接入产品；`仅参考`=只读文档。
> 版本以本仓库锁定文件与已装环境为准；标 `待核实` 的许可证必须在引入前复核上游 `LICENSE`。

## 1. 运行时与框架（在用）

| 组件 | 版本/声明 | 许可证 | 用途 | 义务与风险 |
|---|---|---|---|---|
| Tauri | 2.x（`Cargo.toml` `tauri = "2"`） | MIT OR Apache-2.0 | 桌面壳 | 保留版权与许可证声明 |
| tauri-plugin-updater | 2 | MIT OR Apache-2.0 | 自动更新 | 更新签名校验必须在发布链路启用 |
| tauri-plugin-dialog / fs / window-state | 2 | MIT OR Apache-2.0 | 文件对话框、文件访问、窗口状态 | fs 插件能力按需授权 |
| React / React DOM | 19.2 | MIT | 前端 UI | 保留版权声明 |
| Vite | 7.2 | MIT | 构建 | 仅构建期 |
| TypeScript | 5.9.3 | Apache-2.0 | 类型检查 | 仅构建期 |
| FastAPI | 0.163.1 | MIT | 后端 API | — |
| Uvicorn | 0.52.1 | BSD-3-Clause | ASGI 服务器 | — |
| HTTPX | 0.28.1 | BSD-3-Clause | HTTP 客户端 | — |
| python-multipart | 0.0.20 | Apache-2.0 | 上传表单解析 | — |
| pypdfium2 | 5.15.2 | Apache-2.0（PDFium 内核 BSD-3） | PDF 文本提取 + 扫描页渲染（OCR 前处理） | **已替代 PyMuPDF**（R1 P0 决策 2026-11-25，方案 C） |
| PyMuPDF (`fitz`) | 1.28.0 | **AGPL-3.0 或 Artifex 商业许可（双许可）** | **仅开发/测试**：tests 生成 PDF 样件 | ⚠️ **禁止进入任何分发包**（PyInstaller/DMG/requirements 生产段均不得含 fitz）；生产代码已改用 pypdfium2 |
| python-docx | 1.2.0 | MIT | DOCX 读写 | 不支持原生 Track Changes 生成，PoC 需 lxml 直接补 OOXML |
| docx-editor | 0.9.0（PyPI，依赖 defusedxml 0.7.1/PSFL） | MIT（已核实 2026-11-27，GitHub License API） | R4 修订适配层：结构化建议 → DOCX 原生修订 + 批注 | 2026-12-04 进入生产依赖（requirements + PyInstaller `--collect-data docx_editor`）；正式采纳待第二端人工验证 |
| zstandard | 0.25.0 | BSD-3-Clause | 全文压缩 | — |
| ChromaDB | 1.5.9 | Apache-2.0 | 向量检索 | 依赖树另做 SBOM |
| LangGraph | 0.6.11 | MIT | Agent 工作流编排 / checkpoint / 中断恢复 | 2026-12-12 新增；随包携带 `langgraph-checkpoint`、`langgraph-sdk`（MIT） |
| langgraph-checkpoint-sqlite | 2.0.11 | MIT | LangGraph SQLite checkpoint | 依赖 `aiosqlite` |
| aiosqlite | 0.21.0 | MIT | 异步 SQLite | **必须锁 `<0.22`**：0.22 移除 `Connection.is_alive()`，会破坏 `AsyncSqliteSaver.setup()` |
| pytest | 8.4 | MIT | 测试 | 仅开发期 |

## 2. 外部服务与数据集（合同/条款约束，非代码许可）

| 组件 | 性质 | 约束 | 负责人 |
|---|---|---|---|
| LM Studio + 本地模型（Qwen 系列） | 专有 EULA + 模型各自许可 | 仅本机推理；模型权重许可随版本复核 | 项目团队 |
| DeepSeek API | 商业服务条款 | 案件内容外发需客户同意；密钥仅环境变量 | 项目团队 |
| 北大法宝 pkulaw MCP（5 服务） | 商业订阅 | 不得转售/再分发检索结果；配额监控；令牌不得入仓 | 项目团队 |
| 威科先行 wk-mcp | 商业订阅 | 同上 | 项目团队 |
| `@ansvar/chinese-law-mcp` 数据集 | Apache-2.0（注册表声明） | 保留 NOTICE；数据时效性不由许可保证 | 项目团队 |
| 裁判文书库（426.5 GB） | 来源合规待确认 | 仅本地检索，不对外提供批量导出；对外交付需脱敏与来源标注 | 项目团队 |

## 3. PoC 候选（未引入，评估中）

| 组件 | 版本/commit | 许可证 | 用途 | 引入前提 |
|---|---|---|---|---|
| docx-trackdiff | 待定（备选，未启用） | 待核实 | Track Changes 差异引擎 | docx-editor 已选定并进入 R4；本项仅在第二端验证不达标时评估 |
| docx-revisions | 待定（备选） | 待核实 | 同上 | 同上 |
| china-law-mcp | 3.0.0（仅 PoC 本机：`~/.cache/china-law-mcp`，未进生产/仓库） | Apache-2.0（npm 元数据核实 2026-12-04） | 引用核验第二校验器（PoC-A） | 数据库 62,981 条文；**服务自带库龄警告约 281 天**（时效风险须记录）；≥200 条真实标注样本未开始 |
| Docling | 2.156.0（仅 PoC 开发环境；含 docling-core 2.109.0 / docling-ibm-models 4.0.5） | MIT（pip 元数据核实 2026-12-04）；依赖 transformers 5.25.1（Apache-2.0）、torch 2.15.0 | 疑难格式解析 adapter（PoC-B 评估中） | **仅装在开发 venv，未进生产 requirements/分发包**；TableFormer 已补齐并复测（表格命中 0.833 vs 内置 1.000）；低质量扫描 CER 1.0→0.259 但覆盖仍 0；**暂不接入** |
| MarkItDown | 待定 | MIT（待核实） | 轻型格式兜底 | 暂缓；仅 Docling 不适用时评估 |
| docxcompose | 待定 | 待核实 | DOCX 内容拼接 | 暂缓；先评估自研拼接成本 |
| docxtpl | 待定 | 待核实 | 模板渲染 | 暂缓；模板库阶段再评估 |
| Legal-Skills-Chinese | 待定 | CC BY-NC-ND 4.0 | 仅能力分类参考 | **禁止**复制/修改/商用分发；不进入产品包 |
| docassemble / AssemblyLine | 待定 | MIT（待核实） | 访谈式文书向导思路 | 暂缓；不整体引入 |

## 4. 合规发现（按严重度）

1. **P0 — PyMuPDF AGPL：已决策并实施（2026-11-25，方案 C 替换）**：生产代码 PDF 引擎改为 `pypdfium2`（Apache-2.0/BSD），
   `parser.py` 与 `ocr_service.py` 完成改写；A/B 验证文本提取与 fitz 逐字符一致、150dpi 渲染 + RapidOCR 全链路通过；
   加密/损坏 PDF 错误映射保持原有语义。PyMuPDF 降级为**仅开发/测试依赖**（生成样件），严禁进入分发包；
   `build.sh` 的 hidden-import 已改为 `pypdfium2`。遗留：真实律师扫描件大样本回归并入 R3 PoC-B 一并执行。
2. **P1 — 缺少 SBOM**：发布物应附 `pip`/`npm`/`cargo` 依赖清单与许可证汇总，CI 自动生成并随 Release 上传。
3. **P1 — 商业数据源条款未落档**：pkulaw/wk 的再分发与留存限制需形成书面检查项，进入发布检查表。
4. **P2 — 本文件历史版本含虚构条目**（如不存在的 "Office Parser v1.0"、错误的 React 18.2/Chroma 0.4.15 版本号），已按实际清单重写。合规文件不得凭记忆填写。

## 5. 更新规则

- 新增任何第三方组件（含 MCP 服务、模型、数据集）→ 先在本文件登记 → 再进 PoC。
- 登记必须含：名称、来源 URL、版本/commit、许可证、数据来源条款、用途、负责人、复核日期。
- 每季度复核一次；许可证变更（如 MIT→BSL）立即复评。
- CI：`pip-audit` / `npm audit` / `cargo deny` 任一高危未处置即阻断发布（R1 后续项）。
