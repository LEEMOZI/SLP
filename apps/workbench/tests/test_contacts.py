"""附加联系人：编辑与删除。"""

from __future__ import annotations


def _client(client) -> str:
    return client.post("/api/clients", json={"name": f"联系人测试机构-{id(client)}"}).json()["id"]


def test_update_and_delete_contact(client):
    client_id = _client(client)
    contact = client.post(
        f"/api/clients/{client_id}/contacts",
        json={"name": "张三", "role": "法务", "phone": "13800000000"},
    ).json()

    updated = client.patch(
        f"/api/clients/{client_id}/contacts/{contact['id']}",
        json={"role": "经理"},
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["name"] == "张三"
    assert body["role"] == "经理"
    assert body["phone"] == "13800000000"

    deleted = client.delete(f"/api/clients/{client_id}/contacts/{contact['id']}")
    assert deleted.status_code == 204
    assert client.get(f"/api/clients/{client_id}/contacts").json()["items"] == []


def test_update_missing_contact_returns_404(client):
    client_id = _client(client)
    response = client.patch(
        f"/api/clients/{client_id}/contacts/missing",
        json={"role": "经理"},
    )
    assert response.status_code == 404
