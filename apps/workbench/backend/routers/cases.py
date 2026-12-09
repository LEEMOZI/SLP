"""案件相关路由"""

from fastapi import APIRouter, HTTPException, Query

from .cases import (
    Case,
    CaseArchivedError,
    CaseConflictError,
    CaseCreate,
    CaseList,
    CaseRepository,
    CaseUpdate,
)
from .clients import (
    Client,
    ClientConflictError,
    ClientCreate,
    ClientList,
    ClientNotFoundError,
    ClientRepository,
    Contact,
    ContactCreate,
    ContactList,
)
from .consultations import (
    Consultation,
    ConsultationCreate,
    ConsultationList,
    ConsultationRepository,
)
from .db import connect as db_connect
from .timeline import build_page, collect_events

router = APIRouter()


@router.get("/api/cases", response_model=CaseList)
def list_cases(include_archived: bool = Query(default=False)):
    repository = CaseRepository(db_path=db_connect)
    items = repository.list(include_archived=include_archived)
    return CaseList(items=items, total=len(items))


@router.post("/api/cases", response_model=Case, status_code=201)
def create_case(payload: CaseCreate):
    repository = CaseRepository(db_path=db_connect)
    client_repository = ClientRepository(db_path=db_connect)
    if payload.client_id is not None and client_repository.get_client(payload.client_id) is None:
        raise HTTPException(status_code=422, detail="客户不存在")
    try:
        return repository.create(payload)
    except CaseConflictError as error:
        raise HTTPException(status_code=409, detail="同名案件已存在，请使用其他名称") from error


@router.patch("/api/cases/{case_id}", response_model=Case)
def update_case(case_id: str, payload: CaseUpdate):
    repository = CaseRepository(db_path=db_connect)
    client_repository = ClientRepository(db_path=db_connect)
    if "client_id" in payload.model_fields_set and payload.client_id is not None:
        if client_repository.get_client(payload.client_id) is None:
            raise HTTPException(status_code=422, detail="客户不存在")
    try:
        case = repository.update_details(case_id, payload)
    except CaseArchivedError as error:
        raise HTTPException(status_code=409, detail="案件已归档，不能修改") from error
    if case is None:
        raise HTTPException(status_code=404, detail="案件不存在")
    return case


@router.get("/api/cases/{case_id}/members")
def list_case_members(case_id: str):
    repository = CaseRepository(db_path=db_connect)
    members = repository.list_members(case_id)
    if members is None:
        raise HTTPException(status_code=404, detail="案件不存在")
    from .cases import MatterMemberList

    return MatterMemberList(items=members, total=len(members))


@router.get("/api/cases/{case_id}/timeline")
def case_timeline(
    case_id: str,
    types: str | None = Query(default=None, description="逗号分隔事件类型过滤"),
    cursor: int = Query(default=0, ge=0),
    limit: int = Query(default=50, ge=1, le=200),
):
    repository = CaseRepository(db_path=db_connect)
    type_filter = None
    if types:
        type_filter = {item.strip() for item in types.split(",") if item.strip()}
    with repository.connect() as connection:
        events = collect_events(connection, case_id)
    if events is None:
        raise HTTPException(status_code=404, detail="案件不存在")
    return build_page(events, types=type_filter, cursor=cursor, limit=limit)


# ------------------------------------------------------------------
# R2 第一刀：客户 / 联系人 / 咨询（最小模型，单用户）
# ------------------------------------------------------------------


@router.get("/api/clients", response_model=ClientList)
def list_clients():
    client_repository = ClientRepository(db_path=db_connect)
    items = client_repository.list_clients()
    return ClientList(items=items, total=len(items))


@router.post("/api/clients", response_model=Client, status_code=201)
def create_client(payload: ClientCreate):
    client_repository = ClientRepository(db_path=db_connect)
    try:
        return client_repository.create_client(payload)
    except ClientConflictError as error:
        raise HTTPException(status_code=409, detail="同名客户已存在，请使用其他名称") from error


@router.get("/api/clients/{client_id}", response_model=Client)
def get_client(client_id: str):
    client_repository = ClientRepository(db_path=db_connect)
    item = client_repository.get_client(client_id)
    if item is None:
        raise HTTPException(status_code=404, detail="客户不存在")
    return item


@router.get("/api/clients/{client_id}/contacts", response_model=ContactList)
def list_contacts(client_id: str):
    client_repository = ClientRepository(db_path=db_connect)
    try:
        items = client_repository.list_contacts(client_id)
    except ClientNotFoundError as error:
        raise HTTPException(status_code=404, detail="客户不存在") from error
    return ContactList(items=items, total=len(items))


@router.post("/api/clients/{client_id}/contacts", response_model=Contact, status_code=201)
def create_contact(client_id: str, payload: ContactCreate):
    client_repository = ClientRepository(db_path=db_connect)
    try:
        return client_repository.create_contact(client_id, payload)
    except ClientNotFoundError as error:
        raise HTTPException(status_code=404, detail="客户不存在") from error


@router.get("/api/consultations", response_model=ConsultationList)
def list_consultations(status: str | None = Query(default=None)):
    consultation_repository = ConsultationRepository(db_path=db_connect)
    items = consultation_repository.list(status=status)
    return ConsultationList(items=items, total=len(items))


@router.post("/api/consultations", response_model=Consultation, status_code=201)
def create_consultation(payload: ConsultationCreate):
    consultation_repository = ConsultationRepository(db_path=db_connect)
    try:
        return consultation_repository.create(payload)
    except ClientNotFoundError as error:
        raise HTTPException(status_code=422, detail="客户不存在") from error
