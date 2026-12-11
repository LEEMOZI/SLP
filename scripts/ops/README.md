# 运维脚本（R2 服务化 / R3 备份）

> 这些脚本在 **Mac Studio** 上执行，不在开发流程里。执行前请确认没有手工启动的同名服务，否则会端口冲突。

## R2：launchd 托管

### 安装

```bash
cd ~/Documents/1-SLP
mkdir -p ~/Library/Logs/slp

# 1) 生成自己的长随机令牌（客户端要填同一个）
TOKEN=$(openssl rand -hex 32)
echo "令牌：$TOKEN"   # 记下来

# 2) 渲染 plist
sed "s#__REPO__#$HOME/Documents/1-SLP#g; s#__HOME__#$HOME#g; s#REPLACE_WITH_LONG_RANDOM_TOKEN#$TOKEN#g" \
  scripts/ops/com.slp.workbench.plist.template \
  > ~/Library/LaunchAgents/com.slp.workbench.plist

sed "s#__REPO__#$HOME/Documents/1-SLP#g; s#__HOME__#$HOME#g" \
  scripts/ops/com.slp.adapter.plist.template \
  > ~/Library/LaunchAgents/com.slp.adapter.plist

# 3) 停掉手工进程，再交给 launchd
lsof -ti :8780 :8790 | xargs kill 2>/dev/null || true
launchctl load -w ~/Library/LaunchAgents/com.slp.workbench.plist
launchctl load -w ~/Library/LaunchAgents/com.slp.adapter.plist
```

### 检查

```bash
curl -s http://127.0.0.1:8780/api/readiness | head -c 200
launchctl list | grep com.slp
tail -f ~/Library/Logs/slp/workbench.log
```

## R3：NAS 备份

```bash
# 先挂载 NAS
ls /Volumes/<NAS 名称>

# 手动跑一次
./scripts/ops/backup-to-nas.sh /Volumes/<NAS 名称>/slp-backup
```

建议用 launchd 或 NAS 侧计划任务每天凌晨执行一次，并在 NAS 上开启快照。

### 恢复演练（每季度）

1. 把某个日期的 `workbench.db` 复制到临时目录
2. 用临时数据目录启动一份后端：
   ```bash
   SLP_WORKBENCH_DATA_DIR=/tmp/slp-restore ./venv/bin/python -m uvicorn apps.workbench.backend.app:app --port 8799
   ```
3. 核对案件数、材料数、期限数与原库一致

## 关键约束

| 约束 | 原因 |
|---|---|
| **不要把 SQLite 放 NAS 上运行** | SMB/NFS 文件锁不可靠，会损坏数据库 |
| 备份用 `.backup` / `VACUUM INTO` | 直接拷贝运行中的 db 会拿到不一致快照 |
| 绑定地址保持现状 | 改成 `127.0.0.1` 会让 Cherry Studio / DSH 等其他设备立即不可达 |
| 8780 对外必须带 token | 远程模式没有 token 会被 403 |
| 8765 / 8766 不要改端口 | 其他 AI 工具依赖这两个端口 |

### 关于 8780 的绑定

模板里用 `--host 0.0.0.0`。若只想让 Tailscale 内可见，改成你的 Tailscale IP：

```bash
tailscale ip -4      # 例如 100.96.210.55
# 然后把 plist 里的 --host 0.0.0.0 改成 100.96.210.55
```

同时在 `SLP_WORKBENCH_ALLOWED_HOSTS` 里加上客户端访问用的主机名（IP 或 MagicDNS 名称）。
