"""clients_enhanced.py - 客户管理增强：关联统计"""

from typing import Any

from .cases import CaseRepository
from .clients import Client, ClientList, ClientRepository


def get_client_with_stats(client_id: str, repository: ClientRepository) -> dict[str, Any] | None:
    """获取客户详情并附带关联统计（案件/咨询数）"""
    client = repository.get_client(client_id)
    if client is None:
        return None

    # 获取案件数
    case_repo = CaseRepository(repository.db_path)
    cases = case_repo.list_cases(client_id=client_id)
    case_count = len(cases)

    # 获取咨询数（需要查询 consultations 表）
    from .consultations import ConsultationRepository

    consult_repo = ConsultationRepository(repository.db_path)
    consultations = consult_repo.list_consultations(client_id=client_id)
    consultation_count = len(consultations)

    return {
        "id": client.id,
        "name": client.name,
        "notes": client.notes,
        "created_at": client.created_at,
        "updated_at": client.updated_at,
        "case_count": case_count,
        "consultation_count": consultation_count,
    }


def list_clients_with_stats(repository: ClientRepository) -> ClientList:
    """获取客户列表并附带关联统计（案件/咨询数）"""
    clients = repository.list_clients()

    # 获取案件数
    case_repo = CaseRepository(repository.db_path)

    # 获取咨询数
    from .consultations import ConsultationRepository

    consult_repo = ConsultationRepository(repository.db_path)

    enhanced_clients = []
    for client in clients:
        # 获取案件数
        cases = case_repo.list_cases(client_id=client.id)
        case_count = len(cases)

        # 获取咨询数
        consultations = consult_repo.list_consultations(client_id=client.id)
        consultation_count = len(consultations)

        enhanced_clients.append(
            Client(
                id=client.id,
                name=client.name,
                notes=client.notes,
                created_at=client.created_at,
                updated_at=client.updated_at,
                case_count=case_count,
                consultation_count=consultation_count,
            )
        )

    return ClientList(items=enhanced_clients, total=len(enhanced_clients))
