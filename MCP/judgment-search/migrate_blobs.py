"""judgment-search 分年库 blob 拆分迁移：SQLite 内嵌 nr_zst → NAS pack 文件。

目的：释放 Mac Studio 本地磁盘（2026-12-08 实测剩余 87GB，91% 已用）。
实测构成（2018 库 30GB）：FTS5 索引 15.4GB + nr_zst blob 9.88GB + 行开销/二级索引 ~4.7GB。
全库 427GB 中 blob 约 130-140GB（占比 31-33%），迁出后磁盘剩余预计回升到 ~200GB。
FTS 索引是检索性能命脉，必须留本地，不迁移。

流程（每库原子迁移，失败可重跑）：
  1. 新建 judgments_YYYY.db.new（docs 表无 nr_zst，新增 nr_pack/nr_off/nr_plen 三列）
  2. 批量读旧库 docs：blob 追加写入 NAS pack（2GB 切片），元数据 INSERT 新库
  3. FTS5 shadow 表（data/docsize/idx/config）从旧库原样拷贝 —— rowid 与 docs.id
     对齐关系不变（新库显式保留 id），索引整体平移，免去重建倒排的 CPU 开销
  4. 内建校验：行数、docsize、blob 抽样 md5 回读比对、FTS 短语抽样命中数对比
  5. 校验通过 → 旧库改名 .fullbak、新库转正；默认删除 .fullbak（磁盘紧张），
     --keep-fullbak 可保留

断点续跑：新库 .new 存在但未完成 → 删除 .new 与对应 pack 重来（单库级别原子）；
progress 表带 blob_migrated 标记的年份自动跳过。

用法（建议 launchd 托管长任务，避免会话结束被回收）：
    python migrate_blobs.py --year 2018      # 先小库试跑验证
    python migrate_blobs.py                  # 全量：按体积从小到大逐库迁移
    python migrate_blobs.py --keep-fullbak   # 校验通过后保留旧库备份
"""

import argparse
import contextlib
import hashlib
import json
import os
import re
import shutil
import sqlite3
import sys
import time
from pathlib import Path

import zstandard

DB_DIR = Path(__file__).parent / "data" / "judgments"


def blob_root() -> Path:
    raw = (os.environ.get("SLP_JUDGMENT_BLOB_DIR") or os.environ.get("JUDGMENT_BLOB_DIR") or "").strip()
    if not raw:
        raise RuntimeError("未配置裁判文书 blob 根目录（SLP_JUDGMENT_BLOB_DIR 或 JUDGMENT_BLOB_DIR）")
    return Path(raw).expanduser()


PACK_MAX_BYTES = 2 * 1024 * 1024 * 1024  # 单 pack 2GB 上限
BATCH = 5000  # 每批行数（blob ~10MB/批）
FTS_SHADOW_TABLES = ("docs_fts_data", "docs_fts_docsize", "docs_fts_idx", "docs_fts_config")
DOC_COLS = "id, ah, ajmc, fy, ssdq, ajlx, slcx, cprq, dsr, ay, fl, nr_zst, nr_len, md5"

NEW_DDL = """
CREATE TABLE IF NOT EXISTS docs (
    id INTEGER PRIMARY KEY,
    ah TEXT, ajmc TEXT, fy TEXT, ssdq TEXT, ajlx TEXT, slcx TEXT,
    cprq TEXT, dsr TEXT, ay TEXT, fl TEXT,
    nr_pack TEXT,   -- 全文所在 NAS pack 文件名（blob 已外置）
    nr_off INTEGER, -- pack 内偏移
    nr_plen INTEGER,-- 压缩 blob 长度
    nr_len INTEGER, -- 全文原长（字符）
    md5 TEXT
);
CREATE VIRTUAL TABLE IF NOT EXISTS docs_fts USING fts5(
    ah, fy, ssdq, ajlx, slcx, dsr, ay, fl, nr,
    content='', contentless_delete=0, tokenize='unicode61'
);
CREATE TABLE IF NOT EXISTS progress (k TEXT PRIMARY KEY, v TEXT);
"""
NEW_INDEXES = (
    "CREATE INDEX IF NOT EXISTS idx_docs_ah ON docs(ah)",
    "CREATE INDEX IF NOT EXISTS idx_docs_fy ON docs(fy)",
    "CREATE INDEX IF NOT EXISTS idx_docs_cprq ON docs(cprq)",
)


