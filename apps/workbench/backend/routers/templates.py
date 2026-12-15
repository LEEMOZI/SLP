from fastapi import APIRouter, HTTPException

from ..document_templates import (
    DocumentTemplateRepository,
    TemplateApprovedError,
    TemplateConflictError,
    TemplateCreate,
    TemplateDetail,
    TemplateNotFoundError,
    TemplateVersion,
    TemplateVersionCreate,
)
from ..document_templates import (
    TemplateList as DocumentTemplateList,
)
from ..template_variables import render_template, TemplateRenderPayload, TemplateRenderResponse


def create_templates_router(*, document_template_repository: DocumentTemplateRepository) -> APIRouter:
    router = APIRouter()

    @router.get("/api/templates", response_model=DocumentTemplateList)
    def list_document_templates():
        items = document_template_repository.list()
        return DocumentTemplateList(items=items, total=len(items))

    @router.post("/api/templates", response_model=TemplateDetail, status_code=201)
    def create_document_template(payload: TemplateCreate):
        try:
            return document_template_repository.create(payload)
        except TemplateConflictError as error:
            raise HTTPException(status_code=409, detail="同分类下同名模板已存在") from error

    @router.get("/api/templates/{template_id}", response_model=TemplateDetail)
    def get_document_template(template_id: str):
        try:
            return document_template_repository.get(template_id)
        except TemplateNotFoundError as error:
            raise HTTPException(status_code=404, detail="模板不存在") from error

    @router.post("/api/templates/{template_id}/render", response_model=TemplateRenderResponse)
    def render_document_template(template_id: str, payload: TemplateRenderPayload):
        try:
            detail = document_template_repository.get(template_id)
        except TemplateNotFoundError as error:
            raise HTTPException(status_code=404, detail="模板不存在") from error

        if payload.version_id:
            version = next((item for item in detail.versions if item.id == payload.version_id), None)
            if version is None:
                raise HTTPException(status_code=404, detail="模板版本不存在")
        else:
            version = detail.template.current_version or (detail.versions[0] if detail.versions else None)
            if version is None:
                raise HTTPException(status_code=404, detail="模板版本不存在")

        try:
            return render_template(version.body, payload.variables)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error

    @router.post(
        "/api/templates/{template_id}/versions",
        response_model=TemplateVersion,
        status_code=201,
    )
    def add_document_template_version(template_id: str, payload: TemplateVersionCreate):
        try:
            return document_template_repository.add_version(template_id, payload)
        except TemplateNotFoundError as error:
            raise HTTPException(status_code=404, detail="模板不存在") from error

    @router.post("/api/templates/{template_id}/approve", response_model=TemplateVersion)
    def approve_document_template(template_id: str):
        try:
            return document_template_repository.approve(template_id)
        except TemplateNotFoundError as error:
            raise HTTPException(status_code=404, detail="模板不存在") from error
        except TemplateApprovedError as error:
            raise HTTPException(status_code=409, detail="当前版本已审核") from error

    return router
