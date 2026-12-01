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

## 4. 账户侧令牌处置决策（2026-12-01 定稿，用户拍板）

> 背景事实（2026-12-01 核实）：GitHub 仓库 `LEEMOZI/SLP` 为 **public**，
> 旧令牌以明文存在于 `main` 的当前提交（mcp_registry.json，6 处）及历史提交中。
> 下文"保留旧值"= 在已知公开暴露的前提下接受残余风险，补偿控制必须同时落实。

### 4.1 北大法宝：**风险接受，保留旧令牌有效**

- 理由：旧令牌有效期长；法宝新令牌有效期过短，轮换运维成本高。
- 残余风险：公开仓库中的明文可被任意人用于消耗商业订阅配额（产生费用/审计干扰/结果污染）。
- 必须落实的补偿控制（负责人：项目团队；季度复核）：
  - [ ] 法宝后台**每周巡检用量/配额**，记录到本台账（异常激增=疑似盗用，立即作废并轮换）
  - [ ] 开启法宝侧用量告警（若后台支持）
  - [ ] 季度复核时重新评估「是否切换短期令牌 + 轮换脚本」（切换流程见 §4.3，已就绪）
  - [ ] 令牌继续只经 `PKULAW_TOKEN` 环境变量注入（已实现），**任何新文件不得出现明文**
- 停止条件：用量告警触发 / 账户侧发现异常调用 / 法宝推出多 key 并存或长有效期 —— 立即作废轮换。

### 4.2 WK 接口令牌：**暂停（作废）待用，暂不保留有效值**

- 用户决定：WK 暂时不用，保留"待用"身份（登记与接入配置保留），但**不作废成长期有效的裸值**。
- 执行：WK 后台将该 key **暂停或作废**（若后台仅支持作废则作废）。
  作废后仓库历史中的旧值无安全价值，无需历史清理。
- “待用”恢复流程（使用时 60 秒）：
  1. WK 后台新建 key；
  2. `printf %s '<新值>' > ~/.slp/tokens/wk.token && chmod 600 ~/.slp/tokens/wk.token`
  3. `WK_API_TOKEN="$(cat ~/.slp/tokens/wk.token)" bash MCP/harness/install_mcp.sh --apply`
  4. 验证：`curl -H "Authorization: $(cat ~/.slp/tokens/wk.token)" <WK 端点>`
- [ ] 待办事：在 WK 后台执行暂停/作废（完成后勾选并注明日期）

### 4.3 （备用）法宝短期令牌轮换流程 —— 若将来切换，60 秒完成

```bash
# ① 法宝后台生成新令牌 → ② 覆盖本地文件 → ③ 重新渲染 → ④ 重启 DSH
printf %s '<新令牌>' > ~/.slp/tokens/pkulaw.token && chmod 600 ~/.slp/tokens/pkulaw.token
PKULAW_TOKEN="$(cat ~/.slp/tokens/pkulaw.token)" bash MCP/harness/install_mcp.sh --apply
```

## 5. Git 历史与 secret 扫描收尾（2026-12-01 决策）

- **tip 止漏（必做，已含在 a68b8d6 及之后）**：推送 `r1-security` 后，`main` 当前版本不再含任何令牌明文
  （registry 全部 `${ENV:*}`；plist 全部 `--auth-token-from-file`）。
- **历史不重写（已决策）**：不做 `git filter-repo`/force-push。理由：
  - 法宝旧值按 §4.1 风险接受，保留有效——历史清理不改变"它仍有效"的事实，安全收益为零；
  - WK 值 §4.2 将作废，历史中出现亦无价值；
  - 公开仓库 force-push 会打断已有克隆者，收益低于代价。
- `.gitleaks.toml` 的 regexes 放行段**保留**（仅抑制上述四个已知历史值的误报），注释已写明来源与决策，
  并明确"新增任何令牌一律不得加入本 allowlist"。
- 若将来法宝 §4.1 的停止条件触发（异常用量），处置 = 作废旧值 + 新建短期令牌 + 此时可再评估历史重写。
- [ ] 推送后跑一次 CI，确认 gitleaks 零命中

## 6. 验证清单

- [ ] `curl -H "Authorization: Bearer <SLP_MCP_TOKEN>" http://127.0.0.1:8765/health` → 200
- [ ] 不带 token 请求 `:8765/mcp` → 401
- [ ] `deliver_file` 返回的 URL 直接打开可下载；**去掉 `dl/exp` 参数后打开 → 401**
- [ ] 把 `~/.slp/tokens/law-search.token` 清空后重启服务 → 服务拒绝启动（exit 2）
- [ ] workbench 桌面版启动 → sidecar 正常（随机内部 token 已自动传递）
- [ ] DSH 端 law-search / judgment-search / pkulaw 检索工具各跑一次成功
- [ ]（待 WK 恢复后）DSH 端 wk 检索工具跑一次成功
- [ ]（每季度）法宝后台用量巡检，无异常激增
