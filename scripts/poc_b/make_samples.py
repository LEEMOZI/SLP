#!/usr/bin/env python3
"""生成 PoC-B 解析 A/B 合成样本（脱敏、可复现）。

样本：text-basic / table-basic / two-column / scan-noisy / scan-low-quality。
产物：docs/poc/poc-b/samples/*.pdf + manifest.json（含 ground truth）。
依赖：PyMuPDF(fitz) 仅用于测试样本生成（开发依赖，严禁入分发包）、Pillow。
"""

import io
import json
import random
from pathlib import Path

import fitz
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "poc" / "poc-b" / "samples"

TEXT_PARAGRAPHS = [
    "合成采购合同（PoC-B 样本）",
    "第一条 甲方应在收到发票后三十日内付款。",
    "第二条 乙方应按期交付全部货物，质量应符合国家标准。",
    "第三条 双方应对本合同内容保密，保密期限为三年。",
]

TABLE_ROWS = [
    ["条款", "约定内容", "金额"],
    ["付款", "验收后三十日内支付", "1,000,000 元"],
    ["违约", "按未付款项的日万分之五计", "—"],
    ["争议", "提交合同履行地法院诉讼", "—"],
]

COLUMN_LEFT = [
    "一、合同主体",
    "甲方：合成甲公司。",
    "乙方：合成乙公司。",
    "双方均具备签约资格。",
]
COLUMN_RIGHT = [
    "二、履行安排",
    "交货地点：合成仓库。",
    "验收期限：到货后七日。",
    "逾期验收视为合格。",
]

SCAN_REFERENCE = (
    "扫描件样本：甲方应在收到发票后三十日内付款。乙方应按期交付全部货物。双方应对本合同内容保密，保密期限为三年。"
)


def _page_text(doc, paragraphs):
    page = doc.new_page()
    rect = fitz.Rect(72, 72, page.rect.width - 72, page.rect.height - 72)
    page.insert_textbox(rect, "\n".join(paragraphs), fontsize=12, fontname="china-s", lineheight=1.6)
    return page


def make_text():
    doc = fitz.open()
    _page_text(doc, TEXT_PARAGRAPHS)
    path = OUT / "text-basic.pdf"
    doc.save(path)
    doc.close()
    return {
        "id": "text-basic",
        "file": path.name,
        "kind": "text",
        "paragraphs": TEXT_PARAGRAPHS,
    }


def make_table():
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 80), "合成付款计划表（PoC-B 样本）", fontsize=14, fontname="china-s")
    left, top = 72, 110
    width, row_height = 460, 34
    cols = [0, 90, 320, 460]
    for index in range(len(TABLE_ROWS) + 1):
        y = top + index * row_height
        page.draw_line((left, y), (left + width, y), color=(0, 0, 0), width=0.8)
    for x in cols:
        page.draw_line(
            (left + x, top),
            (left + x, top + len(TABLE_ROWS) * row_height),
            color=(0, 0, 0),
            width=0.8,
        )
    for row_index, row in enumerate(TABLE_ROWS):
        for col_index, cell in enumerate(row):
            page.insert_text(
                (left + cols[col_index] + 4, top + row_index * row_height + 22),
                cell,
                fontsize=10,
                fontname="china-s",
            )
    path = OUT / "table-basic.pdf"
    doc.save(path)
    doc.close()
    return {
        "id": "table-basic",
        "file": path.name,
        "kind": "table",
        "paragraphs": [c for row in TABLE_ROWS for c in row],
        "table": {"rows": TABLE_ROWS},
    }


def make_two_column():
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 80), "双栏样本（PoC-B）", fontsize=14, fontname="china-s")
    left_rect = fitz.Rect(72, 110, page.rect.width / 2 - 20, page.rect.height - 72)
    right_rect = fitz.Rect(page.rect.width / 2 + 20, 110, page.rect.width - 72, page.rect.height - 72)
    page.insert_textbox(
        left_rect,
        "\n".join(COLUMN_LEFT),
        fontsize=11,
        fontname="china-s",
        lineheight=1.6,
    )
    page.insert_textbox(
        right_rect,
        "\n".join(COLUMN_RIGHT),
        fontsize=11,
        fontname="china-s",
        lineheight=1.6,
    )
    path = OUT / "two-column.pdf"
    doc.save(path)
    doc.close()
    return {
        "id": "two-column",
        "file": path.name,
        "kind": "two_column",
        "paragraphs": COLUMN_LEFT + COLUMN_RIGHT,
    }


def _render_source(dpi=150):
    doc = fitz.open()
    page = doc.new_page()
    rect = fitz.Rect(72, 72, page.rect.width - 72, page.rect.height - 72)
    page.insert_textbox(rect, SCAN_REFERENCE, fontsize=13, fontname="china-s", lineheight=1.7)
    pixmap = page.get_pixmap(dpi=dpi)
    doc.close()
    return Image.open(io.BytesIO(pixmap.tobytes("png"))).convert("RGB")


def _add_noise_and_stamp(image):
    random.seed(20261204)
    pixels = image.load()
    width, height = image.size
    for _ in range(width * height // 120):
        x = random.randrange(width)
        y = random.randrange(height)
        r, g, b = pixels[x, y]
        delta = random.randint(-18, 18)
        pixels[x, y] = (
            max(0, min(255, r + delta)),
            max(0, min(255, g + delta)),
            max(0, min(255, b + delta)),
        )
    draw = ImageDraw.Draw(image)
    draw.rectangle(
        [width - 220, height - 160, width - 40, height - 40],
        outline=(190, 30, 30),
        width=4,
    )
    draw.text((width - 190, height - 120), "合成印章", fill=(190, 30, 30))
    return image


def _pdf_from_image(image, path, jpeg_quality=80):
    buffer = io.BytesIO()
    image.save(buffer, format="JPEG", quality=jpeg_quality)
    jpeg = buffer.getvalue()
    doc = fitz.open()
    page = doc.new_page()
    page.insert_image(page.rect, stream=jpeg)
    doc.save(path)
    doc.close()


def make_scanned():
    image = _add_noise_and_stamp(_render_source(150))
    path = OUT / "scan-noisy.pdf"
    _pdf_from_image(image, path, 80)
    return {
        "id": "scan-noisy",
        "file": path.name,
        "kind": "scan",
        "paragraphs": [SCAN_REFERENCE],
        "reference_text": SCAN_REFERENCE,
    }


def make_low_quality():
    image = _render_source(90)
    width, height = image.size
    image = image.resize((width // 2, height // 2))
    path = OUT / "scan-low-quality.pdf"
    _pdf_from_image(image, path, 15)
    return {
        "id": "scan-low-quality",
        "file": path.name,
        "kind": "scan_low_quality",
        "paragraphs": [SCAN_REFERENCE],
        "reference_text": SCAN_REFERENCE,
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    samples = [
        make_text(),
        make_table(),
        make_two_column(),
        make_scanned(),
        make_low_quality(),
    ]
    manifest = {"generated_by": "scripts/poc_b/make_samples.py", "samples": samples}
    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for sample in samples:
        print("written:", OUT / sample["file"])
    print("manifest:", OUT / "manifest.json")


if __name__ == "__main__":
    main()
