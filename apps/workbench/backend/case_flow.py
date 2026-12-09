"""案件流程管理：诉讼节点提醒。

功能：
1. 诉讼节点定义（立案/举证/开庭/判决/执行等）
2. 节点提醒设置（提前/到期提醒）
3. 节点进度跟踪
4. 流程图展示

用法：
    from .case_flow import CaseFlowManager, NODE_DEFINITIONS

    # 获取节点定义
    nodes = NODE_DEFINITIONS

    # 设置节点提醒
    manager = CaseFlowManager(db_path)
    manager.set_node_reminder(case_id, "hearing", days_before=7)

    # 获取案件流程
    flow = manager.get_case_flow(case_id)
"""

from dataclasses import dataclass
from pathlib import Path

# 诉讼节点定义
NODE_DEFINITIONS: dict[str, dict] = {
    "filing": {
        "name": "立案",
        "description": "向法院提交起诉材料，法院受理案件",
        "order": 1,
        "default_reminder_days_before": 0,
    },
    "evidence_exchanges": {
        "name": "举证质证",
        "description": "双方交换证据，进行质证",
        "order": 2,
        "default_reminder_days_before": 3,
    },
    "pre_trial": {
        "name": "庭前会议",
        "description": "法院组织的庭前准备会议",
        "order": 3,
        "default_reminder_days_before": 7,
    },
    "hearing": {
        "name": "开庭审理",
        "description": "法院正式开庭审理",
        "order": 4,
        "default_reminder_days_before": 3,
    },
    "judgment": {
        "name": "判决宣告",
        "description": "法院作出并宣告判决",
        "order": 5,
        "default_reminder_days_before": 1,
    },
    "execution": {
        "name": "申请执行",
        "description": "胜诉后申请法院执行",
        "order": 6,
        "default_reminder_days_before": 0,
    },
    "appeal": {
        "name": "提起上诉",
        "description": "对一审判决不服提起上诉",
        "order": 7,
        "default_reminder_days_before": 15,
    },
    "final_judgment": {
        "name": "终审判决",
        "description": "二审或再审的最终判决",
        "order": 8,
        "default_reminder_days_before": 1,
    },
}


@dataclass
class CaseNode:
    """案件节点"""

    id: str
    case_id: str
    node_type: str
    node_name: str
    scheduled_date: str | None  # YYYY-MM-DD
    actual_date: str | None  # YYYY-MM-DD
    status: str  # "pending" | "active" | "completed" | "missed"
    reminder_days_before: int
    notes: str
    created_at: str
    updated_at: str


@dataclass
class CaseFlow:
    """案件流程"""

    case_id: str
    case_name: str
    case_stage: str
    nodes: list[CaseNode]
    current_node: CaseNode | None
    pending_nodes: list[CaseNode]
    completed_nodes: list[CaseNode]


class CaseFlowManager:
    """案件流程管理器"""

    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)

    def get_case_flow(self, case_id: str) -> CaseFlow | None:
        """获取案件流程"""
        # TODO: 实现获取案件流程逻辑
        return None

    def set_node_reminder(
        self,
        case_id: str,
        node_type: str,
        days_before: int = 0,
        scheduled_date: str | None = None,
        notes: str = "",
    ) -> CaseNode:
        """设置节点提醒"""
        # TODO: 实现设置节点提醒逻辑
        return CaseNode(
            id="",
            case_id=case_id,
            node_type=node_type,
            node_name=NODE_DEFINITIONS.get(node_type, {}).get("name", node_type),
            scheduled_date=scheduled_date,
            actual_date=None,
            status="pending",
            reminder_days_before=days_before,
            notes=notes,
            created_at="",
            updated_at="",
        )

    def update_node_status(self, node_id: str, status: str, actual_date: str | None = None) -> CaseNode:
        """更新节点状态"""
        # TODO: 实现更新节点状态逻辑
        return CaseNode(
            id=node_id,
            case_id="",
            node_type="",
            node_name="",
            scheduled_date=None,
            actual_date=actual_date,
            status=status,
            reminder_days_before=0,
            notes="",
            created_at="",
            updated_at="",
        )

    def get_upcoming_reminders(self, days: int = 7) -> list[CaseNode]:
        """获取即将到期的提醒"""
        # TODO: 实现获取即将到期提醒逻辑
        return []

    def get_case_flow_chart(self, case_id: str) -> dict:
        """获取案件流程图数据"""
        flow = self.get_case_flow(case_id)
        if not flow:
            return {}

        nodes_data = []
        for node in flow.nodes:
            nodes_data.append(
                {
                    "id": node.id,
                    "type": node.node_type,
                    "name": node.node_name,
                    "status": node.status,
                    "scheduled_date": node.scheduled_date,
                    "actual_date": node.actual_date,
                    "order": NODE_DEFINITIONS.get(node.node_type, {}).get("order", 0),
                }
            )

        return {
            "case_id": case_id,
            "case_name": flow.case_name,
            "case_stage": flow.case_stage,
            "nodes": sorted(nodes_data, key=lambda x: x["order"]),
            "current_node": flow.current_node.id if flow.current_node else None,
        }
