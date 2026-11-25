# MCP 权限清单

> 依据 `MCP/harness/mcp_registry.json` 实际注册内容整理（12 个服务，2026-11-19 核对）。
> 本文件是 R1 的**台账**：标注每个工具的读写/外网属性与确认要求。
> **当前状态：标注完成，代码级限制尚未实现。** Filesystem 仍暴露写工具（R1 待收紧），
> `law-search` / `law-search-cloud` 的 `ingest_rebuild` 仍可执行破坏性重建。

## 1. 权限分类

| 标记 | 含义 | 默认策略 |
|---|---|---|
| R | 只读检索/计算 | 无需确认，自动执行 |
| W | 写入本地文件或数据库 | 需确认；写入范围限于案件工作区或专用暂存区 |
| D | 破坏性/重建（覆盖、删除、重建索引） | 强制二次确认；默认不暴露给模型自动调用 |
| N | 访问外部网络或商业接口 | 需确认；记录调用与计费；不外传案件正文 |
| S | 含密钥/凭据请求头 | 禁止入仓；仅从环境变量或密钥文件注入 |

## 2. 服务与工具

### filesystem（stdio，npx）
暴露目录：`/Users/simon/Documents/1-Work`（与 review_contract 白名单一致）

| 工具 | 级别 | 说明 |
|---|---|---|
| read_file / read_multiple_files | R | 读工作区文件 |
| list_directory / directory_tree / search_files / get_file_info / list_allowed_directories | R | 目录与元数据 |
| write_file / edit_file | W | **直接写文件，绕过 SLP API 与审计**；R1 应收紧为只读 |
| create_directory / move_file | W | 结构变更；R1 应收紧 |

**收紧目标**：本服务仅作"只读暂存区"；正式写入一律走 SLP API（见负面清单第 3 条）。

### law-search（stdio，本机）
12 个工具：

| 工具 | 级别 | 说明 |
|---|---|---|
| search_law / search_case / search_reference | R | 本地 Chroma 四库检索 |
| search_external | N | 外部检索，结果可能回写本地库 |
| read_document | R | 解析本地文档 |
| chroma_status | R | 库状态 |
| ingest_rebuild | D | **重建向量库**，可覆盖现有库；禁止模型自动调用 |
| write_litigation / review_contract / evaluate_evidence | W | 生成文书/审查意见/证据评估，写入交付物 |
| export_result / deliver_file | W | 生成并交付文件到 `~/SLP交付输出/`，返回 `/files/` URL |

### law-search-cloud（streamable-http，:8765）
工具集与 law-search 相同（12 个），权限级别相同。
额外要求（**R1 已实施 2026-11-25**）：Bearer 鉴权必配——非回环监听 + 空/弱 token 直接拒绝启动（token 经 `--auth-token-from-file` 或环境注入，默认 `abcd1234ef` 已从代码移除）；`/files/` 下载需 Bearer 或**短期签名 URL**（HMAC-SHA256，默认 7 天有效，`LAW_FILES_LINK_TTL_S` 可调），并记录下载审计日志。

### judgment-search（streamable-http，:8766）
| 工具 | 级别 | 说明 |
|---|---|---|
| search_judgment / get_judgment | R | 6862 万份（1985–2021）裁判文书只读检索 |
| export_judgment / export_result | W | 导出结果文件 |
| deliver_file | W | 交付下载（**R1 已收紧**：`/files/` 需 Bearer 或短期签名，同 law-search-cloud） |

### chinese-law（stdio，npx @ansvar/chinese-law-mcp）
| 工具 | 级别 | 说明 |
|---|---|---|
| search_legislation / get_provision / list_sources / validate_citation / build_legal_stance / format_citation / check_currency / about | R | 本地 SQLite 法条库（Apache-2.0）；`check_currency` 只返回数据字段，不等于法律效力确认 |

### pkulaw 系列（SSE，商业接口，5 个服务）
`pkulaw-law-search`、`pkulaw-law-keyword`、`pkulaw-case-semantic-search`、`pkulaw-case-keyword`、`pkulaw-citation-validator`

| 级别 | 说明 |
|---|---|
| R + N + S | 只读检索，但会**外发检索词**并消耗商业配额；请求头内含订阅令牌 |

要求：仅当本地库与 chinese-law 均未命中时调用；不外发案件正文、当事人全名、金额等敏感串；
调用前后记录配额；密钥从环境变量/密钥文件注入，禁止写入仓库（R1 执行）。

### wk-mcp（SSE，商业接口）
| 级别 | 说明 |
|---|---|
| R + N + S | 威科先行综合检索（法条/案例/实务指南），外发检索词，消耗商业配额 |

要求同 pkulaw 系列。

### session-storage（stdio，本地）
6 工具：sync_sessions / search_sessions / get_session / tag_session / export_session / stats

| 工具 | 级别 | 说明 |
|---|---|---|
| search_sessions / get_session / stats | R | 读取会话记忆 |
| sync_sessions | W | 写入/同步会话记录 |
| tag_session | W | 修改标签 |
| export_session | W | 导出会话（含对话内容，**默认脱敏后再导出**） |

会话记忆可能含客户信息：导出前必须去标识化；日志不落正文（R2 可观测性项一并落地）。

## 3. 汇总统计

| 级别 | 工具/项数量（按上表） |
|---|---|
| 只读 R | 24 |
| 写入 W | 12 |
| 破坏性 D | 2（`ingest_rebuild`，stdio 与 http 各一） |
| 外部网络 N | 12（search_external + 5 个 pkulaw 服务 + wk-mcp + …） |
| 含凭据 S | 6 类请求头/配置（law-search-cloud、5 个 pkulaw、wk-mcp、filesystem 无） |

> 注：pkulaw 5 个服务与 wk-mcp 的 `capabilities.tools` 未在注册表中列明，工具数按服务计。

## 4. 复核节奏

- **每季度**：对照 `mcp_registry.json` 重新生成本表；新增服务必须补权限标注后才能接入。
- **每次发布**：确认无工具从 R 变为 W/D 而未评审；确认 `ingest_rebuild` 不在默认暴露清单。
- **R1 完成标志**：Filesystem 写工具全部移除或改只读挂载；`/files/` 鉴权上线；令牌改为环境变量注入；
  本文件顶部"代码级限制尚未实现"改为"已实现，见 CI 校验"。
