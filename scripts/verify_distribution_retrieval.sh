#!/bin/bash
# 验证指定分发包的四类检索与裁判全文。使用临时服务，不读取真实案件与凭据。
set -euo pipefail
[[ $(uname -s) == Darwin ]] || exit 1
artifact=${1:?需要 .app 或 .dmg 路径}
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp -d)"
mounted=0
cleanup() {
    if [[ $mounted == 1 ]]; then
        hdiutil detach "$tmp/image" -quiet || return 1
    fi
    rmdir "$tmp/image" 2>/dev/null || true
    rmdir "$tmp" 2>/dev/null || true
}
trap cleanup EXIT
case "$artifact" in
    *.dmg)
        hdiutil verify "$artifact" -quiet
        hdiutil attach -readonly -nobrowse -mountpoint "$tmp/image" "$artifact" -quiet
        mounted=1
        [[ -L "$tmp/image/Applications" ]]
        app="$tmp/image/SLP.app" ;;
    *.app) app="$artifact" ;;
    *) echo '需要 .dmg 或 .app' >&2; exit 2 ;;
esac
codesign --verify --deep --strict "$app"
bin="$app/Contents/Resources/binaries"
HOME="$tmp" SLP_WORKBENCH_DISABLE_AUTO_BACKUP=1 SLP_MODEL_CONFIG_FILE="$tmp/model.json" \
    SLP_STORAGE_CONFIG_FILE="$tmp/storage.json" python3 "$here/dist_smoke.py" \
    --sidecar "$bin/slp-sidecar" --workbench "$bin/slp-workbench"
