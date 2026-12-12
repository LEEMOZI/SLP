"""MCP / Skill 配置：默认内置项、持久化与共享文件。"""

import json
import sys


def test_skill_defaults_and_save(client, monkeypatch, tmp_path):
    config_file = tmp_path / "agents.json"
    monkeypatch.setenv("SLP_AGENT_CONFIG_FILE", str(config_file))

    defaults = client.get("/api/settings/agents/skills")
    assert defaults.status_code == 200
    skills = defaults.json()["skills"]
    assert len(skills) == 3
    assert all(skill["builtin"] for skill in skills)
    assert all(skill["enabled"] is False for skill in skills)

    skills[0]["enabled"] = True
    skills.append(
        {
            "id": "skill-evidence",
            "name": "证据链检查",
            "description": "逐项核对证据",
            "prompt": "每个事实必须标注对应证据与页码。",
            "enabled": True,
            "builtin": False,
        }
    )
    saved = client.put("/api/settings/agents/skills", json={"skills": skills})
    assert saved.status_code == 200
    assert len(saved.json()["skills"]) == 4

    stored = json.loads(config_file.read_text(encoding="utf-8"))
    assert any(skill["id"] == "skill-evidence" for skill in stored["skills"])
    effective = client.get("/api/settings/agents/effective").json()
    assert {skill["id"] for skill in effective["skills"]} == {"skill-citation-check", "skill-evidence"}


def test_mcp_server_save_and_command_test(client, monkeypatch, tmp_path):
    monkeypatch.setenv("SLP_AGENT_CONFIG_FILE", str(tmp_path / "agents.json"))

    server = {
        "id": "mcp-local",
        "name": "本地测试服务",
        "description": "命令存在即可",
        "transport": "stdio",
        "command": sys.executable,
        "args": ["server.py"],
        "env": {"PYTHONUNBUFFERED": "1"},
        "enabled": True,
    }
    saved = client.put("/api/settings/agents/mcp", json={"servers": [server]})
    assert saved.status_code == 200
    servers = saved.json()["servers"]
    assert servers[0]["name"] == "本地测试服务"
    assert servers[0]["args"] == ["server.py"]

    tested = client.post("/api/settings/agents/mcp/test", json={"server": server})
    assert tested.status_code == 200
    assert tested.json()["ok"] is True

    assert client.put("/api/settings/agents/mcp", json={"servers": "bad"}).status_code == 422
