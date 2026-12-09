"""数据库连接工具：统一开启 foreign_keys 和 busy_timeout。"""

import sqlite3
from contextlib import contextmanager
from pathlib import Path


def connect(
    db_path: Path | str,
    *,
    timeout: float = 5.0,
    foreign_keys: bool = True,
    busy_timeout: int = 5000,
):
    """统一的数据库连接上下文管理器。

    Args:
        db_path: 数据库文件路径
        timeout: 连接超时（秒）
        foreign_keys: 是否开启外键约束（默认开启）
        busy_timeout: 忙等待超时（毫秒），避免并发冲突

    Returns:
        contextmanager: 数据库连接上下文管理器，自动提交/回滚

    Usage:
        with connect(db_path) as conn:
            conn.execute(...)
    """
    return _connect_impl(db_path, timeout=timeout, foreign_keys=foreign_keys, busy_timeout=busy_timeout)


@contextmanager
def _connect_impl(db_path: Path | str, *, timeout: float, foreign_keys: bool, busy_timeout: int):
    connection = sqlite3.connect(str(db_path), timeout=timeout)
    connection.row_factory = sqlite3.Row

    if foreign_keys:
        connection.execute("PRAGMA foreign_keys=ON")
    if busy_timeout > 0:
        connection.execute(f"PRAGMA busy_timeout={busy_timeout}")

    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def check_foreign_keys(connection: sqlite3.Connection) -> list[tuple]:
    """检查外键约束违规，返回违规行列表。

    用于诊断和测试：PRAGMA foreign_key_check 返回空列表表示无违规。
    """
    return connection.execute("PRAGMA foreign_key_check").fetchall()
