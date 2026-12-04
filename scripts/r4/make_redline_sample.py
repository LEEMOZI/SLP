#!/usr/bin/env python3
"""生成 R4 修订版回归样本（关键路径 2 人工验证用）。

产物：docs/r4/samples/redline-sample.docx
覆盖：普通条款替换、整段删除、表格单元格内替换、页眉保持不变、批注（理由/风险/来源）。
"""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from docx import Document  # noqa: E402

from apps.workbench.backend.redline import RedlineSuggestion, apply_suggestions  # noqa: E402


def build_source(path: Path) -> None:
    document = Document()
    document.sections[0].header.paragraphs[0].text = "SLP 修订样本 · 页眉不应被修改"
    document.add_heading("合成服务合同（修订样本）", 0)
    document.add_paragraph("第一条 甲方应在收到发票后三十日内付款。")
    document.add_paragraph("第二条 乙方应按期交付全部货物。")
    document.add_paragraph("第三条 双方应对本合同内容保密。")
    table = document.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "条款"
    table.cell(0, 1).text = "约定"
    table.cell(1, 0).text = "第四条"
    table.cell(1, 1).text = "违约金为合同总额的百分之三十。"
    document.save(path)


def main() -> None:
    out_dir = ROOT / "docs" / "r4" / "samples"
    out_dir.mkdir(parents=True, exist_ok=True)
    source = out_dir / "_redline-sample-source.docx"
    output = out_dir / "redline-sample.docx"
    build_source(source)

    suggestions = [
        RedlineSuggestion(
            find="三十日",
            replace="六十日",
            reason="付款周期与资金安排匹配",
            risk="中等",
            source="内部审查意见",
        ),
        RedlineSuggestion(
            find="第三条 双方应对本合同内容保密。",
            replace="",
            reason="保密条款拟移至补充协议",
            risk="提示",
            source="内部审查意见",
        ),
        RedlineSuggestion(
            find="违约金为合同总额的百分之三十。",
            replace="违约金以实际损失的 1.3 倍为限。",
            reason="违约金过高可能被司法调整",
            risk="高危",
            source="《民法典》第五百八十五条",
        ),
    ]

    report = apply_suggestions(source, output, suggestions)
    source.unlink(missing_ok=True)
    print(report.model_dump_json(indent=2))
    print("written:", output)


if __name__ == "__main__":
    main()
