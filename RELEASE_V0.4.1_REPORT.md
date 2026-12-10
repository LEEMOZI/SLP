# v0.4.1 发布报告

- 发布状态：✅ 已发布（2026-12-10 22:35）
- Release：https://github.com/LEEMOZI/SLP/releases/tag/v0.4.1
- CI：run 48562982486 — `test` ✅ / `build-macos` ✅
- 提交：`6a66d1f`（tag 与 main 一致）

## 发布前门禁（全部通过）

| # | 门禁 | 实测 |
|---|---|---|
| ① | tar.gz 完整性 | 51,733,416 B；sha256 `fcecc113…a6d4` 与 GitHub digest 一致 |
| ② | 包内版本 | `CFBundleShortVersionString = 0.4.1`，`CFBundleVersion = 0.4.1` |
| ③ | 包内图标 | `Resources/icon.icns` sha256 `0fc4cd2a…2b8d` 与本地新图标一致 |
| ④ | 新功能在包内 | JS 命中 期限中心 / 审计日志 / Playbook / 引用来源 / 上下文 / 助手即将接入 / `deadlines-main` / `context-pane` |
| ⑤ | 签名一致 | 远端 `.sig`(448 B) 与 `latest.json.signature` 逐字节相同 |
| ⑥ | 资产可下载 | 4 项均 HTTP 206 |

## 发布后确认

| 项 | 结果 |
|---|---|
| `api.github.com/releases/latest` | `v0.4.1` |
| OTA `releases/latest/download/latest.json` | `version: 0.4.1`，URL 指向 v0.4.1 资产 |
| 二进制 | `slp-sidecar` 25 MB、`slp-workbench` 22 MB |

## 过程中修复的两个流程问题

**1. CI 的 E2E 没有后端**
07/08/09 会真实调用 `/api`，本地有后端所以通过，CI 必然失败（上一轮 run 48554665385 即卡在第 13 步）。
修复：`playwright.config.ts` 的 `webServer` 改为数组，由 Playwright 直接调用 `.venv`/`venv` 的 python 启动 uvicorn；数据目录指向 `/tmp/slp-playwright-data`，不污染开发库；本地仍复用已运行实例。
本地以 `CI=1` 复现验证：45 passed。

**2. `draft=false` 与 `make_latest=true` 同时提交不生效**
首次 PATCH 同时带两个字段后，`releases/latest` 仍指向 v0.4.0。单独再 PATCH `make_latest=true` 才切换。
建议：workflow 的 `gh release create` 增加 `--latest`，或发布脚本固定「先转正式、再设 latest」两步。

## 本版内容

见 Release 说明（已更新为事实清单）：三区工作区、引用来源、案件详情瘦身、客户/模板改页面、H 阶段 13 个端点修复、图标替换、关窗收进托盘。

## 需人工验收

1. **桌面端关窗行为**：关闭窗口后 Dock 图标应消失、菜单栏托盘保留；点托盘/程序坞应唤回窗口。Rust 已编译通过，运行行为未验证。
2. **应用内更新**：在 v0.4.0 中「检查更新」应发现 0.4.1。验收前 `Cmd+Q` 完全退出并 `lsof -ti :8780 | xargs kill`，否则会复用旧后端。
3. **右栏助手**仍为占位；提醒系统仍只有后端 API。
