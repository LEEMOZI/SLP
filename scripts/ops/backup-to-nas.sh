#!/usr/bin/env bash
# 把 SLP 数据备份到 NAS：SQLite 一致性快照 + 材料原件 + 案件包
#
# 用法：
#   ./scripts/ops/backup-to-nas.sh /Volumes/NAS/slp-backup
#
# 安全约束：
#   - 数据库用 sqlite3 .backup（在线一致快照），绝不直接拷贝运行中的 .db
#   - 只读源目录，不删除源文件；NAS 侧按日期保留，清理交给 NAS 快照策略

set -euo pipefail

DEST="${1:-}"
if [[ -z "$DEST" ]]; then
  echo "用法: $0 <NAS 备份目录>" >&2
  exit 1
fi

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
DATA_DIR="${SLP_WORKBENCH_DATA_DIR:-$HOME/.slp-workbench/dev}"
DB="$DATA_DIR/workbench.db"
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="$DEST/$STAMP"

if [[ ! -f "$DB" ]]; then
  echo "找不到数据库: $DB" >&2
  exit 1
fi

mkdir -p "$TARGET"

echo "[1/4] SQLite 一致性快照"
if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB" ".backup '$TARGET/workbench.db'"
else
  # 没有 sqlite3 CLI 时用 Python 的 backup API
  "$REPO/venv/bin/python" - "$DB" "$TARGET/workbench.db" <<'PY'
import sqlite3, sys
src, dst = sys.argv[1], sys.argv[2]
with sqlite3.connect(src) as source, sqlite3.connect(dst) as target:
    source.backup(target)
print("snapshot ok")
PY
fi

echo "[2/4] 材料原件"
if [[ -d "$DATA_DIR/materials" ]]; then
  rsync -a --delete "$DATA_DIR/materials/" "$TARGET/materials/"
else
  echo "  跳过：未找到 $DATA_DIR/materials"
fi

echo "[3/4] 结构化案件包"
mkdir -p "$TARGET/packages"
"$REPO/venv/bin/python" - "$DB" "$TARGET/packages" <<'PY'
import sqlite3, sys, json
from pathlib import Path
db, out = sys.argv[1], Path(sys.argv[2])
conn = sqlite3.connect(db)
conn.row_factory = sqlite3.Row
rows = conn.execute("SELECT id, name FROM cases").fetchall()
(out / "index.json").write_text(json.dumps([dict(r) for r in rows], ensure_ascii=False, indent=2), encoding="utf-8")
print(f"  {len(rows)} 个案件已登记（完整包请用应用内导出）")
PY

echo "[4/4] 保留策略提示"
echo "  本次备份: $TARGET"
echo "  建议由 NAS 侧负责保留（日备 7 / 周备 4 / 月备 3）"
