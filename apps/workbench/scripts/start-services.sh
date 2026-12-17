#!/usr/bin/env bash
# 由 SLP 法律工作台桌面端（Tauri）调用：启动 sidecar(8790) + workbench(8780)，前台阻塞。
# 端口已被占用时跳过对应服务（兼容 start.sh 已启动的开发环境）。
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKBENCH_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PROJECT_ROOT="$(cd "$WORKBENCH_DIR/../.." && pwd)"

# 兼容 .venv 和 venv 两种路径
if [[ -x "$PROJECT_ROOT/.venv/bin/python" ]]; then
  VENV="$PROJECT_ROOT/.venv/bin/python"
else
  VENV="$PROJECT_ROOT/venv/bin/python"
fi

if [[ -f "$WORKBENCH_DIR/.env" ]]; then
  set -a; source "$WORKBENCH_DIR/.env"; set +a
fi
# R1 安全项 5：内部 token 不再有固定默认值——优先环境变量，否则读取/生成共享 token 文件
# （0600 权限；sidecar、workbench、smoke-test 共用同一值）
TOKEN_FILE="${SLP_DEV_TOKEN_FILE:-$HOME/.slp-workbench/dev/adapter.token}"
if [[ -z "${SLP_CAPABILITY_ADAPTER_TOKEN:-}" ]]; then
  if [[ ! -s "$TOKEN_FILE" ]]; then
    mkdir -p "$(dirname "$TOKEN_FILE")"
    umask 077
    "$VENV" -c 'import secrets; print(secrets.token_hex(32))' > "$TOKEN_FILE" \
      || python3 -c 'import secrets; print(secrets.token_hex(32))' > "$TOKEN_FILE"
  fi
  export SLP_CAPABILITY_ADAPTER_TOKEN="$(cat "$TOKEN_FILE")"
fi

if [[ -z "${SLP_WORKBENCH_TOKEN:-}" ]]; then
  echo "请通过桌面端启动或使用 apps/workbench/start.sh" >&2
  exit 1
fi
PIDS=()
port_in_use() { lsof -i "127.0.0.1:$1" -sTCP:LISTEN >/dev/null 2>&1; }

cleanup() {
  for pid in "${PIDS[@]:-}"; do
    [[ -n "$pid" ]] && kill "$pid" 2>/dev/null
  done
  wait 2>/dev/null
}
trap cleanup EXIT INT TERM

if ! port_in_use 8790; then
  "$VENV" -m uvicorn apps.capability_adapter.app:app \
    --host 127.0.0.1 --port 8790 --app-dir "$PROJECT_ROOT" &
  PIDS+=($!)
fi
sleep 2
if ! port_in_use 8780; then
  "$VENV" -m uvicorn apps.workbench.backend.app:app \
    --host 127.0.0.1 --port 8780 --app-dir "$PROJECT_ROOT" &
  PIDS+=($!)
fi
wait
