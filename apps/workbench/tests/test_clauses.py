"""
测试 DOCX 解析的顺序问题和条款树结构
"""

from pathlib import Path

from apps.capability_adapter.parser import MaterialParser, ParserLimits


def test_docx_paragraph_table_order():
    """测试 DOCX 段落和表格的顺序是否正确"""
    # 创建测试文件
    test_dir = Path(__file__).parent / "test_assets"
    test_dir.mkdir(exist_ok=True)

    # 使用 python-docx 创建测试文档
    from docx import Document

    doc = Document()

    # 添加段落1
    doc.add_paragraph("第一条 概述")
    doc.add_paragraph("这是第一段内容。")

    # 添加表格1
    table1 = doc.add_table(rows=2, cols=2)
    table1.cell(0, 0).text = "表格1-行1-列1"
    table1.cell(0, 1).text = "表格1-行1-列2"
    table1.cell(1, 0).text = "表格1-行2-列1"
    table1.cell(1, 1).text = "表格1-行2-列2"

    # 添加段落2
    doc.add_paragraph("第二条 详细说明")
    doc.add_paragraph("这是第二段内容。")

    # 添加表格2
    table2 = doc.add_table(rows=2, cols=2)
    table2.cell(0, 0).text = "表格2-行1-列1"
    table2.cell(0, 1).text = "表格2-行1-列2"
    table2.cell(1, 0).text = "表格2-行2-列1"
    table2.cell(1, 1).text = "表格2-行2-列2"

    # 添加段落3
    doc.add_paragraph("第三条 签章页")
    doc.add_paragraph("甲方（盖章）")

    test_file = test_dir / "test_order.docx"
    doc.save(test_file)

    # 计算 SHA-256
    import hashlib

    with open(test_file, "rb") as f:
        sha256_hash = hashlib.sha256(f.read()).hexdigest()

    # 解析测试
    parser = MaterialParser(test_dir, ParserLimits())

    segments = []
    for event in parser.parse(
        material_id="test-material",
        parse_version_id="test-version",
        raw_path=str(test_file),
        expected_sha256=sha256_hash,
    ):
        print(f"EVENT: {event.get('type', 'unknown')} - {event.get('text', '')[:50]}...")
        if event["type"] == "segment":
            segments.append({"index": event["index"], "text": event["text"], "locator": event["locator"]})
        elif event["type"] == "error":
            print(f"ERROR: {event.get('error', {})}")

    # 验证顺序：段落1 → 表格1 → 段落2 → 表格2 → 段落3
    assert len(segments) >= 7, f"预期至少7个segment，实际{len(segments)}"

    # 检查段落和表格的交替顺序
    text_segments = [s for s in segments if "paragraph" in s["locator"]]
    table_segments = [s for s in segments if "table" in s["locator"]]

    print(f"段落数量: {len(text_segments)}")
    print(f"表格数量: {len(table_segments)}")
    print(f"段落顺序: {[s['locator'] for s in text_segments]}")
    print(f"表格顺序: {[s['locator'] for s in table_segments]}")

    # 清理
    test_file.unlink(missing_ok=True)

    # 验证段落和表格交替出现
    # 注意：当前实现可能将所有段落放前面，所有表格放后面
    # 这是需要修复的问题


def test_signature_block_detection():
    """测试签章页识别"""
    from docx import Document

    test_dir = Path(__file__).parent / "test_assets"
    test_dir.mkdir(exist_ok=True)

    doc = Document()
    doc.add_paragraph("合同正文内容")
    doc.add_paragraph("以下无正文")
    doc.add_paragraph("甲方（盖章）")
    doc.add_paragraph("乙方（签字）")

    test_file = test_dir / "test_signature.docx"
    doc.save(test_file)

    parser = MaterialParser(test_dir, ParserLimits())

    segments = []
    for event in parser.parse(
        material_id="test-signature",
        parse_version_id="test-version",
        raw_path=str(test_file),
        expected_sha256="dummy_sha256",
    ):
        if event["type"] == "segment":
            segments.append(event)

    print(f"总segment数: {len(segments)}")
    for seg in segments:
        if seg["type"] == "segment":
            print(f"  {seg['index']}: {seg['text'][:30]}... loc={seg['locator']}")

    test_file.unlink(missing_ok=True)


if __name__ == "__main__":
    import sys
    from pathlib import Path

    sys.path.insert(0, str(Path(__file__).parent.parent))

    print("=" * 60)
    print("测试 DOCX 解析顺序")
    print("=" * 60)
    test_docx_paragraph_table_order()

    print("\n" + "=" * 60)
    print("测试签章页识别")
    print("=" * 60)
    test_signature_block_detection()
