#!/usr/bin/env bash
# SLP 服务端远程模式：监听 Tailscale 可达地址，不启动 Vite。
# 用法：./start-remote.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

TS_BIN="${SLP_TAILSCALE_BIN:-}"
if [[ -z "$TS_BIN" ]]; then
  if command -v tailscale >/dev/null 2>&1; then
    TS_BIN="$(command -v tailscale)"
  elif [[ -x "/Applications/Tailscale.app/Contents/MacOS/Tailscale" ]]; then
    TS_BIN="/Applications/Tailscale.app/Contents/MacOS/Tailscale"
  fi
fi

TAILNET_IP="${SLP_TAILNET_IP:-}"
TAILNET_HOST="${SLP_TAILNET_HOST:-}"

if [[ -n "$TS_BIN" ]]; then
  STATUS_JSON="$("$TS_BIN" status --json 2>/dev/null || true)"
  if [[ -n "$STATUS_JSON" ]]; then
    read -r DETECTED_IP DETECTED_HOST <<< "$(
      printf '%s' "$STATUS_JSON" | python3 -c '
import json, sys
data = json.load(sys.stdin)
self_node = data.get("Self", {})
ips = self_node.get("TailscaleIPs", [])
ip = next((item for item in ips if ":" not in item), "")
host = str(self_node.get("DNSName", "")).rstrip(".")
print(ip, host)
'
    )"
    [[ -z "$TAILNET_IP" ]] && TAILNET_IP="$DETECTED_IP"
    [[ -z "$TAILNET_HOST" ]] && TAILNET_HOST="$DETECTED_HOST"
  fi
fi

if ! python3 -c 'import ipaddress,sys; sys.exit(ipaddress.ip_address(sys.argv[1]) not in ipaddress.ip_network("100.64.0.0/10"))' "$TAILNET_IP"; then
  echo "需要有效的 Tailscale IPv4 地址，已停止启动。" >&2
  exit 1
fi

ALLOWED_HOSTS="127.0.0.1:8780,localhost:8780,127.0.0.1,localhost"
for host in "$TAILNET_IP" "$TAILNET_HOST"; do
  if [[ -n "$host" ]]; then
    ALLOWED_HOSTS="$ALLOWED_HOSTS,$host,$host:8780"
  fi
done

export SLP_WORKBENCH_HOST="$TAILNET_IP"
export SLP_WORKBENCH_ALLOWED_HOSTS="${SLP_WORKBENCH_ALLOWED_HOSTS:-$ALLOWED_HOSTS}"

echo "=========================================="
echo "  SLP 远程服务端"
echo "  监听地址: ${SLP_WORKBENCH_HOST}:8780"
echo "  Tailscale IP: ${TAILNET_IP:-未检测到}"
echo "  Tailscale 主机名: ${TAILNET_HOST:-未检测到}"
echo "  Allowed Hosts: $SLP_WORKBENCH_ALLOWED_HOSTS"
echo "  Token 文件: ${SLP_WORKBENCH_TOKEN_FILE:-$HOME/.slp-workbench/dev/workbench.token}"
echo "=========================================="

exec "$SCRIPT_DIR/start.sh" server
