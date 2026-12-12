#!/usr/bin/env bash
# SLP 法律工作台 — 本地开发启动脚本
# 用法: ./start.sh [sidecar|workbench|frontend|all]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
if [[ -x "$PROJECT_ROOT/.venv/bin/python" ]]; then
  VENV="$PROJECT_ROOT/.venv/bin/python"
elif [[ -x "$PROJECT_ROOT/venv/bin/python" ]]; then
  VENV="$PROJECT_ROOT/venv/bin/python"
else
  VENV="$(command -v python3)"
fi
ENV_FILE="$SCRIPT_DIR/.env"
WORKBENCH_HOST="${SLP_WORKBENCH_HOST:-127.0.0.1}"
ADAPTER_HOST="${SLP_CAPABILITY_ADAPTER_HOST:-127.0.0.1}"

# 加载 .env
if [[ -f "$ENV_FILE" ]]; then
  set -a
  source "$ENV_FILE"
  set +a
fi

# R1 安全项 5：内部 token 不再有固定默认值——优先环境变量，否则读取/生成共享 token 文件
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

# 阶段 1.4：工作台 API 内部 token（同 adapter token 机制，但独立文件）
WORKBENCH_TOKEN_FILE="${SLP_WORKBENCH_TOKEN_FILE:-$HOME/.slp-workbench/dev/workbench.token}"
if [[ -z "${SLP_WORKBENCH_TOKEN:-}" ]]; then
  if [[ ! -s "$WORKBENCH_TOKEN_FILE" ]]; then
    mkdir -p "$(dirname "$WORKBENCH_TOKEN_FILE")"
    umask 077
    "$VENV" -c 'import secrets; print(secrets.token_hex(32))' > "$WORKBENCH_TOKEN_FILE" \
      || python3 -c 'import secrets; print(secrets.token_hex(32))' > "$WORKBENCH_TOKEN_FILE"
  fi
  export SLP_WORKBENCH_TOKEN="$(cat "$WORKBENCH_TOKEN_FILE")"
fi
# 注入 vite dev 前端（api.ts 读取 import.meta.env.VITE_SLP_TOKEN）
export VITE_SLP_TOKEN="$SLP_WORKBENCH_TOKEN"

start_sidecar() {
  echo "==> 启动 Capability Adapter sidecar ($ADAPTER_HOST:8790)"
  "$VENV" -m uvicorn apps.capability_adapter.app:app \
    --host "$ADAPTER_HOST" --port 8790 \
    --app-dir "$PROJECT_ROOT" &
  SIDECAR_PID=$!
  echo "    PID: $SIDECAR_PID"
}

start_workbench() {
  echo "==> 启动工作台后端 ($WORKBENCH_HOST:8780)"
  "$VENV" -m uvicorn apps.workbench.backend.app:app \
    --host "$WORKBENCH_HOST" --port 8780 \
    --app-dir "$PROJECT_ROOT" &
  WORKBENCH_PID=$!
  echo "    PID: $WORKBENCH_PID"
}

start_frontend() {
  echo "==> 启动前端开发服务器 (127.0.0.1:5173)"
  cd "$SCRIPT_DIR/frontend"
  npm run dev &
  FRONTEND_PID=$!
  echo "    PID: $FRONTEND_PID"
}

cleanup() {
  echo ""
  echo "==> 停止所有服务…"
  for pid in ${SIDECAR_PID:-} ${WORKBENCH_PID:-} ${FRONTEND_PID:-}; do
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
  done
  wait 2>/dev/null || true
  echo "==> 已停止"
}
trap cleanup EXIT INT TERM

TARGET="${1:-all}"

case "$TARGET" in
  sidecar)
    start_sidecar
    wait
    ;;
  workbench)
    start_workbench
    wait
    ;;
  frontend)
    start_frontend
    wait
    ;;
  server)
    start_sidecar
    sleep 2
    start_workbench
    echo ""
    echo "=========================================="
    echo "  SLP 服务端已启动（不启动 Vite）"
    echo "  后端 API: http://$WORKBENCH_HOST:8780"
    echo "  Sidecar:  http://$ADAPTER_HOST:8790"
    echo "  Token:    $WORKBENCH_TOKEN_FILE"
    echo "=========================================="
    wait
    ;;
  all)
    start_sidecar
    sleep 2
    start_workbench
    sleep 1
    start_frontend
    echo ""
    echo "=========================================="
    echo "  SLP 法律工作台已启动"
    echo "  前端:     http://127.0.0.1:5173"
    echo "  后端 API: http://127.0.0.1:8780"
    echo "  Sidecar:  http://127.0.0.1:8790"
    echo "  LLM 代理: http://127.0.0.1:1235/v1"
    echo "=========================================="
    wait
    ;;
  *)
    echo "用法: $0 [sidecar|workbench|server|frontend|all]"
    exit 1
    ;;
esac
