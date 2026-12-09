# 令牌轮换安全通知（用户版）

> **重要安全更新**: 2026-12-09 令牌轮换完成

## 概述

为加强系统安全性，SLP 已完成内部令牌轮换。本次更新涉及：
- 本地 MCP 服务令牌（law-search、judgment-search、session-storage）
- 内部 API Token

## 受影响的用户

如果您曾克隆或同步过 SLP 仓库，请更新您的本地配置。

## 变更内容

### 1. 本地服务令牌轮换

| 服务 | 旧令牌 | 新令牌 | 状态 |
|---|---|---|---|
| law-search | 已泄露 | 已轮换 | ✅ |
| judgment-search | 已泄露 | 已轮换 | ✅ |
| session-storage | 已泄露 | 已轮换 | ✅ |

### 2. 旧令牌处理

- **北大法宝旧令牌**: 风险接受，保留有效（后台用量巡检+配额告警+季度复核）
- **WK 令牌**: 暂停/作废待用
- **Git 历史**: 已清理，不再包含明文令牌

### 3. 安全加固

- ✅ 启动守卫：拒绝默认令牌启动
- ✅ /files/ 鉴权：需 Bearer token 或签名 URL
- ✅ CSP 收紧：最小化白名单
- ✅ 随机内部 Token：每次启动生成

## 更新步骤

### 方式一：重新克隆（推荐）

```bash
# 备份现有数据
cp -r ~/.slp-workbench ~/.slp-workbench.backup-$(date +%Y%m%d)

# 删除旧克隆
rm -rf ~/Documents/1-SLP

# 重新克隆
git clone https://github.com/LEEMOZI/SLP.git ~/Documents/1-SLP

# 恢复数据
cp -r ~/.slp-workbench.backup-* ~/.slp-workbench/
```

### 方式二：更新现有克隆

```bash
cd ~/Documents/1-SLP
git pull origin main

# 重新安装依赖
./venv/bin/pip install -e .[dev]

# 重新构建
cd apps/workbench/frontend
npm run build
npx tauri build --bundles app
```

### 配置更新

更新后的配置位于：
- `~/.slp/tokens/` - 新的本地服务令牌
- `.qwen/settings.json` - 收紧后的权限配置

## 验证更新

```bash
# 检查令牌文件
ls -la ~/.slp/tokens/

# 检查服务健康
curl http://127.0.0.1:8780/api/readiness
curl http://127.0.0.1:8765/health
curl http://127.0.0.1:8766/health
curl http://127.0.0.1:8767/health
```

## 详细文档

如需了解令牌轮换的技术细节、操作清单和安全决策背景，请参阅：
- [完整令牌轮换操作清单](./token-rotation.md)

## 安全建议

1. **定期轮换**: 建议每 90 天轮换一次令牌
2. **最小权限**: 仅授予必要的权限
3. **监控日志**: 定期检查服务日志
4. **备份数据**: 定期备份 `~/.slp-workbench/`

## 更新日志

- **2026-12-09**: 令牌轮换完成，安全加固上线
- **2026-12-04**: v0.2.5 发布，包含安全更新