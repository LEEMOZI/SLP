#!/bin/bash
# NAS 挂载守护 v2：judgment-search blob 迁移到 NAS 后，卷真掉线时自动重挂。
# v1 教训（2026-12-08）：NAS IO 高压时 ls 探测变慢被误判为掉线，force unmount
# 反复杀死正在写 NAS 的迁移进程制造 EIO 灾难。v2 三项修复：
#   1. 探测带 5s 超时（后台 ls + watcher kill），不再被 IO 压力挂死
#   2. 连续 3 次探测失败才动手（单次失败只记数），彻底排除瞬时抖动误判
#   3. 迁移进程运行期间绝不 unmount（写入中卸载 = EIO 数据灾难）
# launchd 每 60s 调用（com.slp.nas-mount-guard.plist，StartInterval）。

NAS_VOLUME="sata11-138XXXX2122"
MOUNT_POINT="/Volumes/${NAS_VOLUME}"
SMB_URL="smb://13810302122@Z4Pro-JW24._smb._tcp.local/${NAS_VOLUME}"
LOG="${HOME}/Library/Logs/nas-mount-guard.log"
FAIL_COUNT_FILE="/tmp/.nas-guard-failcount"
FAIL_THRESHOLD=3

log() { echo "$(date '+%Y-%m-%d %H:%M:%S') | $1" >> "$LOG"; }

# 防并发
LOCK="/tmp/.nas-mount-guard.lock"
if [ -f "$LOCK" ]; then
    pid=$(cat "$LOCK" 2>/dev/null)
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
        exit 0
    fi
    rm -f "$LOCK" 2>/dev/null
fi
echo $$ > "$LOCK"
trap 'rm -f "$LOCK"' EXIT

# v2-修复3：迁移写入中绝不 unmount（哪怕探测失败也不动手，防 EIO 灾难）
if pgrep -f "migrate_blobs.py" >/dev/null 2>&1; then
    exit 0
fi

# v2-修复1：带超时的探测。ls 挂起在 SMB IO 压力下是常态，5s 无响应算失败
probe() {
    ls "$MOUNT_POINT" >/dev/null 2>&1 &
    local pid=$!
    ( sleep 5; kill $pid 2>/dev/null ) &
    local watcher=$!
    wait $pid 2>/dev/null
    local rc=$?
    kill $watcher 2>/dev/null
    wait $watcher 2>/dev/null
    return $rc
}

if probe; then
    # 探测通过：清零失败计数
    if [ -f "$FAIL_COUNT_FILE" ] && [ "$(cat "$FAIL_COUNT_FILE")" != "0" ]; then
        log "探测恢复（此前误报或瞬时掉线），失败计数清零"
    fi
    echo 0 > "$FAIL_COUNT_FILE"
    exit 0
fi

# 探测失败：累加计数，未达阈值只记录不动手
fails=$(( $(cat "$FAIL_COUNT_FILE" 2>/dev/null || echo 0) + 1 ))
echo $fails > "$FAIL_COUNT_FILE"
if [ "$fails" -lt "$FAIL_THRESHOLD" ]; then
    log "探测失败 $fails/$FAIL_THRESHOLD（可能是瞬时抖动/IO 高压误判），暂不处理"
    exit 0
fi

log "连续 $fails 次探测失败，判定真实掉线，开始重挂: $MOUNT_POINT"

# 清理残缺挂载点与别名卷（挂载点存在但会话已死）
if [ -d "$MOUNT_POINT" ]; then
    diskutil unmount force "$MOUNT_POINT" >>"$LOG" 2>&1 && log "已卸载残卷"
    sleep 2
fi
for alias_dir in /Volumes/${NAS_VOLUME}-*; do
    if [ -d "$alias_dir" ]; then
        rmdir "$alias_dir" 2>/dev/null && log "已清理别名挂载点: $alias_dir"
    fi
done

osascript -e "mount volume \"$SMB_URL\"" >>"$LOG" 2>&1

sleep 8
if probe; then
    echo 0 > "$FAIL_COUNT_FILE"
    log "重挂成功: $MOUNT_POINT"
else
    log "重挂后探测仍失败（NAS 关机/网络不通/凭据被拒），下轮继续"
fi
