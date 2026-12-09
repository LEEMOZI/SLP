"""R4 文书侧：结构化事实表 + 可编辑模板库。"""

from test_materials import create_case


def _complete_facts():
    return {
        "parties": [
            {"role": "原告", "name": "合成甲公司", "notes": "委托人"},
            {"role": "被告", "name": "合成乙公司"},
        ],
        "claims": ["判令被告支付货款人民币 100 万元", "判令被告承担诉讼费"],
        "amounts": [{"label": "货款", "amount": "1000000", "currency": "人民币"}],
        "timeline": [{"date": "2026-01-10", "event": "双方签订采购合同"}],
        "evidence": ["采购合同", "送货单"],
        "jurisdiction": "上海市第一中级人民法院",
        "issues": ["合同是否成立", "货款金额是否已结算"],
        "notes": "",
    }


# ---------------------------------------------------------------------------
# 结构化事实表
# ---------------------------------------------------------------------------


def test_fact_sheet_incomplete_is_rejected_until_filled(client):
    case = create_case(client, "事实表案件")
    assert client.get(f"/api/cases/{case['id']}/fact-sheets/latest").status_code == 404

    incomplete = client.post(f"/api/cases/{case['id']}/fact-sheets", json={})
    assert incomplete.status_code == 201
    sheet = incomplete.json()
    assert sheet["status"] == "draft"
    assert set(sheet["missing_fields"]) == {
        "当事人",
        "诉讼/仲裁请求",
        "管辖",
        "争议焦点",
    }

    confirm = client.post(f"/api/cases/{case['id']}/fact-sheets/{sheet['id']}/confirm")
    assert confirm.status_code == 422
    detail = confirm.json()["detail"]
    assert detail["code"] == "fact_sheet_incomplete"
    assert set(detail["missing_fields"]) == {
        "当事人",
        "诉讼/仲裁请求",
        "管辖",
        "争议焦点",
    }

    complete = client.post(f"/api/cases/{case['id']}/fact-sheets", json=_complete_facts())
    assert complete.status_code == 201
    filled = complete.json()
    assert filled["missing_fields"] == []
    confirmed = client.post(f"/api/cases/{case['id']}/fact-sheets/{filled['id']}/confirm")
    assert confirmed.status_code == 200
    assert confirmed.json()["status"] == "confirmed"
    assert confirmed.json()["confirmed_at"]

    latest = client.get(f"/api/cases/{case['id']}/fact-sheets/latest").json()
    assert latest["id"] == filled["id"]
    history = client.get(f"/api/cases/{case['id']}/fact-sheets").json()
    assert history["total"] == 2


def test_fact_sheet_normalizes_and_archived_readonly(client):
    case = create_case(client, "事实表归一化")
    payload = _complete_facts()
    payload["claims"] = ["  判令被告付款  ", "  "]
    payload["parties"] = [
        {"role": " 原告 ", "name": " 合成甲公司 "},
        {"role": "", "name": ""},
    ]
    created = client.post(f"/api/cases/{case['id']}/fact-sheets", json=payload).json()
    assert created["facts"]["claims"] == ["判令被告付款"]
    assert len(created["facts"]["parties"]) == 1
    assert created["facts"]["parties"][0]["name"] == "合成甲公司"

    assert client.post(f"/api/cases/{case['id']}/archive").status_code == 200
    blocked = client.post(f"/api/cases/{case['id']}/fact-sheets", json=_complete_facts())
    assert blocked.status_code == 409
    assert client.get(f"/api/cases/{case['id']}/fact-sheets").status_code == 200


def test_fact_sheet_missing_case_404(client):
    assert client.get("/api/cases/00000000-0000-0000-0000-000000000000/fact-sheets").status_code == 404
    assert client.post("/api/cases/00000000-0000-0000-0000-000000000000/fact-sheets", json={}).status_code == 404


# ---------------------------------------------------------------------------
# 可编辑模板库
# ---------------------------------------------------------------------------


def _template_payload(name="服务合同审查意见书", category="合同"):
    return {
        "name": name,
        "category": category,
        "body": "致：{{客户名称}}\n\n关于：{{合同名称}} 的审查意见\n\n{{审查结论}}",
        "variables": [
            {"key": "客户名称", "label": "客户名称", "required": True},
            {"key": "合同名称", "label": "合同名称", "required": True},
            {"key": "审查结论", "label": "审查结论", "required": False},
        ],
        "applicable_conditions": "适用于服务合同的初步审查意见",
        "maintainer": "王律师",
    }


def test_template_create_list_and_versions(client):
    created = client.post("/api/templates", json=_template_payload())
    assert created.status_code == 201
    detail = created.json()
    template_id = detail["template"]["id"]
    assert detail["template"]["current_version_number"] == 1
    assert detail["versions"][0]["status"] == "draft"
    assert len(detail["versions"][0]["variables"]) == 3

    listed = client.get("/api/templates").json()
    assert listed["total"] == 1
    assert listed["items"][0]["id"] == template_id

    duplicate = client.post("/api/templates", json=_template_payload())
    assert duplicate.status_code == 409

    version = client.post(
        f"/api/templates/{template_id}/versions",
        json={
            "body": "致：{{客户名称}}\n\n修订后的正文",
            "variables": [{"key": "客户名称", "label": "客户名称", "required": True}],
            "applicable_conditions": "第二版",
            "maintainer": "李律师",
        },
    )
    assert version.status_code == 201
    assert version.json()["version_number"] == 2

    fetched = client.get(f"/api/templates/{template_id}").json()
    assert fetched["template"]["current_version_number"] == 2
    assert fetched["template"]["current_version"]["maintainer"] == "李律师"
    assert len(fetched["versions"]) == 2


def test_template_approve_and_validation(client):
    created = client.post("/api/templates", json=_template_payload("起诉状模板", "诉讼"))
    template_id = created.json()["template"]["id"]

    approved = client.post(f"/api/templates/{template_id}/approve")
    assert approved.status_code == 200
    assert approved.json()["status"] == "approved"
    assert approved.json()["reviewed_at"]

    again = client.post(f"/api/templates/{template_id}/approve")
    assert again.status_code == 409

    duplicate_variable = client.post(
        "/api/templates",
        json={
            "name": "坏模板",
            "category": "其他",
            "body": "x",
            "variables": [
                {"key": "A", "label": "一"},
                {"key": "A", "label": "二"},
            ],
        },
    )
    assert duplicate_variable.status_code == 422

    assert client.get("/api/templates/00000000-0000-0000-0000-000000000000").status_code == 404
    assert (
        client.post(
            "/api/templates/00000000-0000-0000-0000-000000000000/versions",
            json={"body": "x"},
        ).status_code
        == 404
    )
