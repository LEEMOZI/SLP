"""R2 第一刀：客户/联系人/咨询/案件扩展字段与成员模型。"""


def _create_client(client, name="合成甲公司", notes=""):
    response = client.post("/api/clients", json={"name": name, "notes": notes})
    assert response.status_code == 201, response.text
    return response.json()


# ---------------------------------------------------------------------------
# 客户
# ---------------------------------------------------------------------------


def test_client_create_normalize_and_list(client):
    created = _create_client(client, "  合成   甲公司  ", "联系人：张三")
    assert created["name"] == "合成 甲公司"
    assert created["notes"] == "联系人：张三"
    assert created["category"] == "WORK_CLIENT"

    listed = client.get("/api/clients").json()
    assert listed["total"] == 1
    assert listed["items"][0]["id"] == created["id"]

    fetched = client.get(f"/api/clients/{created['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["name"] == "合成 甲公司"

    duplicate = client.post("/api/clients", json={"name": "合成 甲公司"})
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "同名客户已存在，请使用其他名称"

    assert client.post("/api/clients", json={"name": "   "}).status_code == 422
    assert client.get("/api/clients/00000000-0000-0000-0000-000000000000").status_code == 404


def test_client_category_filter_and_update(client):
    court = client.post(
        "/api/clients",
        json={"name": "朝阳区人民法院", "category": "COURT"},
    ).json()
    work = _create_client(client, "工作客户甲")

    courts = client.get("/api/clients", params={"category": "COURT"}).json()
    assert [item["id"] for item in courts["items"]] == [court["id"]]

    works = client.get("/api/clients", params={"category": "WORK_CLIENT"}).json()
    assert [item["id"] for item in works["items"]] == [work["id"]]

    assert client.get("/api/clients", params={"category": "BOGUS"}).status_code == 422
    assert client.post("/api/clients", json={"name": "非法分类", "category": "BOGUS"}).status_code == 422

    updated = client.patch(
        f"/api/clients/{court['id']}",
        json={"category": "ARBITRATION_INSTITUTION", "notes": "改为仲裁机构"},
    )
    assert updated.status_code == 200
    assert updated.json()["category"] == "ARBITRATION_INSTITUTION"
    assert updated.json()["notes"] == "改为仲裁机构"

    assert client.get("/api/clients", params={"category": "COURT"}).json()["total"] == 0
    moved = client.get("/api/clients", params={"category": "ARBITRATION_INSTITUTION"}).json()
    assert [item["id"] for item in moved["items"]] == [court["id"]]
    assert client.patch("/api/clients/nope", json={"category": "COURT"}).status_code == 404


def test_client_profile_fields_for_person_and_organization(client):
    person = client.post(
        "/api/clients",
        json={
            "name": "张律师",
            "category": "WORK_CLIENT",
            "entity_type": "PERSON",
            "id_number": "110101199001011234",
            "employer": "示例律所",
            "phone": "13800000000",
            "email": "zhang@example.com",
            "address": "北京市海淀区",
            "notes": "自然人",
        },
    )
    assert person.status_code == 201, person.text
    person_body = person.json()
    assert person_body["entity_type"] == "PERSON"
    assert person_body["id_number"] == "110101199001011234"
    assert person_body["employer"] == "示例律所"

    organization = client.post(
        "/api/clients",
        json={
            "name": "示例公司",
            "category": "COURT",
            "entity_type": "ORGANIZATION",
            "legal_code": "91110000MA00000000",
            "registered_address": "北京市西城区",
            "contact_person": "赵主任",
            "phone": "010-88886666",
            "email": "org@example.com",
            "notes": "机构",
        },
    )
    assert organization.status_code == 201, organization.text
    org_body = organization.json()
    assert org_body["entity_type"] == "ORGANIZATION"
    assert org_body["legal_code"] == "91110000MA00000000"
    assert org_body["registered_address"] == "北京市西城区"
    assert org_body["contact_person"] == "赵主任"

    updated = client.patch(
        f"/api/clients/{person_body['id']}",
        json={"employer": "新律所", "address": "北京市朝阳区"},
    )
    assert updated.status_code == 200
    assert updated.json()["employer"] == "新律所"
    # 未提交的字段保持不变
    assert updated.json()["id_number"] == "110101199001011234"

    assert client.post("/api/clients", json={"name": "非法主体", "entity_type": "BOGUS"}).status_code == 422


# ---------------------------------------------------------------------------
# 联系人
# ---------------------------------------------------------------------------


def test_contact_create_and_list(client):
    client_item = _create_client(client)
    created = client.post(
        f"/api/clients/{client_item['id']}/contacts",
        json={
            "name": "张三",
            "role": "法务总监",
            "phone": "13800000000",
            "email": "z@example.com",
        },
    )
    assert created.status_code == 201
    contact = created.json()
    assert contact["client_id"] == client_item["id"]
    assert contact["role"] == "法务总监"

    listed = client.get(f"/api/clients/{client_item['id']}/contacts").json()
    assert listed["total"] == 1
    assert listed["items"][0]["id"] == contact["id"]

    missing = client.post(
        "/api/clients/00000000-0000-0000-0000-000000000000/contacts",
        json={"name": "李四"},
    )
    assert missing.status_code == 404
    assert client.get("/api/clients/00000000-0000-0000-0000-000000000000/contacts").status_code == 404


# ---------------------------------------------------------------------------
# 咨询
# ---------------------------------------------------------------------------


def test_consultation_create_get_and_filter(client):
    client_item = _create_client(client)
    created = client.post(
        "/api/consultations",
        json={
            "title": "  劳动仲裁咨询  ",
            "client_id": client_item["id"],
            "summary": "解除劳动合同",
        },
    )
    assert created.status_code == 201
    consultation = created.json()
    assert consultation["title"] == "劳动仲裁咨询"
    assert consultation["status"] == "open"
    assert consultation["case_id"] is None

    assert client.get(f"/api/consultations/{consultation['id']}").status_code == 200
    assert client.get("/api/consultations").json()["total"] == 1
    assert client.get("/api/consultations?status=converted").json()["total"] == 0
    assert client.get("/api/consultations/00000000-0000-0000-0000-000000000000").status_code == 404

    bad_client = client.post("/api/consultations", json={"title": "无效客户", "client_id": "no-such"})
    assert bad_client.status_code == 422
    assert bad_client.json()["detail"] == "客户不存在"


def test_consultation_convert_to_case(client):
    client_item = _create_client(client)
    consultation = client.post(
        "/api/consultations",
        json={"title": "股权回购咨询", "client_id": client_item["id"]},
    ).json()

    converted = client.post(f"/api/consultations/{consultation['id']}/convert")
    assert converted.status_code == 201
    case = converted.json()
    assert case["name"] == "股权回购咨询"
    assert case["client_id"] == client_item["id"]
    assert case["client_name"] == "合成甲公司"

    refreshed = client.get(f"/api/consultations/{consultation['id']}").json()
    assert refreshed["status"] == "converted"
    assert refreshed["case_id"] == case["id"]

    case_ids = {item["id"] for item in client.get("/api/cases").json()["items"]}
    assert case["id"] in case_ids
    assert client.get("/api/consultations?status=open").json()["total"] == 0

    duplicate = client.post(f"/api/consultations/{consultation['id']}/convert")
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "咨询已转案件或已关闭，不能重复转换"

    missing = client.post("/api/consultations/00000000-0000-0000-0000-000000000000/convert")
    assert missing.status_code == 404


def test_consultation_convert_conflict_rolls_back(client):
    client.post("/api/cases", json={"name": "已存在案件"})
    consultation = client.post("/api/consultations", json={"title": "冲突咨询"}).json()

    conflict = client.post(f"/api/consultations/{consultation['id']}/convert", json={"name": "已存在案件"})
    assert conflict.status_code == 409
    assert conflict.json()["detail"] == "同名案件已存在，请使用其他名称"

    # 事务回滚：咨询保持 open，可换名重试
    state = client.get(f"/api/consultations/{consultation['id']}").json()
    assert state["status"] == "open"
    assert state["case_id"] is None

    converted = client.post(
        f"/api/consultations/{consultation['id']}/convert",
        json={"name": "冲突咨询（已立项）"},
    )
    assert converted.status_code == 201
    assert converted.json()["name"] == "冲突咨询（已立项）"


# ---------------------------------------------------------------------------
# 案件扩展字段 + 成员
# ---------------------------------------------------------------------------


def test_case_extended_fields_create_and_patch(client):
    client_item = _create_client(client)
    created = client.post(
        "/api/cases",
        json={
            "name": "某建设工程合同纠纷",
            "case_no": "（2026）沪01民初123号",
            "case_type": "建设工程施工合同",
            "jurisdiction": "上海市第一中级人民法院",
            "stage": "一审",
            "client_id": client_item["id"],
            "lead_user": "王律师",
            "opposing_party": "合成乙公司",
            "confidentiality": "confidential",
        },
    )
    assert created.status_code == 201
    case = created.json()
    assert case["case_no"] == "（2026）沪01民初123号"
    assert case["client_id"] == client_item["id"]
    assert case["client_name"] == "合成甲公司"
    assert case["confidentiality"] == "confidential"

    patched = client.patch(
        f"/api/cases/{case['id']}",
        json={
            "stage": "二审",
            "confidentiality": "secret",
            "case_no": "（2026）沪01民终456号",
        },
    )
    assert patched.status_code == 200
    updated = patched.json()
    assert updated["stage"] == "二审"
    assert updated["confidentiality"] == "secret"
    assert updated["case_no"] == "（2026）沪01民终456号"
    assert updated["lead_user"] == "王律师"

    cleared = client.patch(f"/api/cases/{case['id']}", json={"client_id": None})
    assert cleared.status_code == 200
    assert cleared.json()["client_id"] is None
    assert cleared.json()["client_name"] is None

    fetched = client.get(f"/api/cases/{case['id']}").json()
    assert fetched["stage"] == "二审"

    invalid_client = client.patch(f"/api/cases/{case['id']}", json={"client_id": "no-such"})
    assert invalid_client.status_code == 422
    assert invalid_client.json()["detail"] == "客户不存在"


def test_case_defaults_and_owner_member(client):
    created = client.post("/api/cases", json={"name": "默认字段案件"}).json()
    assert created["case_no"] == ""
    assert created["confidentiality"] == "normal"
    assert created["client_id"] is None

    members = client.get(f"/api/cases/{created['id']}/members")
    assert members.status_code == 200
    items = members.json()["items"]
    assert len(items) == 1
    assert items[0]["role"] == "owner"
    assert items[0]["member_name"] == "本机用户"

    with_lead = client.post("/api/cases", json={"name": "负责人案件", "lead_user": "李律师"}).json()
    lead_members = client.get(f"/api/cases/{with_lead['id']}/members").json()["items"]
    assert lead_members[0]["member_name"] == "李律师"

    missing_id = "00000000-0000-0000-0000-000000000000"
    assert client.get(f"/api/cases/{missing_id}/members").status_code == 404
    assert client.patch(f"/api/cases/{missing_id}", json={"stage": "一审"}).status_code == 404


def test_archived_case_cannot_be_patched(client):
    created = client.post("/api/cases", json={"name": "归档只读案件"}).json()
    assert client.post(f"/api/cases/{created['id']}/archive").status_code == 200
    response = client.patch(f"/api/cases/{created['id']}", json={"stage": "一审"})
    assert response.status_code == 409
    assert response.json()["detail"] == "案件已归档，不能修改"