def log(msg: str):
    print(f"{time.strftime('%H:%M:%S')} | {msg}", flush=True)


def year_of(db_path: Path) -> str:
    return re.search(r"(\d{4})", db_path.stem).group(1)


def migrated(db_path: Path) -> bool:
    """该库是否已完成 blob 外置迁移。"""
    try:
        con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        try:
            row = con.execute("SELECT v FROM progress WHERE k='blob_migrated'").fetchone()
            return row is not None
        finally:
            con.close()
    except sqlite3.Error:
        return False


def schema_has_blobs(db_path: Path) -> bool:
    """旧库是否仍是内嵌 blob 架构（docs 表有 nr_zst 列）。"""
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    try:
        cols = {r[1] for r in con.execute("PRAGMA table_info(docs)")}
        return "nr_zst" in cols
    finally:
        con.close()


class PackWriter:
    """NAS pack 顺序写入器：写满 2GB 自动切下一个文件。

    写入限流（--throttle，默认开）：NAS SMB 服务在持续吞吐约 45 秒后崩溃
    （2026-12-08 实测两次复现），每写 16MB 暂停 1 秒把有效压力降到 ~1MB/s。
    """

    FLUSH_EVERY = 16 * 1024 * 1024
    PAUSE_S = 1.0

    def __init__(self, year_dir: Path, year: str, throttle: bool = True, resume: dict | None = None):
        self.year_dir = year_dir
        self.year = year
        self.throttle = throttle
        self.session_bytes = 0
        self.fh = None
        self.name = None
        self.size = 0
        if resume:
            # 断点续写：以记录的 pack_size 截断（真实文件可能比记录多尾部半批），
            # 之后顺序追加与 .new docs 的 nr_off 记录严格一致
            self.name = resume["pack_name"]
            self.seq = resume["seq"]
            self.size = resume["pack_size"]
            self.fh = open(year_dir / self.name, "r+b")  # noqa: SIM115 - 持久 pack 写入句柄
            self.fh.seek(self.size)
            self.fh.truncate()
        else:
            self.year_dir.mkdir(parents=True, exist_ok=True)
            self.seq = 0
            self._open_next()

    def _open_next(self):
        self._close()
        self.name = f"blobs_{self.year}_{self.seq:04d}.pack"
        self.fh = open(self.year_dir / self.name, "wb")  # noqa: SIM115 - 持久 pack 写入句柄
        self.size = 0
        self.seq += 1

    def write(self, data: bytes) -> tuple[str, int, int]:
        if self.size + len(data) > PACK_MAX_BYTES:
            self._open_next()
        off = self.size
        self.fh.write(data)
        self.size += len(data)
        if self.throttle:
            self.session_bytes += len(data)
            if self.session_bytes >= self.FLUSH_EVERY:
                self.fh.flush()
                time.sleep(self.PAUSE_S)
                self.session_bytes = 0
        return self.name, off, len(data)

    def _close(self):
        if self.fh:
            self.fh.flush()
            self.fh.close()
            self.fh = None

    def finish(self):
        self._close()


