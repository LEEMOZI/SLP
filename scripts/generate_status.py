#!/usr/bin/env python3
"""生成 PROJECT_STATUS.md（R1 安全项 8：状态清单脚本化）。

只输出机器可取证的事实（版本、服务拓扑、健康结果、安全基线核对），
叙述性内容一律链接到权威文档（DEVELOPMENT_PLAN.md / THIRD_PARTY_COMPONENTS.md /
MCP_PERMISSIONS.md），不再手工维护第二份结论。

用法：
    python3 scripts/generate_status.py               # 生成（健康探测默认跳过）
    python3 scripts/generate_status.py --live        # 生成 + 实测各服务 /health
    python3 scripts/generate_status.py --check       # 与仓库内文件比对（CI 用）
                                                 # 时间戳与提交行视为易变，不参与比对
退出码：--check 不一致时为 1。
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
from datetime import datetime, UTC
from pathlib import Path
from urllib import request as urlrequest
from urllib.error import URLError

PROJECT_ROOT = Path(__file__).resolve().parent.parent
REGISTRY = PROJECT_ROOT / "MCP" / "harness" / "mcp_registry.json"
TAURI_CONF = PROJECT_ROOT / "apps" / "workbench" / "frontend" / "src-tauri" / "tauri.conf.json"
BACKEND_APP = PROJECT_ROOT / "apps" / "workbench" / "backend" / "app.py"
ADAPTER_APP = PROJECT_ROOT / "apps" / "capability_adapter" / "app.py"
BUILD_YML = PROJECT_ROOT / ".github" / "workflows" / "build.yml"
INSTALL_SH = PROJECT_ROOT / "MCP" / "harness" / "install_mcp.sh"
TARGET = PROJECT_ROOT / "PROJECT_STATUS.md"

# 与 backend/health.py 的默认目标一致（健康探测用）
LIVE_PROBES = {
    "law-search": "http://127.0.0.1:8765/health",
    "judgment-search": "http://127.0.0.1:8766/health",
    "session-storage": "http://127.0.0.1:8767/health",
    "workbench-backend": "http://127.0.0.1:8780/api/readiness",
    "lm-studio": "http://127.0.0.1:1234/api/v0/models",
}

OPS_CHEATSHEET = """```bash
# 重启服务（launchctl load 在新版 macOS 已废弃，用 kickstart）
launchctl kickstart -k gui/501/com.law-agent.cloud
launchctl kickstart -k gui/501/com.judgment-search.cloud
launchctl kickstart -k gui/501/com.session-storage.cloud

# 健康检查（本机 / Tailscale）
curl http://127.0.0.1:8765/health   # law-search
curl http://127.0.0.1:8766/health   # judgment-search
curl http://127.0.0.1:8767/health   # session-storage
curl http://127.0.0.1:8780/api/readiness   # workbench 后端（健康四状态）

# 增量入库（每日 03:30 自动执行，也可手动触发）
launchctl kickstart -k gui/501/com.law-agent.ingest
```"""


def _read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def _regex_version(path: Path, pattern: str, default: str = "未知") -> str:
    try:
        match = re.search(pattern, _read_text(path))
    except OSError:
        return default
    return match.group(1) if match else default


def collect_versions() -> list[tuple[str, str]]:
    rows: list[tuple[str, str]] = []
    try:
        tauri = json.loads(_read_text(TAURI_CONF))
        rows.append(("桌面 APP（Tauri）", tauri.get("version", "未知")))
    except (OSError, ValueError):
        rows.append(("桌面 APP（Tauri）", "未知"))
    rows.append(
        (
            "workbench 后端（FastAPI）",
            _regex_version(BACKEND_APP, r'FastAPI\(title="[^"]*", version="([^"]+)"'),
        )
    )
    rows.append(
        (
            "capability_adapter（sidecar）",
            _regex_version(ADAPTER_APP, r'APP_VERSION\s*=\s*"([^"]+)"'),
        )
    )
    return rows


def collect_git() -> tuple[str, str]:
    def run(*args: str) -> str:
        try:
            return subprocess.run(
                ["git", *args],
                cwd=PROJECT_ROOT,
                capture_output=True,
                text=True,
                timeout=10,
            ).stdout.strip()
        except (OSError, subprocess.TimeoutExpired):
            return "未知"

    branch = run("rev-parse", "--abbrev-ref", "HEAD") or "未知"
    commit = run("log", "-1", "--format=%h %cs") or "未知"
    return branch, commit


def collect_services() -> list[dict]:
    try:
        registry = json.loads(_read_text(REGISTRY))
    except (OSError, ValueError):
        return []
    services = []
    for name, srv in registry.get("mcpServers", {}).items():
        tools = (srv.get("capabilities") or {}).get("tools") or []
        endpoint = srv.get("url") or ("stdio: " + srv.get("command", ""))
        attach = srv.get("attach_to") or {}
        services.append(
            {
                "name": name,
                "transport": srv.get("transport", "stdio"),
                "endpoint": endpoint,
                "tools": len(tools),
                "attach": sum(1 for v in attach.values() if v),
            }
        )
    return services


def collect_plists() -> list[str]:
    return sorted(str(p.relative_to(PROJECT_ROOT)) for p in PROJECT_ROOT.glob("MCP/**/com.*.plist"))


def collect_security_checks() -> list[tuple[str, bool, str]]:
    """安全基线核对：全部从仓库文件实读，不凭记忆断言。"""
    checks: list[tuple[str, bool, str]] = []

    registry_text = _read_text(REGISTRY)
    re.findall(r"(?<!\$\{ENV:)(?:Bearer )?[A-Za-z0-9_\-]{16,}", registry_text)
    # 排除 URL/schema 里的正常长串（只看 Authorization 头部值）
    auth_lines = [line.strip() for line in registry_text.splitlines() if '"Authorization"' in line]
    bad_auth = [line for line in auth_lines if "${ENV:" not in line]
    checks.append(
        (
            "registry 请求头仅用 ${ENV:*} 占位符",
            not bad_auth,
            f"{len(auth_lines)} 个 Authorization 头" + ("，存在明文！" if bad_auth else ""),
        )
    )

    plist_files = collect_plists()
    # R1 规则只约束"非回环监听"的网络服务（*.cloud.plist）；
    # 本地任务（ingest 批处理、lmstudio 健康巡检、:1235 回环代理）不需要 token。
    listener_plists = [p for p in plist_files if p.endswith(".cloud.plist")]
    with_token = sum(1 for p in listener_plists if "--auth-token-from-file" in _read_text(PROJECT_ROOT / p))
    checks.append(
        (
            "网络服务 plist 使用 --auth-token-from-file",
            bool(listener_plists) and with_token == len(listener_plists),
            f"{with_token}/{len(listener_plists)} 个 *.cloud.plist（本地任务类 plist 不适用）",
        )
    )

    try:
        tauri = json.loads(_read_text(TAURI_CONF))
        csp = tauri.get("app", {}).get("security", {}).get("csp")
        checks.append(("tauri.conf CSP 非空", bool(csp), f"csp={str(csp)[:40]}…"))
    except (OSError, ValueError):
        checks.append(("tauri.conf CSP 非空", False, "读取失败"))

    build_text = _read_text(BUILD_YML) if BUILD_YML.exists() else ""
    checks.append(("CI 含 gitleaks 扫描", "gitleaks" in build_text, "build.yml"))

    install_text = _read_text(INSTALL_SH) if INSTALL_SH.exists() else ""
    checks.append(
        (
            "install_mcp.sh 权限校验（禁写/破坏性工具声明）",
            "FORBIDDEN_TOOLS" in install_text,
            "R1 安全项 9",
        )
    )
    return checks


def probe_live() -> list[tuple[str, str, str]]:
    results = []
    for name, url in LIVE_PROBES.items():
        started = time.monotonic()
        try:
            with urlrequest.urlopen(url, timeout=2) as response:
                body = response.read(400).decode("utf-8", "replace")
                latency = round((time.monotonic() - started) * 1000)
                results.append((name, "healthy", f"{latency}ms · {body.strip()[:80]}"))
        except (URLError, OSError, TimeoutError) as error:
            results.append((name, "unavailable", str(error)[:80]))
    return results


def render(live: bool) -> str:
    generated_at = datetime.now(UTC).strftime("%Y-%m-%d %H:%M UTC")
    branch, commit = collect_git()
    lines: list[str] = []
    lines.append("# SLP 项目状态（自动生成）\n")
    lines.append(
        f"> 本文件由 `scripts/generate_status.py` 于 {generated_at} 生成——**勿手工编辑**；\n"
        "> 叙述性内容见 `DEVELOPMENT_PLAN.md`（路线与执行状态）、`THIRD_PARTY_COMPONENTS.md`（合规）、\n"
        "> `MCP_PERMISSIONS.md`（MCP 权限台账）、`docs/reports/PROJECT_STATUS_2026-10-12_archived.md`（历史存档）。\n"
    )
    lines.append("## 1. 版本与构建\n")
    lines.append("| 组件 | 版本 |")
    lines.append("|---|---|")
    for name, version in collect_versions():
        lines.append(f"| {name} | {version} |")
    lines.append(f"| 生成基线提交 | {branch} · {commit} |\n")

    services = collect_services()
    lines.append("## 2. 服务拓扑（来自 mcp_registry.json）\n")
    lines.append("| 服务 | 传输 | 端点 | 工具数 | 接入客户端数 |")
    lines.append("|---|---|---|---|---|")
    for srv in services:
        endpoint = srv["endpoint"]
        if len(endpoint) > 60:
            endpoint = endpoint[:57] + "…"
        lines.append(f"| {srv['name']} | {srv['transport']} | `{endpoint}` | {srv['tools']} | {srv['attach']} |")
    lines.append(
        "\n工作台链路：桌面 APP（Tauri）→ workbench 后端 `:8780` → capability_adapter `:8790`"
        " → LM Studio `:1234`；三个 MCP 服务见上表（`8765`/`8766`/`8767`）。\n"
    )

    plists = collect_plists()
    lines.append("## 3. launchd 服务定义\n")
    if plists:
        for plist in plists:
            lines.append(f"- `{plist}`")
    else:
        lines.append("-（本检出未发现 plist）")
    lines.append("")

    lines.append("## 4. 安全基线核对（自动）\n")
    lines.append("| 检查项 | 结果 | 说明 |")
    lines.append("|---|---|---|")
    for label, ok, note in collect_security_checks():
        lines.append(f"| {label} | {'✅' if ok else '❌'} | {note} |")
    lines.append("")

    lines.append("## 5. 健康状态（健康四状态见 /api/readiness dimensions）\n")
    if live:
        lines.append("| 服务 | 状态 | 详情 |")
        lines.append("|---|---|---|")
        for name, status, detail in probe_live():
            lines.append(f"| {name} | {'✅ ' + status if status == 'healthy' else '❌ ' + status} | {detail} |")
    else:
        lines.append(
            "本次未做运行时探测。实测：`python3 scripts/generate_status.py --live`，\n"
            "或运行中查询 `curl http://127.0.0.1:8780/api/readiness`（含 database / model /\n"
            "data_freshness 三个维度 + services 可达性，即健康四状态）。\n"
        )

    lines.append("## 6. 运维速查\n")
    lines.append(OPS_CHEATSHEET)
    lines.append("")
    return "\n".join(lines)


def _mask_volatile(text: str) -> str:
    lines = [
        line
        for line in text.splitlines()
        if not line.startswith("> 本文件由") and not line.startswith("| 生成基线提交 |")
    ]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="实测各服务 /health")
    parser.add_argument("--check", action="store_true", help="与仓库内 PROJECT_STATUS.md 比对")
    args = parser.parse_args()

    content = render(live=args.live)
    if args.check:
        current = _read_text(TARGET) if TARGET.exists() else ""
        if _mask_volatile(content) == _mask_volatile(current):
            print("PROJECT_STATUS.md 与生成结果一致")
            return 0
        print(
            "PROJECT_STATUS.md 与生成结果不一致——请运行 python3 scripts/generate_status.py 后提交",
            file=sys.stderr,
        )
        return 1
    TARGET.write_text(content, encoding="utf-8")
    print(f"written: {TARGET} ({len(content)} chars)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
