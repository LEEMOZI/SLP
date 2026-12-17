"""Audit a Chroma SQLite copy without initializing a writable Chroma client."""

import argparse
import sqlite3
from contextlib import closing
from pathlib import Path


def verify(path: Path, expected_count: int | None = None):
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("pragma query_only=on")
        db.execute("begin")
        if not any(
            r[2:5] == ("collections", "collection", "id") for r in db.execute("pragma foreign_key_list(segments)")
        ):
            raise ValueError("segments.collection must reference collections.id")
        if db.execute("pragma foreign_key_check").fetchone():
            raise ValueError("foreign key check failed")
        indexed = db.execute("select count(*) from embedding_fulltext_search").fetchone()[0]
        embeddings = db.execute("select count(*) from embeddings").fetchone()[0]
        if not indexed or indexed != embeddings or expected_count is not None and indexed != expected_count:
            raise ValueError("embedding and FTS counts differ from baseline")
        print("indexed", indexed, flush=True)
        for term in ("买卖合同", "违约责任", "民法典"):
            rows = db.execute(
                "select rowid,string_value from embedding_fulltext_search where embedding_fulltext_search match ? limit 10",
                (term,),
            ).fetchall()
            if not rows:
                raise ValueError("empty FTS hit list")
            for row_id, text in rows:
                original = db.execute(
                    "select string_value from embedding_metadata where id=? and key='chroma:document'", (row_id,)
                ).fetchone()
                if term not in text or original != (text,):
                    raise ValueError("FTS text differs from stored source")
            print(term, len(rows), "matched", flush=True)
        if db.execute("pragma integrity_check").fetchall() != [("ok",)]:
            raise ValueError("integrity check failed")
        print("integrity and foreign keys OK")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    parser.add_argument("--expected-count", type=int)
    args = parser.parse_args()
    verify(args.database, args.expected_count)