def verify(new_db: Path, old_db: Path, year: str) -> list[str]:
    """迁移校验。返回问题清单（空 = 通过）。"""
    root = blob_root()
    problems = []
    ncon = sqlite3.connect(f"file:{new_db}?mode=ro", uri=True)
    ocon = sqlite3.connect(f"file:{old_db}?mode=ro", uri=True)
    try:
        n_docs = ncon.execute("SELECT COUNT(*), COALESCE(SUM(nr_len),0) FROM docs").fetchone()
        o_docs = ocon.execute("SELECT COUNT(*), COALESCE(SUM(nr_len),0) FROM docs").fetchone()
        if n_docs != o_docs:
            problems.append(f"docs 行数/nr_len 不一致: 新{n_docs} 旧{o_docs}")

        # FTS shadow 表行级一致
        for t in FTS_SHADOW_TABLES:
            try:
                n = ncon.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            except sqlite3.Error as exc:
                problems.append(f"新库缺 shadow 表 {t}: {exc}")
                continue
            o = ocon.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            if n != o:
                problems.append(f"shadow 表 {t} 行数不一致: 新{n} 旧{o}")

        # FTS 抽样：EXISTS 探针对比（COUNT 在千万级库上全扫太慢；
        # docsize 行数一致已是强校验，此处只验证索引可用性与一致性）
        for phrase in ("合 同", "刑 事"):
            try:
                sql = "SELECT EXISTS(SELECT 1 FROM docs_fts WHERE docs_fts MATCH ? LIMIT 1 OFFSET 1000)"
                n = ncon.execute(sql, (f'"{phrase}"',)).fetchone()[0]
                o = ocon.execute(sql, (f'"{phrase}"',)).fetchone()[0]
                if n != o:
                    problems.append(f"FTS 探针不一致 {phrase!r}: 新{n} 旧{o}")
            except sqlite3.Error as exc:
                problems.append(f"FTS 抽样查询失败 {phrase!r}: {exc}")

        # blob 抽样回读：新库 pack → 解压 → md5 对比旧库 docs.md5
        zctx = zstandard.ZstdDecompressor()
        sample_ids = [
            r[0] for r in ncon.execute("SELECT id FROM docs WHERE nr_pack IS NOT NULL ORDER BY RANDOM() LIMIT 20")
        ]
        for rid in sample_ids:
            nr_pack, nr_off, nr_plen, md5 = ncon.execute(
                "SELECT nr_pack, nr_off, nr_plen, md5 FROM docs WHERE id=?", (rid,)
            ).fetchone()
            o_nr = ocon.execute("SELECT nr_zst FROM docs WHERE id=?", (rid,)).fetchone()[0]
            pack_path = root / year / nr_pack
            with open(pack_path, "rb") as f:
                f.seek(nr_off)
                data = f.read(nr_plen)
            if hashlib.md5(zctx.decompress(data)).hexdigest() != md5:
                problems.append(f"blob 回读 md5 不一致: id={rid} pack={nr_pack}@{nr_off}")
            # 旧库内嵌 blob 基线对比（迁移搬运未损坏）
            if hashlib.md5(zctx.decompress(o_nr)).hexdigest() != md5:
                problems.append(f"旧库 blob 基线 md5 不一致: id={rid}")
    finally:
        ncon.close()
        ocon.close()
    return problems


