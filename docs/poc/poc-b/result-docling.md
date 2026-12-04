# PoC-B 评估结果：docling（合成样本）

> 生成器：scripts/poc_b/make_samples.py；评估器：scripts/poc_b/evaluate.py --engine docling
>
> **运行配置**：`POCB_DOCLING_TABLE=0`（表格结构模型 `docling-models` 下载受阻，未启用）。
> 表格文本仍计入命中，但结构还原未参与评估；`table-basic` 的 CER 1.879 来自线性化/重复，
> **不宜作为质量指标**，表格结论待模型补齐后复测。

| 样本 | 类型 | 段落覆盖 | CER | 表格单元格命中 |
|---|---|---|---|---|
| text-basic | text | 1.000 | 0.000 | — |
| table-basic | table | 0.833 | 1.879 | 0.833 |
| two-column | two_column | 1.000 | 0.186 | — |
| scan-noisy | scan | 1.000 | 0.000 | — |
| scan-low-quality | scan_low_quality | 0.000 | 0.259 | — |

**总体**：段落覆盖率 0.885，平均 CER 0.465，样本 5 个。

> 说明：合成样本只用于验证评估链路与相对差异；最终 PoC-B 判定须用脱敏真实扫描件/表格样本复核。
