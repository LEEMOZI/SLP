# 令牌轮换与注入操作清单（R1 安全项 1/2，2026-11-25）

代码侧改造已在 `r1-security` 分支完成：源码与配置不再包含任何真实令牌字面量。
本清单列出**需要人工执行**的账户侧与本机部署动作。全部完成后 R1 第 1、2、3、4 项闭环。

## 1. 令牌清单与注入方式

| 用途 | 变量 / 文件 | 注入方式 |
|---|---|---|
| 三个自建 MCP 服务的 Bearer（law-search / judgment-search / session-storage 统一值） | `SLP_MCP_TOKEN` | 服务端 token 文件 + 客户端渲染 |
| 北大法宝订阅令牌（pkulaw×5 服务） | `PKULAW_TOKEN` | registry 渲染 |
| WK 接口令牌 | `WK_API_TOKEN` | registry 渲染 |
| 会话同步插件（session-storage-cloud-sync） | `SESSION_STORAGE_TOKEN` | 插件配置 `token` 字段 |
| workbench ↔ sidecar 内部 token | 桌面端每次启动随机生成 | 自动（`lib.rs`），开发环境 `~/.slp-workbench/dev/adapter.token` |

## 2. 本机部署动作（Mac Studio）

```bash
# ① 生成强随机 token（三个服务统一值，也可各自独立）
mkdir -p ~/.slp/tokens && chmod 700 ~/.slp/tokens
python3 -c "import secrets; print(secrets.token_hex(32))" > ~/.slp/tokens/law-search.token
cp ~/.slp/tokens/law-search.token ~/.slp/tokens/judgment-search.token
cp ~/.slp/tokens/law-search.token ~/.slp/tokens/session-storage.token
chmod 600 ~/.slp/tokens/*.token

# ② 重载三个 launchd 服务（改用 --auth-token-from-file 后必须重启才生效）
launchctl unload ~/Library/LaunchAgents/com.law-agent.cloud.plist 2>/dev/null
launchctl unload ~/Library/LaunchAgents/com.judgment-search.cloud.plist 2>/dev/null
launchctl unload ~/Library/LaunchAgents/com.session-storage.cloud.plist 2>/dev/null
# plist 从仓库同步最新版后再 load：
launchctl load ~/Library/LaunchAgents/com.law-agent.cloud.plist
launchctl load ~/Library/LaunchAgents/com.judgment-search.cloud.plist
launchctl load ~/Library/LaunchAgents/com.session-storage.cloud.plist
```

> 注意：launchd 目录中的 plist 需从仓库 `MCP/*/com.*.plist` 拷贝最新版（旧版仍带 `--auth-token abcd1234ef`，新服务端会因弱值拒绝启动——这是预期保护）。

## 3. DSH / 远程客户端动作

```bash
# 环境准备（渲染 registry 占位符所需）
export SLP_MCP_TOKEN="$(cat ~/.slp/tokens/law-search.token)"
export PKULAW_TOKEN="<在北大法宝后台轮换后取得>"
export WK_API_TOKEN="<在 WK 后台轮换后取得>"

# 重新铺设 DSH registry（会渲染 ${ENV:*}，缺变量即报错）
bash MCP/harness/install_mcp.sh --apply
```

Cherry Studio / 其他手动客户端：用 `~/.slp/tokens/law-search.token` 的值替换
`deploy/cherry_studio_mcp.json` 中的 `REPLACE_WITH_SLP_MCP_TOKEN`。
session-storage-cloud-sync 插件：在 cordis.patch.yml 中把
`REPLACE_WITH_SESSION_STORAGE_TOKEN` 替换为 `session-storage.token` 的值。

## 4. 账户侧失效（必须人工完成）

- [ ] 北大法宝后台：旧订阅令牌 `f6f0226b-…` 作废/重置 → 新值写入 `PKULAW_TOKEN`
- [ ] WK 后台：旧令牌 `wk-1ZJ34Y…` 作废/重置 → 新值写入 `WK_API_TOKEN`
- [ ] 确认旧值在任何客户端失效（用旧值请求应 401/403）

## 5. Git 历史与 secret 扫描收尾

- 旧令牌字面量仍存在于**历史提交**中（`.gitleaks.toml` 的 regexes 暂时放行以免 CI 对历史误报）。
- 账户侧失效完成后（第 4 节全部勾选）：
  1. 删除 `.gitleaks.toml` 中的三条 regexes 放行（`abcd1234ef` / `f6f0226b…` / `wk-1ZJ34Y…`）；`local-internal-token` 条目一并删除；
  2. 可选：`git filter-repo` 清理历史并通知克隆者（泄露窗口内仓库为 private/public 需评估）；
  3. 跑一次 CI 验证 gitleaks 零命中。

## 6. 验证清单

- [ ] `curl -H "Authorization: Bearer <SLP_MCP_TOKEN>" http://127.0.0.1:8765/health` → 200
- [ ] 不带 token 请求 `:8765/mcp` → 401
- [ ] `deliver_file` 返回的 URL 直接打开可下载；**去掉 `dl/exp` 参数后打开 → 401**
- [ ] 把 `~/.slp/tokens/law-search.token` 清空后重启服务 → 服务拒绝启动（exit 2）
- [ ] workbench 桌面版启动 → sidecar 正常（随机内部 token 已自动传递）
- [ ] DSH 端 law-search / judgment-search / pkulaw / wk 检索工具各跑一次成功
