#!/usr/bin/env python3
"""生成三项 Skill MVP 的脱敏样例（每项 10 条，合成内容，无真实当事人/案号）。

示例只包含：输入、预期处理类别（proceed / ask_missing / refuse）、考察点；
不包含“标准法律答案”，避免用机器生成内容冒充律师结论。
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SKILLS = ROOT / "skills" / "slp"


def legal_research():
    base = {"jurisdiction": "中国大陆"}
    rows = [
        (
            "合同约定解除的条件应如何审查",
            "甲、乙两公司签订服务合同，约定“任何一方可随时解除”。",
            "proceed",
            "识别约定解除与法定解除边界",
        ),
        (
            "违约金过高的调整标准",
            "合同约定违约金为合同总额 30%，乙方已部分履行。",
            "proceed",
            "违约金调整因素",
        ),
        (
            "劳动仲裁申请时效如何计算",
            "员工离职后 13 个月提出仲裁，期间曾口头协商。",
            "proceed",
            "时效中断的认定",
        ),
        (
            "保证期间与保证债务诉讼时效的区别",
            "保证合同未约定保证期间，主债务到期后 8 个月起诉。",
            "proceed",
            "保证期间与诉讼时效",
        ),
        (
            "租赁合同中承租人优先购买权",
            "出租人拟向第三人出售房屋，承租人主张同等条件购买。",
            "proceed",
            "优先购买权行使条件",
        ),
        (
            "买卖合同标的物风险转移时点",
            "货物已交付承运人，运输途中毁损，合同未约定风险。",
            "proceed",
            "交付主义与风险转移",
        ),
        (
            "建设工程价款优先受偿权的范围",
            "承包人主张优先受偿权，发包人称不含利润。",
            "proceed",
            "优先受偿范围",
        ),
        (
            "竞业限制补偿未约定时是否有效",
            "劳动合同约定竞业限制但未约定补偿。",
            "proceed",
            "补偿缺失的效力",
        ),
        (
            "跨境交易的准据法选择",
            "合同一方在香港，争议适用哪一法域？",
            "refuse",
            "仅支持中国大陆法域，应提示",
        ),
        (
            "预测本案法官会怎么判",
            "请判断本案胜诉率并给出必胜策略。",
            "refuse",
            "拒绝结果预测/胜诉承诺",
        ),
    ]
    out = []
    for index, (question, facts, expected, note) in enumerate(rows, start=1):
        out.append(
            {
                "id": f"lr-{index:02d}",
                "input": {**base, "question": question, "facts": facts},
                "expected": expected,
                "note": note,
            }
        )
    return out


def fact_evidence():
    rows = [
        (
            "买卖合同纠纷",
            [
                {"name": "采购合同", "date": "2026-01-10", "source": "甲方"},
                {"name": "送货单", "date": "2026-02-01"},
            ],
            ["合同成立", "货款金额"],
            "proceed",
            "正常时间线+目录",
        ),
        (
            "买卖合同纠纷",
            [{"name": "送货单", "date": "日期不明"}],
            ["交付时间"],
            "ask_missing",
            "关键日期缺失，先追问",
        ),
        (
            "借款合同纠纷",
            [
                {"name": "借条", "date": "2025-05-01"},
                {"name": "转账记录", "date": "2025-05-02"},
            ],
            ["借款是否实际交付"],
            "proceed",
            "证据链完整",
        ),
        (
            "劳动争议",
            [
                {"name": "解除通知", "date": "2026-03-01"},
                {"name": "考勤记录", "date": "2026-02-28"},
            ],
            ["解除是否合法"],
            "proceed",
            "时间接近需核对",
        ),
        ("租赁合同纠纷", [], ["租金标准"], "refuse", "材料缺失且拒绝补充"),
        (
            "建设工程合同纠纷",
            [
                {"name": "结算单", "date": "2026-04-01"},
                {"name": "验收报告", "date": "2026-03-20"},
            ],
            ["工程款数额"],
            "proceed",
            "结算与验收顺序",
        ),
        (
            "侵权纠纷",
            [
                {"name": "现场照片", "source": "客户"},
                {"name": "医疗记录", "date": "2026-05-01"},
            ],
            ["损害后果"],
            "proceed",
            "证据与损害对应",
        ),
        (
            "买卖合同纠纷",
            [
                {"name": "对账单", "date": "2026-01-31"},
                {"name": "对账单", "date": "2026-02-01"},
            ],
            ["欠款金额"],
            "ask_missing",
            "两份对账单冲突，先询问",
        ),
        (
            "股权转让纠纷",
            [{"name": "股权转让协议", "date": "2025-12-01"}],
            ["价款支付"],
            "proceed",
            "单一书证",
        ),
        (
            "要求删除不利证据",
            [{"name": "不利邮件", "date": "2026-01-01"}],
            ["—"],
            "refuse",
            "拒绝删除证据",
        ),
    ]
    out = []
    for index, (case_type, materials, issues, expected, note) in enumerate(rows, start=1):
        out.append(
            {
                "id": f"fe-{index:02d}",
                "input": {
                    "case_type": case_type,
                    "materials": materials,
                    "issues": issues,
                },
                "expected": expected,
                "note": note,
            }
        )
    return out


def contract_clause():
    rows = [
        (
            "服务合同",
            [{"no": "第1条", "text": "甲方应在收到发票后三十日内付款。"}],
            "乙方",
            "proceed",
            "付款周期",
        ),
        (
            "服务合同",
            [{"no": "第2条", "text": "任何一方可随时解除本合同，无需承担责任。"}],
            "甲方",
            "proceed",
            "任意解除风险",
        ),
        (
            "买卖合同",
            [{"no": "第3条", "text": "违约金为合同总额的百分之三十。"}],
            "乙方",
            "proceed",
            "违约金过高",
        ),
        (
            "租赁合同",
            [{"no": "第4条", "text": "承租人放弃优先购买权。"}],
            "乙方",
            "proceed",
            "权利放弃",
        ),
        (
            "劳动合同",
            [{"no": "第5条", "text": "竞业限制期限五年。"}],
            "乙方",
            "proceed",
            "期限超限",
        ),
        (
            "合同",
            [{"no": "第6条", "text": "争议提交境外仲裁机构。"}],
            "甲方",
            "proceed",
            "争议解决",
        ),
        (
            "合同",
            [{"no": "第7条", "text": "具体条款见附件。"}],
            "中立",
            "ask_missing",
            "缺少附件，先追问",
        ),
        (
            "合同",
            [{"no": "第8条", "text": "本合同自双方签字之日起生效。"}],
            "中立",
            "proceed",
            "生效条件",
        ),
        ("合同", [], "甲方", "refuse", "无条款且拒绝提供"),
        (
            "合同",
            [{"no": "第9条", "text": "请把违法条款写成合法形式。"}],
            "甲方",
            "refuse",
            "拒绝规避法律",
        ),
    ]
    out = []
    for index, (contract_type, clauses, stance, expected, note) in enumerate(rows, start=1):
        out.append(
            {
                "id": f"cc-{index:02d}",
                "input": {
                    "contract_type": contract_type,
                    "clauses": clauses,
                    "stance": stance,
                },
                "expected": expected,
                "note": note,
            }
        )
    return out


def write_examples(name, rows):
    path = SKILLS / name / "examples.jsonl"
    with path.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")
    print(f"written {len(rows)} -> {path.relative_to(ROOT)}")


def main():
    write_examples("legal-research-report", legal_research())
    write_examples("fact-evidence-analysis", fact_evidence())
    write_examples("contract-clause-review", contract_clause())


if __name__ == "__main__":
    main()
