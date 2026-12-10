"""home router - 概览页面"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/home", tags=["home"])


@router.get("")
def get_home():
    """获取概览数据"""
    from .home import Home, HomeCounts

    home = Home()
    counts = home.counts()
    return HomeCounts(**counts).model_dump()
