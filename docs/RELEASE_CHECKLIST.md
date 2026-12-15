# SLP 发布验收清单

适用于 `vX.Y.Z` tag 发布。发布前按顺序执行，任一硬门禁失败不得发布。

## 1. 版本与工作区
- [ ] 当前分支不是 `main` 的直接脏工作区；发版改动已提交并推送。
- [ ] `apps/workbench/frontend/src-tauri/tauri.conf.json`、`package.json`、后端/适配器版本与目标 tag 一致。
- [ ] `git status --short` 无未交代的修改；发版提交已推送，tag 指向同一提交。
- [ ] 运行依赖变更必须在同一提交更新 `apps/capability_adapter/requirements.txt`。

## 2. 自动化门禁（CI 必须全绿）
- [ ] `test` job：adapter pytest、workbench pytest（覆盖率门槛）、`ruff check`、`ruff format --check`。
- [ ] `test` job：OpenAPI 生成结果与 `openapi/workbench.json` 无差异。
- [ ] `build-macos` job：workbench 测试、前端 build/lint、Playwright E2E。
- [ ] `build-macos` job：PyInstaller 产物通过 `scripts/dist_smoke.py`（sidecar capabilities、合成裁判 pack 搜索/取源、规则摘要、workbench meta/home）。
- [ ] `Verify bundled app version` 通过：`.app/Contents/Info.plist` 版本与 `tauri.conf.json` 一致。
- [ ] DMG 挂载后 `codesign --verify --deep --strict` 通过。

## 3. 发布资产与 OTA
- [ ] Release 资产齐全：`.dmg`、`.app.tar.gz`、`.sig`、`latest.json`。
- [ ] 发布前解包 `.app.tar.gz`，校验 `.app/Contents/Info.plist` 的 `CFBundleShortVersionString` 与 tag 一致。
- [ ] `latest.json` 的 `version` 与 tag 一致，下载 URL 指向当前 Release。
- [ ] tag 指向出包提交；Release 非 draft / 非 prerelease。
- [ ] 应用内更新检查能从旧版本发现新版本、下载、校验签名并安装。

## 4. 真实环境验收（人工或自托管 nightly）
- [ ] 干净用户目录首次启动：本地服务启动、`/api/meta` 正常、首页加载。
- [ ] 旧版本升级：配置迁移不丢数据；UI 显示版本与包版本一致。
- [ ] 模型/检索服务可用性分级：服务可达、索引可用、全文可用、模型可用。
- [ ] 裁判全文 NAS 路径：`judgment_storage.json` 或 `SLP_JUDGMENT_BLOB_DIR` 配置有效；挂载读取正常；断开显式降级；恢复后恢复读取。
- [ ] 摘要模型不可用时降级为规则摘录，界面明确显示降级状态，不冒充模型输出。
- [ ] 备份/恢复：workbench、agent_runtime、checkpoint 与材料/交付物纳入备份清单；恢复演练通过。
- [ ] OTA 回滚路径验证：签名失败、下载失败、安装失败时有明确提示，旧版本可重新启动。

## 5. 未完成的外部阻塞项
- [ ] Apple Developer ID 签名与公证（如面向公开分发）必须单列并确认是否已具备；当前 ad-hoc 签名仅适用于自用/内部验收。
- [ ] 真实 NAS 卸载/重挂演练需要明确维护窗口；未执行时在发布说明中标注为未覆盖边界。
