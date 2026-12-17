"""Shared endpoint constraints for case-bearing generation requests."""

import hashlib
import os
from pathlib import Path

import httpx

MODEL_PATHS = frozenset(("/v1/reviews", "/v1/summaries", "/v1/litigation", "/v1/assistant", "/v1/agent/structured"))


def revision():
    path = Path(os.getenv("SLP_MODEL_CONFIG_FILE", "").strip() or Path.home() / ".slp-workbench" / "model_config.json")
    try:
        return hashlib.sha256(path.read_bytes()).hexdigest()
    except FileNotFoundError:
        return "defaults"


def local_endpoint(value: str) -> bool:
    try:
        url = httpx.URL(value)
        return (
            url.scheme in {"http", "https"}
            and url.host in {"127.0.0.1", "::1", "localhost"}
            and not url.userinfo
            and not url.query
            and not url.fragment
            and "\\" not in value
        )
    except (httpx.InvalidURL, ValueError):
        return False
