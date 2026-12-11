# SLP 远程部署与使用规划（Mac Studio 计算 + NAS 存储）

- 日期：2026-12-11
- 场景：开发在 Mac Studio 本地进行；SLP APP 安装在 MacBook，多数时候远程使用
- 结论：计算留在 Studio，NAS 只做原件归档与备份；SQLite 主库不离开 Studio 本地磁盘

## 1. 目标拓扑

```
MacBook（Tauri 客户端，远程）
        │  Tailscale（首选）/ 局域网
        ▼
Mac Studio  ── FastAPI 8780 ─┐
             ── adapter 8790 │ 本地磁盘：SQLite 主库 + Chroma 索引 + 材料原件
             ── 检索 8765/8766│
             ── LM Studio 1235┘
        │
        └── 定时备份 ──► NAS（SQLite 快照 + 材料原件 + 案件包）
```

约束（不可违背）：

1. **SQLite 数据库文件必须在 Studio 本地盘**，不放到 NAS 共享目录
2. **不把 8780/8790/1235 暴露到公网**，仅经 Tailscale 访问
3. 远程模式必须启用 `SLP_WORKBENCH_TOKEN`

## 2. 需要改造的能力（按依赖排序）

### P1 客户端远程模式（最优先）

现状：`tauri.conf.json` 的 `frontendDist` 指向 `http://127.0.0.1:8780`，且 Tauri 会拉起本地 sidecar。远程使用时这套不成立。

需要：

| 改动 | 说明 |
|---|---|
| 客户端后端地址可配置 | 设置页新增「连接」卡片：本机 / 远程（`http://studio.tailnet:8780`），保存到本地配置 |
| 模式切换 | 本机模式：现有行为（拉起 sidecar）；远程模式：**不启动本地 sidecar**，直接连远程 |
| Token 注入 | 远程模式从配置读取 token，注入 `X-SLP-Token` 与 WebSocket 头部 |
| 启动自检 | 启动时探测 `/api/meta`，失败给出明确提示（地址错 / token 错 / Tailscale 未连） |

验收：在 MacBook 上以远程模式登录，能看到 Studio 的案件数据；断开 Tailscale 后给出可读错误而非白屏。

### P2 Studio 服务化

- 用 `launchd` 托管四个进程（workbench / adapter / law-search / judgment-search），开机自启、崩溃重启
- 统一日志目录 + 简单日志轮转；`/api/readiness` 作为健康检查
- LM Studio 单独托管，模型按需加载（避免常驻占满内存）
- 可选：本机 nginx/caddy 反代 8780，统一 TLS 与访问日志（Tailscale 内可先用明文）

验收：重启 Studio 后无需人工介入即可恢复全部服务，`readiness` 为 4/4。

### P3 NAS 备份与恢复

- **数据库**：`VACUUM INTO` 或 `sqlite3 .backup` 生成一致性快照（禁止直接拷贝运行中的 `.db`）
- **材料原件**：`rsync --delete` 到 NAS，按案件哈希分目录
- **案件包**：定期导出结构化包（已有 `GET /api/cases/{id}/package`）
- 保留策略：日备 7 份 / 周备 4 份 / 月备 3 份
- **恢复演练**：每季度在 Studio 副本上执行一次完整恢复并核对案件数、材料数、期限数

验收：从 NAS 快照恢复到新目录后，应用可正常启动且数据条数一致。

### P4 弱网与离线体验

远程使用会暴露本地模式不存在的问题：

- 请求超时与重试（当前多数请求无显式超时）
- 大文件（PDF 原件）走流式 + 本地缓存，避免每次重下
- 断线提示与「重连」入口；长任务（解析/生成）在服务端续跑，客户端重连后恢复轮询
- 上传大材料的断点续传（二期）

验收：模拟 200ms 延迟 + 2% 丢包，界面不出现白屏或无限转圈。

### P5 发布与运维

- 版本门禁沿用现有 CI（tag = 包内版本）
- 远程模式配置不写入 OTA 包，避免覆盖用户设置
- 发布说明标注「远程模式需启用 token」

## 3. 建议实施顺序

| 阶段 | 内容 | 依赖 |
|---|---|---|
| R1 | P1 远程模式（配置 + 自检 + token） | 无 |
| R2 | P2 服务化（launchd + 日志 + 健康检查） | R1 |
| R3 | P3 NAS 备份 + 恢复演练 | R2 |
| R4 | P4 弱网优化 | R1 |

R1 完成即可开始在 MacBook 上远程试用；R3 之前不要清空本地备份。

## 4. 风险

| 风险 | 影响 | 缓解 |
|---|---|---|
| NAS 上直接打开 SQLite | 数据库损坏 | 只允许备份/恢复，运行库固定在 Studio |
| Tailscale 掉线 | 客户端不可用 | 明确错误提示 + 重连按钮；关键操作前探测连通性 |
| Studio 重启未自启 | 远程全断 | launchd 托管 + readiness 监控 |
| 大材料远程上传慢 | 体验差 | 断点续传 / 先本地解析再同步（二期） |

## 5. 与当前代码的距离

已完成、可直接支撑远程模式的部分：

- 后端已有 `SLP_WORKBENCH_TOKEN` 校验与 Host 白名单
- 前端所有 API 集中在 `api.ts`，注入 token 只需一处
- 健康检查 `/api/readiness`、版本 `/api/meta` 已就绪

缺口：

- 客户端没有「后端地址 / 本机-远程」配置项
- Tauri 启动逻辑固定拉起本地 sidecar
- 请求缺少统一超时与重试
