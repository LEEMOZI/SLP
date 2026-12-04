# PoC-B 真实样本轮：接入口径

> 目的：用**脱敏真实文档**复核合成样本结论。真实样本不由开发方伪造；
> 需由律师提供并确认脱敏后放入本目录。

## 1. 样本要求

- 格式：PDF（扫描件与原生 PDF 均可）
- 数量建议：每种疑难类型（扫描合同、表格、双栏、印章、低质量）≥10 份，总计 ≥50 份
- **必须脱敏**：删除/替换客户名称、自然人姓名、案号、身份证号、银行账号、联系方式、金额可保留比例
- 每份样本配 ground truth（见 §2），用于计算覆盖率/CER/表格命中

## 2. manifest.json 格式

```json
{
  "samples": [
    {
      "id": "real-001",
      "file": "real-001.pdf",
      "kind": "scan|table|two_column|text",
      "paragraphs": ["第一段原文……", "第二段……"],
      "reference_text": "可选；用于 CER 的完整参考文本",
      "table": {"rows": [["列1", "列2"], ["值1", "值2"]]}
    }
  ]
}
```

## 3. 运行

```bash
# 现有解析器
python scripts/poc_b/evaluate_real.py --engine builtin

# Docling（模型已离线就位）
HF_HUB_DISABLE_XET=1 POCB_DOCLING_ARTIFACTS=/Users/simon/.cache/docling-artifacts \
  python scripts/poc_b/evaluate_real.py --engine docling
```

输出：`docs/poc/poc-b/result-real-<engine>.md/json`。

## 4. 判定

- 对比内置与 Docling 的覆盖率/CER/表格命中；
- 关注合成样本暴露的短板是否在真实样本复现（低质量扫描、表格结构）；
- 结论写入 `result-real-*.md`，并据此决定 Docling 是否作为疑难格式 adapter（不替换默认解析）。

## 5. 隐私与合规

- 样本只存本机、只读评估，不上传；
- 脱敏由律师确认；`real-samples/` 目录内容不提交到 Git（已在 `.gitignore` 中排除）。
