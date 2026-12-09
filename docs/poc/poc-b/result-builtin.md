# PoC-B 评估结果：builtin（合成样本）

> 生成器：scripts/poc_b/make_samples.py；评估器：scripts/poc_b/evaluate.py --engine builtin

| 样本 | 类型 | 段落覆盖 | CER | 表格单元格命中 |
|---|---|---|---|---|
| text-basic | text | 1.000 | 0.000 | — |
| table-basic | table | 1.000 | 0.276 | 1.000 |
| two-column | two_column | 1.000 | 0.157 | — |
| scan-noisy | scan | 0.000 | 1.000 | — |
| scan-low-quality | scan_low_quality | 0.000 | 1.000 | — |

**总体**：段落覆盖率 0.923，平均 CER 0.487，样本 5 个。

> 说明：合成样本只用于验证评估链路与相对差异；最终 PoC-B 判定须用脱敏真实扫描件/表格样本复核。
