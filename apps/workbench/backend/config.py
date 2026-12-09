"""SLP 应用配置（阶段 1.8：配置单一来源）。

打包时读取此文件获取 provider/端点/模型等配置，去掉对 shell .env 的隐式依赖。

用法：
    from config import get_config
    cfg = get_config()
    print(cfg.lm_studio_url)
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass
class AppConfig:
    """应用配置类，所有配置项集中管理。"""

    # 数据目录
    data_dir: str = "~/.slp-workbench/dev"

    # 后端服务
    workbench_port: int = 8780

    # 能力适配器（sidecar）
    capability_adapter_url: str = "http://127.0.0.1:8790"
    capability_adapter_token: str = ""

    # 内部 token（API 鉴权）
    workbench_token: str = ""

    # 检索服务
    law_search_url: str = "http://127.0.0.1:8765/health"
    judgment_search_url: str = "http://127.0.0.1:8766/health"
    session_storage_url: str = "http://127.0.0.1:8767/health"

    # 模型服务
    lm_studio_url: str = "http://127.0.0.1:1234/api/v0/models"
    summary_provider: str = "builtin-extractive"
    default_llm: str = "qwen/qwen3.6-35b-a3b"
    quality_llm: str = "qwen/qwen3.8-27b"

    # 健康检查
    health_timeout: float = 3.0
    data_freshness_days: int = 30

    # 任务演示
    enable_task_demo: bool = False

    # 文件访问授权目录（law-search）
    allowed_roots: list[str] = None  # type: ignore

    def __post_init__(self):
        if self.allowed_roots is None:
            # 默认授权目录
            self.allowed_roots = [
                os.path.expanduser("~/Documents/2-WorkSpace"),
                os.path.expanduser("~/Library/Application Support/CherryStudio/Data/Files"),
                str(Path(__file__).resolve().parent.parent / "MCP" / "law-search"),
                os.path.expanduser("~/Documents/1-SLP/DSH WorkSpace/.dsh-updates"),
            ]


def get_config() -> AppConfig:
    """获取应用配置，优先级：环境变量 > 配置文件 > 默认值。"""
    cfg = AppConfig()

    # 数据目录
    if env := os.getenv("SLP_WORKBENCH_DATA_DIR"):
        cfg.data_dir = env

    # 后端端口
    if env := os.getenv("SLP_WORKBENCH_PORT"):
        cfg.workbench_port = int(env)

    # 能力适配器
    if env := os.getenv("SLP_CAPABILITY_ADAPTER_URL"):
        cfg.capability_adapter_url = env.rstrip("/")
    if env := os.getenv("SLP_CAPABILITY_ADAPTER_TOKEN"):
        cfg.capability_adapter_token = env

    # 内部 token
    if env := os.getenv("SLP_WORKBENCH_TOKEN"):
        cfg.workbench_token = env

    # 检索服务
    if env := os.getenv("SLP_LAW_SEARCH_URL"):
        cfg.law_search_url = env + "/health"
    if env := os.getenv("SLP_JUDGMENT_SEARCH_URL"):
        cfg.judgment_search_url = env + "/health"
    if env := os.getenv("SLP_SESSION_STORAGE_URL"):
        cfg.session_storage_url = env + "/health"

    # 模型服务
    if env := os.getenv("SLP_LM_STUDIO_URL"):
        cfg.lm_studio_url = env + "/api/v0/models"
    if env := os.getenv("SLP_SUMMARY_PROVIDER"):
        cfg.summary_provider = env
    if env := os.getenv("SLP_DEFAULT_LLM"):
        cfg.default_llm = env
    if env := os.getenv("SLP_QUALITY_LLM"):
        cfg.quality_llm = env

    # 健康检查
    if env := os.getenv("SLP_WORKBENCH_HEALTH_TIMEOUT"):
        cfg.health_timeout = float(env)
    if env := os.getenv("SLP_DATA_FRESHNESS_DAYS"):
        cfg.data_freshness_days = int(env)

    # 任务演示
    if os.getenv("SLP_WORKBENCH_ENABLE_TASK_DEMO") == "1":
        cfg.enable_task_demo = True

    # 文件访问授权目录
    if env := os.getenv("LAW_SEARCH_ALLOWED_ROOTS"):
        cfg.allowed_roots = [os.path.expanduser(p.strip()) for p in env.split(os.pathsep) if p.strip()]

    return cfg


# 全局配置实例（单例）
_config: AppConfig | None = None


def config() -> AppConfig:
    """获取全局配置实例（单例）。"""
    global _config
    if _config is None:
        _config = get_config()
    return _config
