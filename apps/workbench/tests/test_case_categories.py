"""案件两级分类：校验、写入与筛选"""

from __future__ import annotations


def _create(client, name: str, category: str, subcategory: str | None = None):
    return client.post(
        "/api/cases",
        json={"name": name, "case_category": category, "case_subcategory": subcategory},
    )


class TestCaseCategories:
    def test_create_with_valid_pair(self, client):
        response = _create(client, "诉讼分类案件", "LITIGATION_CASE", "CIVIL_COMMERCIAL")
        assert response.status_code == 201, response.text
        body = response.json()
        assert body["case_category"] == "LITIGATION_CASE"
        assert body["case_subcategory"] == "CIVIL_COMMERCIAL"

    def test_legacy_civil_subcategory_normalized(self, client):
        response = _create(client, "旧民商案件", "LITIGATION_CASE", "CIVIL")
        assert response.status_code == 201, response.text
        assert response.json()["case_subcategory"] == "CIVIL_COMMERCIAL"

    def test_category_without_children_needs_no_sub(self, client):
        response = _create(client, "常年顾问案件", "ANNUAL_COUNSEL")
        assert response.status_code == 201
        assert response.json()["case_subcategory"] is None

    def test_rejects_sub_for_leaf_category(self, client):
        response = _create(client, "非法组合案件", "ANNUAL_COUNSEL", "CIVIL")
        assert response.status_code == 422

    def test_rejects_missing_sub_for_branch_category(self, client):
        response = _create(client, "缺子类案件", "ARBITRATION")
        assert response.status_code == 422

    def test_rejects_unknown_category(self, client):
        response = client.post("/api/cases", json={"name": "未知分类", "case_category": "NOT_A_CATEGORY"})
        assert response.status_code == 422

    def test_rejects_unknown_subcategory(self, client):
        response = _create(client, "未知子类", "ARBITRATION", "CIVIL")
        assert response.status_code == 422

    def test_list_filter_by_category_and_sub(self, client):
        _create(client, "民商一号", "LITIGATION_CASE", "CIVIL_COMMERCIAL")
        _create(client, "行政一号", "LITIGATION_CASE", "ADMINISTRATIVE")
        _create(client, "劳动仲裁一号", "ARBITRATION", "LABOR")

        by_category = client.get("/api/cases?category=LITIGATION_CASE").json()
        names = {item["name"] for item in by_category["items"]}
        assert {"民商一号", "行政一号"} <= names
        assert "劳动仲裁一号" not in names

        by_sub = client.get("/api/cases?category=LITIGATION_CASE&subcategory=CIVIL_COMMERCIAL").json()
        sub_names = {item["name"] for item in by_sub["items"]}
        assert "民商一号" in sub_names
        assert "行政一号" not in sub_names

    def test_patch_updates_category(self, client):
        created = client.post("/api/cases", json={"name": "待改分类案件"}).json()
        patched = client.patch(
            f"/api/cases/{created['id']}",
            json={"case_category": "SPECIAL_COUNSEL", "case_subcategory": "NON_LITIGATION"},
        )
        assert patched.status_code == 200, patched.text
        assert patched.json()["case_category"] == "SPECIAL_COUNSEL"
        assert patched.json()["case_subcategory"] == "NON_LITIGATION"

    def test_patch_rejects_invalid_pair(self, client):
        created = client.post("/api/cases", json={"name": "错配分类案件"}).json()
        response = client.patch(
            f"/api/cases/{created['id']}",
            json={"case_category": "ARBITRATION", "case_subcategory": "CIVIL"},
        )
        assert response.status_code == 422
