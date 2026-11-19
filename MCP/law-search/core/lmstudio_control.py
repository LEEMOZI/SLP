"""LM Studio 模型驻留控制。

64 GB 统一内存下，qwen/qwen3.6-35b-a3b 与 qwen/qwen3.8-27b 无法同时以
128K 常驻：LM Studio 的内存护栏会直接拒绝加载第二个模型（HTTP 400，
约 0.02 秒返回），并不会自动换出已驻留模型。

因此请求质量模型（27B）前，必须显式卸载当前驻留的 LLM，再加载目标模型。
本模块用 `lms` CLI 完成卸载/加载，供 LMStudioLocalProvider 在
auto_swap=True 时调用。
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import threading
import time
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

LM_STUDIO_API_BASE = os.environ.get(
    "LM_STUDIO_API_BASE",
    "http://127.0.0.1:1234",
)

LMS_BIN = Path(
    os.environ.get(
        "LMS_BIN",
        str(Path.home() / ".cache/lm-studio/bin/lms"),
    )
)

SWAP_TIMEOUT_SEC = int(os.environ.get("LM_STUDIO_SWAP_TIMEOUT_SEC", "300"))
PARALLEL = int(os.environ.get("LM_STUDIO_PARALLEL", "4"))
TTL_SEC = int(os.environ.get("LM_STUDIO_TTL_SEC", "0"))

# 单模型加载档案：LM Studio 按「权重 + KV cache」估算峰值内存，超限直接拒绝加载。
# Gemma 4 31B 在 128K 上下文 × 4 并行下需约 54.8 GB，64 GB 机器必然被拒；
# 实测 64K × 2 并行仅占 17.6 GB，可正常加载。
# ttl 用于空闲自动卸载（默认 0 = 关闭，仅由换模显式卸载释放驻留模型）。
# 所有本地模型均配置 ttl：生成结束后超过空闲时间即自动卸载，
# 从而实现「所有模型按需加载」——不再常驻内存、不再被默认常驻模型占用。
MODEL_PROFILES: Dict[str, Dict[str, int]] = {
    "google/gemma-4-31b-qat": {"context": 65536, "parallel": 2, "ttl": 1800},
    "qwen/qwen3.6-35b-a3b": {"context": 131072, "ttl": 1800},
    "qwen/qwen3.8-27b": {"context": 131072, "ttl": 1800},
}

_SWAP_LOCK = threading.Lock()

# 各 base model id 的最近一次「实际使用」时间戳（monotonic）。
_LAST_USED: Dict[str, float] = {}


def _touch(model_id: str, at: Optional[float] = None) -> None:
    """记录模型最近一次使用时间（空闲卸载判定依据）。"""
    _LAST_USED[model_id] = float(at) if at is not None else time.monotonic()


def _request_json(path: str, timeout: float = 10.0) -> Dict[str, Any]:
    with urllib.request.urlopen(
        LM_STUDIO_API_BASE + path, timeout=timeout
    ) as resp:
        return json.loads(resp.read().decode())


def base_model_id(model_id: str) -> str:
    """去掉 LM Studio 的实例后缀（qwen/xxx:2 → qwen/xxx）。"""
    return (model_id or "").split(":", 1)[0]


def list_loaded_llms() -> List[Dict[str, Any]]:
    """当前已加载 / 加载中的 LLM、VLM（排除 embedding）。"""
    data = _request_json("/api/v0/models")
    return [
        item
        for item in data.get("data", [])
        if item.get("type") != "embeddings"
        and item.get("state") in ("loaded", "loading")
    ]


def _lms(*args: str, timeout: Optional[int] = None) -> None:
    if not LMS_BIN.exists():
        raise RuntimeError(f"lms CLI 不存在: {LMS_BIN}")
    proc = subprocess.run(
        [str(LMS_BIN), *args],
        capture_output=True,
        text=True,
        timeout=timeout or SWAP_TIMEOUT_SEC,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()[:300]
        raise RuntimeError(f"lms {' '.join(args)} 失败: {detail}")


def _unload(model_id: str) -> None:
    logger.info("LM Studio swap | unload %s", model_id)
    try:
        _lms("unload", model_id, timeout=60)
    except Exception as exc:
        logger.warning("LM Studio swap | unload %s failed: %s", model_id, exc)


def _load(
    model_id: str,
    context_length: int,
    parallel: int = PARALLEL,
    ttl: int = TTL_SEC,
) -> None:
    logger.info(
        "LM Studio swap | load %s @ %s ctx, parallel=%s（约 10s）",
        model_id,
        context_length,
        parallel,
    )
    _LAST_USED[model_id] = time.monotonic()
    load_args = [
        "load",
        model_id,
        "-c",
        str(context_length),
        "--gpu",
        "max",
        "--parallel",
        str(parallel),
    ]
    if ttl > 0:
        load_args += ["--ttl", str(ttl)]
    load_args.append("-y")
    _lms(*load_args, timeout=SWAP_TIMEOUT_SEC)


def _load_with_retry(
    model_id: str,
    context_length: int,
    parallel: int,
    ttl: int,
) -> None:
    """内存守护栏拒绝时，降一档上下文/并行再试一次。"""
    try:
        _load(model_id, context_length, parallel, ttl)
        return
    except RuntimeError as exc:
        if "insufficient system resources" not in str(exc).lower():
            raise
        retry_ctx = max(8192, context_length // 2)
        logger.warning(
            "LM Studio swap | %s 在 %s ctx 内存不足，降级到 %s ctx / parallel=1",
            model_id,
            context_length,
            retry_ctx,
        )
        _load(model_id, retry_ctx, 1, ttl)


def ensure_model_loaded(model: str, context_length: int) -> bool:
    """确保 model 以 >= context_length 驻留；必要时卸载其它 LLM 腾内存。

    空闲卸载策略（所有本地模型均按需加载）：
        - 每个已驻留模型记录最近一次使用时间；
        - 超过其 ttl（MODEL_PROFILES / LM_STUDIO_TTL_SEC）未使用的，
          自动卸载，释放显存/内存，供后续其他模型按需加载；
        - 换模时（目标模型未驻留或上下文不足）显式卸载当前驻留模型。

    Returns:
        True  → 发生过换模（本次调用会额外耗时约 10s）
        False → 目标模型已按足够上下文驻留，无需换模
    """
    target = base_model_id(model)

    profile = MODEL_PROFILES.get(target, {})
    max_context = int(profile.get("context") or 0)
    if max_context and context_length > max_context:
        logger.info(
            "LM Studio swap | %s 档案上限 %s ctx（请求 %s）",
            target,
            max_context,
            context_length,
        )
        context_length = max_context
    parallel = int(profile.get("parallel") or PARALLEL)
    ttl = int(profile.get("ttl") or TTL_SEC)

    with _SWAP_LOCK:
        loaded = list_loaded_llms()
        now = time.monotonic()

        # ---- 空闲卸载：超过各自 ttl 的驻留模型自动卸载，实现按需加载 ----
        for item in loaded:
            item_id = str(item.get("id") or "")
            item_base = base_model_id(item_id)
            if item_base == target:
                continue
            item_profile = MODEL_PROFILES.get(item_base, {})
            item_ttl = int(item_profile.get("ttl") or TTL_SEC)
            if item_ttl <= 0:
                continue
            last_used = _LAST_USED.get(item_base) or _LAST_USED.get(item_id) or 0.0
            idle_for = now - last_used
            if idle_for > item_ttl:
                logger.info(
                    "LM Studio swap | idle unload %s（空闲 %.0fs > ttl %ss）",
                    item_id,
                    idle_for,
                    item_ttl,
                )
                _unload(item_id)

        for item in loaded:
            if base_model_id(str(item.get("id") or "")) != target:
                continue
            loaded_ctx = int(item.get("loaded_context_length") or 0)
            if loaded_ctx >= context_length:
                _touch(target)
                return False
            logger.info(
                "LM Studio swap | %s 上下文 %s < %s，重载",
                item.get("id"),
                loaded_ctx,
                context_length,
            )
            _unload(item["id"])
            _load_with_retry(target, context_length, parallel, ttl)
            return True

        for item in loaded:
            _unload(item["id"])

        _load_with_retry(target, context_length, parallel, ttl)
        return True
