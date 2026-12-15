# SLP 项目状态（自动生成）

> 本文件由 `scripts/generate_status.py` 于 2026-12-15 09:20 UTC 生成——**勿手工编辑**；
> 叙述性内容见 `DEVELOPMENT_PLAN.md`（路线与执行状态）、`THIRD_PARTY_COMPONENTS.md`（合规）、
> `MCP_PERMISSIONS.md`（MCP 权限台账）、`docs/reports/PROJECT_STATUS_2026-10-12_archived.md`（历史存档）。

## 1. 版本与构建

| 组件 | 版本 |
|---|---|
| 桌面 APP（Tauri） | 0.6.0 |
| workbench 后端（FastAPI） | 0.6.0 |
| capability_adapter（sidecar） | 0.6.0 |
| 生成基线提交 | codex/audit-plan-2026-12-15 · 2adc36c 2026-12-15 |

## 2. 服务拓扑（来自 mcp_registry.json）

| 服务 | 传输 | 端点 | 工具数 | 接入客户端数 |
|---|---|---|---|---|
| filesystem | stdio | `stdio: npx` | 7 | 2 |
| law-search | stdio | `stdio: /Users/simon/Documents/1-SLP/venv/bin/python` | 11 | 2 |
| law-search-cloud | streamable-http | `http://100.96.210.55:8765/mcp` | 11 | 1 |
| judgment-search | streamable-http | `http://100.96.210.55:8766/mcp` | 5 | 1 |
| chinese-law | stdio | `stdio: npx` | 8 | 4 |
| pkulaw-law-search | sse | `https://apim-gateway.pkulaw.com/mcp-law-search-service` | 0 | 2 |
| pkulaw-law-keyword | sse | `https://apim-gateway.pkulaw.com/mcp-law` | 0 | 2 |
| pkulaw-case-semantic-search | sse | `https://apim-gateway.pkulaw.com/mcp-case-search-service` | 0 | 2 |
| pkulaw-case-keyword | sse | `https://apim-gateway.pkulaw.com/mcp-case` | 0 | 2 |
| pkulaw-citation-validator | sse | `https://apim-gateway.pkulaw.com/pku_citation_validator` | 0 | 2 |
| wk-mcp | sse | `https://mcp.wkinfo.com.cn/mcp-servers/integrated/` | 0 | 2 |
| session-storage | stdio | `stdio: /Users/simon/Documents/1-SLP/venv/bin/python` | 6 | 1 |

工作台链路：桌面 APP（Tauri）→ workbench 后端 `:8780` → capability_adapter `:8790` → LM Studio `:1234`；三个 MCP 服务见上表（`8765`/`8766`/`8767`）。

## 3. launchd 服务定义

- `MCP/judgment-search/com.judgment-search.cloud.plist`
- `MCP/judgment-search/com.slp.blob-migrate.plist`
- `MCP/judgment-search/com.slp.nas-mount-guard.plist`
- `MCP/law-search/com.law-agent.cloud.plist`
- `MCP/law-search/com.law-agent.ingest.plist`
- `MCP/law-search/scripts/com.lawsearch.lmstudio-health.plist`
- `MCP/law-search/scripts/com.lawsearch.lmstudio-proxy.plist`
- `MCP/session-storage/com.session-storage.cloud.plist`

## 4. 安全基线核对（自动）

| 检查项 | 结果 | 说明 |
|---|---|---|
| registry 请求头仅用 ${ENV:*} 占位符 | ✅ | 8 个 Authorization 头 |
| 网络服务 plist 使用 --auth-token-from-file | ✅ | 3/3 个 *.cloud.plist（本地任务类 plist 不适用） |
| tauri.conf CSP 非空 | ✅ | csp=default-src 'self'; script-src 'self'; s… |
| CI 含 gitleaks 扫描 | ✅ | build.yml |
| install_mcp.sh 权限校验（禁写/破坏性工具声明） | ✅ | R1 安全项 9 |

## 5. 健康状态（健康四状态见 /api/readiness dimensions）

本次未做运行时探测。实测：`python3 scripts/generate_status.py --live`，
或运行中查询 `curl http://127.0.0.1:8780/api/readiness`（含 database / model /
data_freshness 三个维度 + services 可达性，即健康四状态）。

## 6. 运维速查

```bash
# 重启服务（launchctl load 在新版 macOS 已废弃，用 kickstart）
launchctl kickstart -k gui/501/com.law-agent.cloud
launchctl kickstart -k gui/501/com.judgment-search.cloud
launchctl kickstart -k gui/501/com.session-storage.cloud

# 健康检查（本机 / Tailscale）
curl http://127.0.0.1:8765/health   # law-search
curl http://127.0.0.1:8766/health   # judgment-search
curl http://127.0.0.1:8767/health   # session-storage
curl http://127.0.0.1:8780/api/readiness   # workbench 后端（健康四状态）

# 增量入库（每日 03:30 自动执行，也可手动触发）
launchctl kickstart -k gui/501/com.law-agent.ingest
```
