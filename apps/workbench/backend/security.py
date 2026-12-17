"""阶段 1.4：工作台 API 内部 token + Host 校验（路线图 1.4 / 审计 §6.3）。

威胁模型与对策：
- DNS rebinding：恶意域名解析到 127.0.0.1 后浏览器带着攻击者 Host 发请求
  → Host 不在白名单一律 403；
- API 使用 X-SLP-Token，交付下载兼容同一凭据的 Bearer 形式。
- 桌面分发入口要求启动凭据，隔离的测试实例可关闭验证。
"""

from __future__ import annotations

import os
import secrets

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

TOKEN_HEADER = "X-SLP-Token"

# 生产默认白名单：后端只监听 127.0.0.1:8780，合法 Host 只有回环地址。
# 测试/特殊部署可用 SLP_WORKBENCH_ALLOWED_HOSTS（逗号分隔）覆盖。
DEFAULT_ALLOWED_HOSTS = frozenset({"127.0.0.1:8780", "localhost:8780", "127.0.0.1", "localhost"})

# Tauri WebView 与本地 Web 调试页的 Origin。远程模式仍是 Tauri 自定义协议 Origin。
DEFAULT_ALLOWED_ORIGINS = frozenset(
    {
        "tauri://localhost",
        "http://tauri.localhost",
        "https://tauri.localhost",
        "http://127.0.0.1:5173",
        "http://localhost:5173",
        "http://127.0.0.1:1420",
        "http://localhost:1420",
    }
)


def resolve_internal_token() -> str:
    """内部 token：环境变量注入，空串表示未配置（跳过 /api token 校验）。"""
    return os.getenv("SLP_WORKBENCH_TOKEN", "").strip()


def resolve_allowed_hosts() -> frozenset[str]:
    raw = os.getenv("SLP_WORKBENCH_ALLOWED_HOSTS", "").strip()
    if not raw:
        return DEFAULT_ALLOWED_HOSTS
    return frozenset(host.strip() for host in raw.split(",") if host.strip())


def resolve_allowed_origins() -> frozenset[str]:
    raw = os.getenv("SLP_WORKBENCH_ALLOWED_ORIGINS", "").strip()
    if not raw:
        return DEFAULT_ALLOWED_ORIGINS
    return frozenset(origin.strip() for origin in raw.split(",") if origin.strip())


def install_security_middleware(app: FastAPI, *, token: str, allowed_hosts: frozenset[str]) -> None:
    """注册 Host 校验 + /api token 校验中间件。

    注意：应在 security_headers 中间件之前注册（后注册者在外层），
    使 401/403 响应也能带上安全头。
    """

    @app.middleware("http")
    async def security_gate(request: Request, call_next):
        host = request.headers.get("host", "")
        if host not in allowed_hosts:
            return JSONResponse({"detail": "Host 不在白名单"}, status_code=403)

        path = request.url.path
        if token and path.startswith("/api"):
            provided = request.headers.get(TOKEN_HEADER, "")
            if not provided and path.startswith("/api/deliveries/") and path.endswith("/download"):
                scheme, _, value = request.headers.get("Authorization", "").partition(" ")
                if scheme.lower() == "bearer":
                    provided = value
            if not provided or not secrets.compare_digest(provided.encode(), token.encode()):
                return JSONResponse({"detail": "缺少或无效的内部 token"}, status_code=401)

        return await call_next(request)
