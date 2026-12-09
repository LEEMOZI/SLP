"""客户信息管理增强：标签、统计、搜索、导出。

功能：
1. 客户标签：为客户添加标签分类
2. 客户统计：显示每个客户的案件数量
3. 客户搜索：支持按名称、标签搜索
4. 客户导出：导出客户列表为 CSV/Excel

用法：
    from .clients_enhanced import search_clients, export_clients

    # 搜索客户
    results = search_clients(query="张三", tags=["企业", "诉讼"])

    # 导出客户
    csv_data = export_clients(clients, format="csv")
"""

import csv
import io
from dataclasses import dataclass

from pydantic import BaseModel, Field


class ClientTag(BaseModel):
    """客户标签"""

    id: str
    client_id: str
    tag: str
    created_at: str


class ClientWithStats(BaseModel):
    """带统计信息的客户"""

    id: str
    name: str
    notes: str
    tags: list[str]
    case_count: int
    created_at: str
    updated_at: str


class ClientSearchQuery(BaseModel):
    """客户搜索查询"""

    query: str = Field(default="")
    tags: list[str] = Field(default_factory=list)
    page: int = Field(default=1, ge=1)
    page_size: int = Field(default=20, ge=1, le=100)


@dataclass
class ClientSearchResult:
    """客户搜索结果"""

    items: list[ClientWithStats]
    total: int
    page: int
    page_size: int
    total_pages: int


def search_clients(query: str = "", tags: list[str] = None, page: int = 1, page_size: int = 20) -> ClientSearchResult:
    """搜索客户

    参数：
        query: 搜索关键词（名称）
        tags: 标签过滤
        page: 页码
        page_size: 每页数量

    返回：
        ClientSearchResult: 搜索结果
    """
    # TODO: 实现搜索逻辑
    return ClientSearchResult(
        items=[],
        total=0,
        page=page,
        page_size=page_size,
        total_pages=0,
    )


def export_clients(clients: list[ClientWithStats], format: str = "csv") -> str:
    """导出客户列表

    参数：
        clients: 客户列表
        format: 导出格式（csv/excel）

    返回：
        导出数据字符串
    """
    if format == "csv":
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["名称", "备注", "标签", "案件数量", "创建时间", "更新时间"])
        for client in clients:
            writer.writerow(
                [
                    client.name,
                    client.notes,
                    ",".join(client.tags) if client.tags else "",
                    client.case_count,
                    client.created_at,
                    client.updated_at,
                ]
            )
        return output.getvalue()
    else:
        raise ValueError(f"不支持的导出格式：{format}")
