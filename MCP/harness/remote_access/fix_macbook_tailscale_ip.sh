#!/bin/bash
# MacBook 端 Tailscale IP 修正脚本（2026-12-08 Studio IP 由 100.66.217.64 → 100.96.210.55）
# 用法：在 MacBook 上执行，或由 Studio SSH 执行：
#   ssh simon@<MacBook-Tailscale-IP> "bash /Users/simon/Documents/1-SLP/MCP/harness/remote_access/fix_macbook_tailscale_ip.sh"
set -u
OLD="100.66.217.64"; NEW="100.96.210.55"
BACKUP="$HOME/.ip-fix-backup-$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP"

# 1. mount-studio.sh（Studio 卷自动重挂脚本）
for f in "$HOME/bin/mount-studio.sh"; do
    if [ -f "$f" ] && grep -q "$OLD" "$f"; then
        cp "$f" "$BACKUP/"; sed -i '' "s/$OLD/$NEW/g" "$f"; echo "已修正: $f"
    fi
done

# 2. DSH 配置三层（应用层 / 会话层 / 插件层）
find "$HOME/Library/Application Support/dsh-desktop/harness" "$HOME/.dsh" \
     -type f \( -name "*.json" -o -name "*.yml" \) 2>/dev/null | while read -r f; do
    if grep -q "$OLD" "$f" 2>/dev/null; then
        cp "$f" "$BACKUP/$(basename "$f").$(echo "$f" | md5 -q | cut -c1-6)"
        sed -i '' "s/$OLD/$NEW/g" "$f"; echo "已修正: $f"
    fi
done

# 3. Cherry Studio / WorkBuddy 等客户端配置（如存储在本地 JSON）
find "$HOME/Library/Application Support" -maxdepth 3 -type f -name "*.json" \
     -path "*cherry*" 2>/dev/null | while read -r f; do
    if grep -q "$OLD" "$f" 2>/dev/null; then
        cp "$f" "$BACKUP/"; sed -i '' "s/$OLD/$NEW/g" "$f"; echo "已修正: $f"
    fi
done

echo "---- 完成。备份目录: $BACKUP"
echo "---- 请手动检查：Cherry Studio / WorkBuddy / DSH 设置界面里的 LM Studio 服务地址"
echo "    （应改为 http://$NEW:1235/v1）与各 MCP 服务地址（:8765 /mcp、:8766 /mcp、:8767 /mcp）"
echo "---- 验证: curl http://$NEW:8766/mcp  返回 406 = 通且鉴权通过"
