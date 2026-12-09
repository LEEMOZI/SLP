"""路由注册：聚合所有领域路由"""

from fastapi import APIRouter

from .cases import router as cases_router
from .deliveries import router as deliveries_router
from .litigation import router as litigation_router
from .materials import router as materials_router
from .reviews import router as reviews_router
from .searches import router as searches_router
from .summaries import router as summaries_router
from .tasks import router as tasks_router

api_router = APIRouter()

# 包含所有领域路由
api_router.include_router(cases_router, prefix="/api")
api_router.include_router(materials_router, prefix="/api")
api_router.include_router(searches_router, prefix="/api")
api_router.include_router(summaries_router, prefix="/api")
api_router.include_router(reviews_router, prefix="/api")
api_router.include_router(litigation_router, prefix="/api")
api_router.include_router(deliveries_router, prefix="/api")
api_router.include_router(tasks_router, prefix="/api")
