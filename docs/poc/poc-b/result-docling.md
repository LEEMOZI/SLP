# PoC-B 评估结果：docling（合成样本）

> 生成器：scripts/poc_b/make_samples.py；评估器：scripts/poc_b/evaluate.py --engine docling
>
> **运行配置**：TableFormer（accurate）已启用；模型从本地 artifacts 加载
> （`POCB_DOCLING_ARTIFACTS=/Users/simon/.cache/docling-artifacts`，含 layout-heron、
> tableformer_accurate、RapidOCR 中文模型）。

| 样本 | 类型 | 段落覆盖 | CER | 表格单元格命中 |
|---|---|---|---|---|
| text-basic | text | 1.000 | 0.000 | — |
| table-basic | table | 0.833 | 1.259 | 0.833 |
| two-column | two_column | 1.000 | 0.186 | — |
| scan-noisy | scan | 1.000 | 0.000 | — |
| scan-low-quality | scan_low_quality | 0.000 | 0.259 | — |

**总体**：段落覆盖率 0.885，平均 CER 0.341，样本 5 个。

> 说明：合成样本只用于验证评估链路与相对差异；最终 PoC-B 判定须用脱敏真实扫描件/表格样本复核。
