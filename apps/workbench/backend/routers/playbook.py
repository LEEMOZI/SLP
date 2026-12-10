"""H4 Playbook 管理：API 路由"""

from fastapi import APIRouter, HTTPException, Query

from .playbook import PlaybookRepository

router = APIRouter(prefix="/api/playbook", tags=["playbook"])


@router.get("/rules", response_model=list[dict])
def list_playbook_rules(
    category: str | None = Query(default=None),
    active: bool | None = Query(default=None),
):
    """获取 Playbook 规则列表"""
    repository = PlaybookRepository()
    rules = repository.list_all(category=category, active=active)
    return [rule.to_dict() for rule in rules]


@router.get("/rules/active", response_model=list[dict])
def list_active_playbook_rules():
    """获取所有启用的 Playbook 规则（用于注入预审提示词）"""
    repository = PlaybookRepository()
    rules = repository.list_active()
    return [rule.to_dict() for rule in rules]


@router.post("/rules", response_model=dict, status_code=201)
def create_playbook_rule(payload: dict):
    """创建 Playbook 规则"""
    repository = PlaybookRepository()

    name = payload.get("name")
    category = payload.get("category")
    clause_topic = payload.get("clause_topic")
    rule_text = payload.get("rule_text")
    our_role = payload.get("our_role")
    severity = payload.get("severity", "MEDIUM")
    active = payload.get("active", True)

    if not all([name, category, clause_topic, rule_text]):
        raise HTTPException(status_code=422, detail="name、category、clause_topic 和 rule_text 为必填字段")

    rule = repository.create(
        name=name,
        category=category,
        clause_topic=clause_topic,
        rule_text=rule_text,
        our_role=our_role,
        severity=severity,
        active=active,
    )
    return rule.to_dict()


@router.patch("/rules/{rule_id}", response_model=dict)
def update_playbook_rule(rule_id: str, payload: dict):
    """更新 Playbook 规则"""
    repository = PlaybookRepository()

    rule = repository.get(rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="规则不存在")

    name = payload.get("name")
    category = payload.get("category")
    our_role = payload.get("our_role")
    clause_topic = payload.get("clause_topic")
    rule_text = payload.get("rule_text")
    severity = payload.get("severity")
    active = payload.get("active")

    rule = repository.update(
        rule_id=rule_id,
        name=name,
        category=category,
        our_role=our_role,
        clause_topic=clause_topic,
        rule_text=rule_text,
        severity=severity,
        active=active,
    )
    return rule.to_dict()


@router.delete("/rules/{rule_id}", status_code=204)
def delete_playbook_rule(rule_id: str):
    """删除 Playbook 规则"""
    repository = PlaybookRepository()

    rule = repository.get(rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="规则不存在")

    repository.delete(rule_id)
    return None