def migrate_year(db_path: Path, keep_fullbak: bool, throttle: bool = True) -> dict:
    """迁移单个年份库。"""
    year = year_of(db_path)
    new_db = db_path.with_suffix(".db.new")
    root = blob_root()
    year_dir = root / year

    if not root.parent.exists():
        raise RuntimeError(f"NAS 未挂载: {root.parent}")

    # 断点续跑（2026-12-08 三次 NAS 半死 + NAS 端莫名清理隐藏文件后定型）：
    # 断点放本地（new_db 同目录 .progress），绝不放 NAS——NAS 端存在未知清理
    # 行为（year_dir 连同 .progress.json 整体消失，ping 正常时发生）。
    # resume 逻辑：本地断点存在但 pack 打不开 → 放弃断点清 NAS 目录全量重来。
    prog_path = new_db.with_suffix(".db.new.progress")
    resume = None
    if prog_path.exists():
        try:
            resume = json.loads(prog_path.read_text())
            log(
                f"[{year}] 发现本地断点: last_id={resume['last_id']} "
                f"pack={resume['pack_name']}@{resume['pack_size']}, 续传"
            )
        except Exception as exc:
            prog_path.unlink(missing_ok=True)
            log(f"[{year}] 本地断点损坏已丢弃，全量重来: {exc}")

    if new_db.exists() and not resume:
        new_db.unlink()
        for stale in (Path(str(new_db) + "-wal"), Path(str(new_db) + "-shm")):
            stale.unlink(missing_ok=True)
    if year_dir.exists() and not resume:
        shutil.rmtree(year_dir)

    # WAL 残留检查：旧库建库时已 checkpoint(TRUNCATE)，wal 应为 0 字节；
    # 非 0 说明有未落盘数据，中止该库迁移（避免切换后丢数据）
    wal = db_path.with_suffix(".db-wal")
    if wal.exists() and wal.stat().st_size > 0:
        raise RuntimeError(
            f"[{year}] WAL 残留 {wal.stat().st_size}B 未 checkpoint，请先手动处理（打开该库执行 wal_checkpoint）再迁移"
        )

    t0 = time.time()
    ocon = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    ocon.execute("PRAGMA cache_size=-262144")  # 256MB，仅读
    ncon = sqlite3.connect(new_db)
    for p in (
        "PRAGMA journal_mode=WAL",
        "PRAGMA synchronous=OFF",
        "PRAGMA cache_size=-262144",
        "PRAGMA temp_store=MEMORY",
    ):
        ncon.execute(p)

    try:
        pack = PackWriter(year_dir, year, throttle, resume)
    except (FileNotFoundError, OSError) as exc:
        # 断点指向的 pack 在 NAS 上已不存在（NAS 端曾整体清空 year_dir）
        # → 断点作废，清掉本地 .new 全量重来
        log(f"[{year}] 断点 pack 丢失（{exc}），作废断点全量重来")
        resume = None
        prog_path.unlink(missing_ok=True)
        ncon.close()
        new_db.unlink(missing_ok=True)
        for stale in (Path(str(new_db) + "-wal"), Path(str(new_db) + "-shm")):
            stale.unlink(missing_ok=True)
        if year_dir.exists():
            shutil.rmtree(year_dir)
        ncon = sqlite3.connect(new_db)
        for p in (
            "PRAGMA journal_mode=WAL",
            "PRAGMA synchronous=OFF",
            "PRAGMA cache_size=-262144",
            "PRAGMA temp_store=MEMORY",
        ):
            ncon.execute(p)
    ncon.executescript(NEW_DDL)
    total, blob_bytes = 0, 0
    if resume:
        total = resume["total"]
        blob_bytes = resume["blob_bytes"]
        ncon.execute("DELETE FROM docs WHERE id > ?", (resume["last_id"],))
        ncon.commit()
    try:
        if resume:
            cur = ocon.execute(f"SELECT {DOC_COLS} FROM docs WHERE id > ? ORDER BY id", (resume["last_id"],))
        else:
            cur = ocon.execute(f"SELECT {DOC_COLS} FROM docs ORDER BY id")
        while True:
            rows = cur.fetchmany(BATCH)
            if not rows:
                break
            params = []
            for rid, ah, ajmc, fy, ssdq, ajlx, slcx, cprq, dsr, ay, fl, nr_zst, nr_len, md5 in rows:
                if nr_zst is None:
                    params.append(
                        (rid, ah, ajmc, fy, ssdq, ajlx, slcx, cprq, dsr, ay, fl, None, None, None, nr_len, md5)
                    )
                else:
                    blob_bytes += len(nr_zst)
                    pname, off, plen = pack.write(nr_zst)
                    params.append(
                        (rid, ah, ajmc, fy, ssdq, ajlx, slcx, cprq, dsr, ay, fl, pname, off, plen, nr_len, md5)
                    )
                total += 1
            ncon.executemany(
                "INSERT INTO docs(id,ah,ajmc,fy,ssdq,ajlx,slcx,cprq,dsr,ay,fl,"
                "nr_pack,nr_off,nr_plen,nr_len,md5) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                params,
            )
            # 每批 commit + 原子写本地断点（NAS 半死后重跑只损失最后一个
            # BATCH；进度写失败绝不杀迁移——它只是辅助，丢了重做一批）
            ncon.commit()
            prog = {
                "last_id": rows[-1][0],
                "total": total,
                "blob_bytes": blob_bytes,
                "pack_name": pack.name,
                "pack_size": pack.size,
                "seq": pack.seq,
                "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
            }
            try:
                tmp = prog_path.with_suffix(".progress.tmp")
                tmp.write_text(json.dumps(prog))
                tmp.replace(prog_path)
            except OSError as exc:
                log(f"[{year}] 进度写入失败（忽略，下一批重试）: {exc}")

        # FTS shadow 表整体平移（rowid/块号与旧库一致，索引免重建）。
        # 新库空 FTS5 自带初始结构行（如 data 表 id=1），必须 OR REPLACE 覆盖，
        # 否则与旧库 shadow 行主键冲突。
        ncon.execute(f"ATTACH DATABASE '{db_path}' AS src")
        for t in FTS_SHADOW_TABLES:
            ncon.execute(f"INSERT OR REPLACE INTO main.{t} SELECT * FROM src.{t}")
        ncon.commit()
        ncon.execute("DETACH DATABASE src")

        # 二级索引重建（顺序建比逐行维护快）
        for ddl in NEW_INDEXES:
            ncon.execute(ddl)

        # progress 标记
        o_done = ocon.execute("SELECT v FROM progress WHERE k='done'").fetchone()
        if o_done:
            ncon.execute("INSERT OR REPLACE INTO progress VALUES('done',?)", (o_done[0],))
        ncon.execute(
            "INSERT OR REPLACE INTO progress VALUES('blob_migrated',?)",
            (f"{blob_bytes}|{root}|{time.strftime('%Y-%m-%d %H:%M:%S')}",),
        )
        ncon.commit()
        ncon.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    finally:
        # 清理失败不得掩盖原始迁移错误（21:12 事故：原始 NAS 错误被
        # flush of closed file 覆盖，误导排查方向）
        with contextlib.suppress(Exception):
            pack.finish()
        ncon.close()
        ocon.close()

    # ── 校验 ──
    problems = verify(new_db, db_path, year)
    if problems:
        new_db.unlink(missing_ok=True)
        prog_path.unlink(missing_ok=True)
        shutil.rmtree(year_dir, ignore_errors=True)
        raise RuntimeError(f"[{year}] 校验失败（.new 与 pack 已清除）: {problems}")

    # ── 原子切换 ──
    fullbak = db_path.with_suffix(".db.fullbak")
    old_size = db_path.stat().st_size
    db_path.rename(fullbak)
    new_db.rename(db_path)
    prog_path.unlink(missing_ok=True)  # 迁移完成，断点作废
    # 残留 journal 文件清理（旧库 wal 已确认 0 字节；新库 wal 已 checkpoint TRUNCATE）
    for stale in (
        db_path.with_suffix(".db-wal"),
        db_path.with_suffix(".db-shm"),
        Path(str(new_db) + "-wal"),
        Path(str(new_db) + "-shm"),
        Path(str(new_db) + "-wal-journal"),
    ):
        if stale.exists():
            stale.unlink()
    if not keep_fullbak:
        fullbak.unlink()
    new_size = db_path.stat().st_size / 1e9
    elapsed = time.time() - t0
    return {
        "year": year,
        "docs": total,
        "blob_gb": round(blob_bytes / 1e9, 2),
        "old_gb": round(old_size / 1e9, 2),
        "new_gb": round(new_size, 2),
        "min": round(elapsed / 60, 1),
        "fullbak": "kept" if keep_fullbak else "deleted",
    }


