"""模板变量渲染 API：成功渲染、缺失变量 422、模板不存在 404 与版本选择。"""

import uuid


def _create_template(client, body: str):
    response = client.post(
        "/api/templates",
        json={
            "name": f"渲染测试-{uuid.uuid4().hex[:8]}",
            "category": "合同",
            "body": body,
            "variables": [{"key": "party_a", "label": "甲方", "required": True}],
            "applicable_conditions": "",
            "maintainer": "测试",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_render_supports_both_placeholder_formats(client):
    detail = _create_template(client, "甲方：{{party_a}}，签订地点：{place}")
    template_id = detail["template"]["id"]

    response = client.post(
        f"/api/templates/{template_id}/render",
        json={"variables": {"party_a": "张三", "place": "杭州"}},
    )
    assert response.status_code == 200, response.text
    assert response.json() == {
        "rendered_content": "甲方：张三，签订地点：杭州",
        "missing_variables": [],
    }


def test_render_missing_variables_returns_422(client):
    detail = _create_template(client, "甲方：{{party_a}}，乙方：{{party_b}}")
    template_id = detail["template"]["id"]

    response = client.post(
        f"/api/templates/{template_id}/render",
        json={"variables": {"party_a": "张三"}},
    )
    assert response.status_code == 422
    assert "party_b" in response.json()["detail"]


def test_render_missing_template_returns_404(client):
    response = client.post(
        f"/api/templates/{uuid.uuid4()}/render",
        json={"variables": {}},
    )
    assert response.status_code == 404


def test_render_explicit_version_and_unknown_version(client):
    detail = _create_template(client, "v1 {{party_a}}")
    template_id = detail["template"]["id"]
    v1_id = detail["versions"][0]["id"]

    version_response = client.post(
        f"/api/templates/{template_id}/versions",
        json={
            "body": "v2 {{party_a}}",
            "variables": [{"key": "party_a", "label": "甲方", "required": True}],
            "applicable_conditions": "",
            "maintainer": "测试",
        },
    )
    assert version_response.status_code == 201, version_response.text

    latest = client.post(
        f"/api/templates/{template_id}/render",
        json={"variables": {"party_a": "李四"}},
    )
    assert latest.status_code == 200
    assert latest.json()["rendered_content"] == "v2 李四"

    pinned = client.post(
        f"/api/templates/{template_id}/render",
        json={"variables": {"party_a": "李四"}, "version_id": v1_id},
    )
    assert pinned.status_code == 200
    assert pinned.json()["rendered_content"] == "v1 李四"

    unknown = client.post(
        f"/api/templates/{template_id}/render",
        json={"variables": {"party_a": "李四"}, "version_id": str(uuid.uuid4())},
    )
    assert unknown.status_code == 404
