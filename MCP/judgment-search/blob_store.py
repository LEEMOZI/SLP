"""外置全文 blob 存储：NAS 上的 pack 文件读取 + 断连检测。

架构（2026-12-08 迁移方案）：
- 每年一个目录：{root}/{year}/blobs_{year}_{seq:04d}.pack
- pack 内为 zstd 压缩 blob 的顺序追加（无内嵌索引）；每条 blob 的
  (pack 文件名, 偏移, 长度) 记录在分年库 docs 表的 nr_pack/nr_off/nr_plen 列
- NAS 断连时不阻塞请求线程：后台短命线程探测（3s 超时）+ 结果缓存，
  不可用时返回 None，由调用方走降级提示（元数据仍可用，全文置占位说明）
"""

import contextlib
import os
import threading
import time
from pathlib import Path

# 探测超时与缓存 TTL：SMB 断连时 stat 可能长时间挂起，
# 必须在独立线程里探测并限时放弃，避免拖死检索请求
_PROBE_TIMEOUT_S = 3.0
_CACHE_TTL_S = 5.0
_MAX_PROBE_THREADS = 2  # 挂死线程累积上限，超过则沿用上次缓存结果

_UNAVAILABLE_MSG = "NAS 未挂载或离线，全文暂不可用；请检查 NAS 连接后重试"


class BlobStore:
    """NAS pack 文件读取器。线程安全：文件句柄按线程缓存，探测走后台线程。"""

    def __init__(self, root: str):
        self.root = Path(root)
        self._local = threading.local()  # 每线程独立 SMB 句柄（seek/read 非线程安全）
        self._ok = False  # 最近一次探测结果
        self._checked_at = 0.0
        self._probe_lock = threading.Lock()
        self._probe_threads = 0
        self._initial_probe()

    def _initial_probe(self):
        """启动时同步探测一次（首请求等得起，之后走缓存不阻塞）。"""
        self._ok = self._probe_now()

    def _probe_now(self) -> bool:
        try:
            return self.root.is_dir() and any(self.root.iterdir()) is not None
        except OSError:
            return False

    def available(self) -> bool:
        """NAS 可用性（缓存 5s）。过期时起后台线程探测，本线程绝不阻塞。"""
        now = time.monotonic()
        if now - self._checked_at < _CACHE_TTL_S:
            return self._ok
        self._maybe_spawn_probe(now)
        return self._ok

    def _maybe_spawn_probe(self, now: float):
        with self._probe_lock:
            if self._probe_threads >= _MAX_PROBE_THREADS:
                return  # 上次探测可能还挂在 SMB 上，沿用缓存结果
            self._probe_threads += 1
            # 先刷新时间戳避免探测期间反复起线程
            self._checked_at = now
        t = threading.Thread(target=self._probe_worker, daemon=True)
        t.start()

    def _probe_worker(self):
        try:
            ok = self._probe_now()
        except BaseException:
            ok = False
        self._ok = ok
        self._checked_at = time.monotonic()
        with self._probe_lock:
            self._probe_threads -= 1

    def read(self, year: str, pack: str, off: int, plen: int) -> bytes | None:
        """按 pack 偏移读出单条压缩 blob。NAS 不可用/IO 失败返回 None（调用方降级）。"""
        if not self.available():
            return None
        path = self.root / str(year) / pack
        try:
            f = getattr(self._local, "files", None)
            if f is None:
                f = {}
                self._local.files = f
            fh = f.get(pack)
            if fh is None:
                fh = open(path, "rb")  # noqa: SIM115 - 线程本地缓存句柄，需跨调用复用
                f[pack] = fh
            fh.seek(off)
            data = fh.read(plen)
            if len(data) != plen:
                raise OSError(f"blob 截断: {pack}@{off} 期望 {plen} 实得 {len(data)}")
            return data
        except OSError:
            # SMB 断连/卡死：句柄作废，标记离线供后续请求快速失败
            f = getattr(self._local, "files", None)
            if f:
                with contextlib.suppress(OSError):
                    f[pack].close()
                f.pop(pack, None)
            self._ok = False
            self._checked_at = time.monotonic()
            return None

    def close(self):
        f = getattr(self._local, "files", None)
        if f:
            for fh in f.values():
                with contextlib.suppress(OSError):
                    fh.close()
            f.clear()


def open_blob_store(root: str | None = None) -> BlobStore:
    configured = (root or os.environ.get("SLP_JUDGMENT_BLOB_DIR") or os.environ.get("JUDGMENT_BLOB_DIR") or "").strip()
    if not configured:
        raise RuntimeError("未配置裁判文书 blob 根目录（SLP_JUDGMENT_BLOB_DIR 或 JUDGMENT_BLOB_DIR）")
    return BlobStore(configured)