def main():
    ap = argparse.ArgumentParser(description="judgment-search blob 拆分迁移")
    ap.add_argument("--year", help="只迁移指定年份")
    ap.add_argument("--keep-fullbak", action="store_true", help="校验通过后保留旧库备份")
    ap.add_argument("--no-throttle", action="store_true", help="关闭 NAS 写入限流")
    args = ap.parse_args()

    if not DB_DIR.exists():
        print(f"❌ 库目录不存在: {DB_DIR}")
        sys.exit(1)
    try:
        root = blob_root()
    except RuntimeError as exc:
        print(f"❌ {exc}")
        sys.exit(1)
    if not root.parent.exists():
        print(f"❌ NAS 未挂载: {root.parent}")
        sys.exit(1)

    dbs = sorted(DB_DIR.glob("judgments_*.db"))
    targets = []
    for p in dbs:
        if args.year and year_of(p) != args.year:
            continue
        if migrated(p):
            log(f"[{year_of(p)}] 已迁移，跳过")
            continue
        if not schema_has_blobs(p):
            log(f"[{year_of(p)}] 无 nr_zst 列（非内嵌架构），跳过")
            continue
        targets.append((p.stat().st_size, p))
    # 从小到大：先验证流程，腾出空间后再啃大库（2020 库 111GB）
    targets.sort()

    log(
        f"待迁移 {len(targets)} 个年份库（从小到大），fullbak 策略: "
        + ("保留" if args.keep_fullbak else "校验通过即删")
    )
    results = []
    for _, p in targets:
        year = year_of(p)
        try:
            stats = migrate_year(p, args.keep_fullbak, not args.no_throttle)
            results.append(stats)
            log(f"✅ [{year}] {stats}")
            import subprocess

            df = (
                subprocess.run(["df", "-g", "/System/Volumes/Data"], capture_output=True, text=True)
                .stdout.splitlines()[-1]
                .split()
            )
            log(f"   磁盘剩余 {df[3]}GB")
        except Exception as exc:
            log(f"❌ [{year}] 失败: {exc}")
            results.append({"year": year, "status": "failed", "error": str(exc)})

    print("\n========== 迁移汇总 ==========")
    for r in results:
        print(r)


if __name__ == "__main__":
    main()
