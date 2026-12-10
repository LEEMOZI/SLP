# v0.4.0 发布完成报告

**发布状态：** ✅ 已发布（2026-12-10 17:32 北京时间）
**Release：** https://github.com/LEEMOZI/SLP/releases/tag/v0.4.0
**CI 运行：** run 48513326323 — `test` ✅ / `build-macos` ✅

## 四项发版门禁核对结果

| # | 门禁 | 实测值 | 结果 |
|---|---|---|---|
| ① | Release 指向与资产数 | `tag_name: v0.4.0`，资产 4 项 | ✅ |
| ② | 包内版本号 | `CFBundleShortVersionString = 0.4.0`，`CFBundleVersion = 0.4.0` | ✅ |
| ③ | 包内实含新功能 | JS 内命中「期限中心/审计日志/Playbook」及 `deadlines-main`/`audit-main`/`playbook-main` | ✅ |
| ④ | OTA 端点 | `releases/latest/download/latest.json` → `version: 0.4.0` | ✅ |
| ⑤ | 签名一致性 | 远端 `.sig`(448B) 与 `latest.json.signature` 逐字节一致 | ✅ |
| ⑥ | 资产可下载 | 4 项均返回 HTTP 206 | ✅ |

## 资产清单

| 文件 | 大小 | sha256 |
|---|---|---|
| `SLP-Workbench-0.4.0.dmg` | 54,176,264 | `406e2c75…b95ffe` |
| `slp-workbench_0.4.0_aarch64-apple-darwin.app.tar.gz` | 52,616,165 | `2797db91…407afa` |
| `…app.tar.gz.sig` | 448 | `d1031a1f…21a31` |
| `latest.json` | 750 | `02b78147…1df55` |

下载后本地计算 sha256 = `2797db91faea8c329b1a9dcd4bdbf55489e1612938c3e40ac66150d94f407afa`，与 GitHub digest 一致。

## 本轮修复的三个发布阻塞项

### 1. workflow 无法解析（HTTP 422）

`build.yml` 残留一个只有 `- name:` 没有 `run:`/`uses:` 的空步骤，GitHub 直接拒绝解析，`gh workflow run` 报 `HTTP 422 ... failed to parse workflow`。

修复：删除空步骤；用 PyYAML 校验 22 个步骤均具备合法属性。

### 2. E2E 在 CI 必然失败（端口漂移）

`playwright.config.ts` 的 `webServer` 用 `npm run dev`，`5173` 被占用时 vite 自动跳到 `5174`，而测试仍连 `5173` → 必然超时。

修复：`--port 5173 --strictPort` + 统一 `127.0.0.1`（避免 localhost 解析到 IPv6）。本地以 `CI=1` 预演：16/16 通过。

### 3. Rust 编译失败（E0583）

```text
error[E0583]: file not found for module `reminders`
  --> src/lib.rs:13:1
13 | mod reminders;
```

早前把 H2 提醒改为 Python 后端实现时删除了 `src-tauri/src/reminders.rs`，但 `lib.rs` 中的 `mod reminders;` 与 `.plugin(reminders::init_reminder_plugin())` 未清理。

修复：删除两处引用；保留 `tauri-plugin-notification`（Rust 侧 `tauri_plugin_notification::init()` 为标准写法，为 H2 通知预留）。相对 v0.3.1 的 Rust 改动最终只剩两行合法新增。

## 两个流程性问题（需注意）

### Release 默认是 draft

workflow 的 `Create GitHub Release` 使用 `gh release create --draft`，因此 CI 绿了之后 Release 仍是草稿，`releases/latest` 仍指向 v0.3.1。已通过 `gh api -X PATCH releases/476432364 -f draft=false` 转为正式发布。

**建议：** 要么在 workflow 去掉 `--draft`（自动发布），要么在发布清单里增加「人工点发布」这一步。

### `make_latest` 需要显式指定

`draft=false` 之后，`releases/latest` 与 OTA 端点仍返回 v0.3.1（CDN 缓存 + latest 判定）。显式 `-f make_latest=true` 后，约 45 秒内切换为 v0.4.0。

**建议：** 在 workflow 的 `gh release create` 追加 `--latest`，避免每次发版都要手工补这一步。

## v0.4.0 内容范围

`git diff --stat v0.3.1 v0.4.0` 对应三个阶段：

- **阶段 F** 解析与数据层：DOCX 顺序解析（段落/表格按原文交替）、迁移 v15–v17（`material_clauses`/`review_issues`/`deadlines`/`audit_logs`/`playbook_rules`）、风险外置双写
- **阶段 G** 合同审查三栏工作台 G1–G10：白色主题、双层侧栏、锚点双向定位、Redline 闭环、推理溯源块、悬浮胶囊追问框、Cmd+K 面板
- **阶段 H** 期限中心 + 审计日志 + Playbook：`deadlines`/`audit_logs`/`playbook_rules` 仓储与 API、三个前端页面、Sidebar 入口与徽标
- **阶段 I** Playwright E2E：6 个 spec / 16 用例，已接入 CI（含失败时上传报告）

## 验收待办（需人工）

1. **应用内更新验收**：在 v0.3.1 中点「检查更新」，应发现 0.4.0 → 下载安装 → 重启后版本显示 0.4.0。
   - 验收前先 `Cmd+Q` 完全退出，并 `lsof -ti :8780 | xargs kill` 清理残留后端；否则桌面端会复用旧后端掩盖新版本问题。
2. **H2 提醒功能未接线**：`frontend/src/reminders.ts` 目前未被任何组件引用（Tauri 通知权限、系统通知发送待接入）；提醒仅后端 API 可用。此项不应在发布说明中宣称已可用。

## 残留 draft 检查

`gh api repos/LEEMOZI/SLP/releases` 列出：v0.4.0（draft=false）、v0.3.1、v0.3.0、v0.2.6… 均为正式发布，**无 `untagged-*` 游离草稿**。
