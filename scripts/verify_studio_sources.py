"""Read-only Studio preflight. Fail on mislabeled, empty or untraceable search results."""

import os
import sys
from pathlib import Path

import httpx


def verify(client, token):
    failures = []
    samples = {"law": "买卖合同价款支付", "guiding_cases": "买卖合同违约责任", "reference": "合同审查操作指引"}
    for source, query in samples.items():
        try:
            response = client.post(
                "/search",
                headers={"Authorization": "Bearer " + token},
                json={"question": query, "source": source, "limit": 1},
            )
            response.raise_for_status()
            body = response.json()
            if not isinstance(body, dict) or body.get("source") != source or body.get("status") != "success":
                raise ValueError("source/status mismatch")
            hits = body.get("results")
            if not isinstance(hits, list) or len(hits) != 1:
                raise ValueError("missing hit")
            first = hits[0]
            meta = first.get("metadata") or {}
            if not first.get("source_ref") and not any(meta.get(k) for k in ("chunk_id", "id", "document_id")):
                raise ValueError("no source reference")
            if not first.get("locator") and not (
                first.get("page")
                or first.get("article")
                or meta.get("page_number")
                or meta.get("section")
                or meta.get("article")
            ):
                raise ValueError("no locator")
            print(source, "OK")
        except (httpx.HTTPError, ValueError, TypeError, AttributeError) as error:
            failures.append(source)
            print(
                source, "FAILED", type(error).__name__, str(error) if type(error) is ValueError else "", file=sys.stderr
            )
    return int(bool(failures))


if __name__ == "__main__":
    token_path = Path(os.environ.get("SLP_LAW_SEARCH_TOKEN_FILE", Path.home() / ".slp/tokens/law-search.token"))
    credential = token_path.read_text().strip()
    if not credential:
        raise SystemExit("missing credential")
    with httpx.Client(base_url="http://127.0.0.1:8765", trust_env=False, timeout=60) as http:
        sys.exit(verify(http, credential))
