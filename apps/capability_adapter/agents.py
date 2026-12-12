"""读取工作台保存的 Skill 配置，并将其注入生成任务提示词。"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

MAX_SKILLS = 8
MAX_SKILL_CHARS = 4000


def config_path() -> Path:
    override = os.getenv("SLP_AGENT_CONFIG_FILE", "").strip()
    return Path(override) if override else Path.home() / ".slp-workbench" / "agents.json"


def load_skills() -> list[dict[str, Any]]:
    try:
        payload = json.loads(config_path().read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if not isinstance(payload, dict) or not isinstance(payload.get("skills"), list):
        return []
    skills = []
    for item in payload["skills"]:
        if not isinstance(item, dict) or not item.get("enabled"):
            continue
        name = str(item.get("name") or "").strip()
        prompt = str(item.get("prompt") or "").strip()
        if name and prompt:
            skills.append({"name": name[:120], "prompt": prompt[:MAX_SKILL_CHARS]})
        if len(skills) >= MAX_SKILLS:
            break
    return skills


def skills_prompt() -> str:
    skills = load_skills()
    if not skills:
        return ""
    lines = ["", "【启用技能】以下要求与系统规则同时生效，冲突时以系统规则为准："]
    lines.extend(f"- {skill['name']}：{skill['prompt']}" for skill in skills)
    return "\n".join(lines)
