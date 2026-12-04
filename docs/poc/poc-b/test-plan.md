# PoC-B：Docling 解析 A/B 对照试验

> 状态：**评估框架与合成样本就绪；Docling 未安装**（2026-12-04）。
> 目标：判断 Docling 是否适合作为疑难格式（扫描合同/表格/双栏/印章/低质量）的解析 adapter，
> **不替换**现有 Parser。

## 1. 样本与评估链路

- 生成：`python scripts/poc_b/make_samples.py`
  → `docs/poc/poc-b/samples/`（5 个合成 PDF + `manifest.json`）
- 评估：

```bash
python scripts/poc_b/evaluate.py --engine builtin   # 现有解析器（pypdfium2 + OCR）
python scripts/poc_b/evaluate.py --engine docling   # 需先安装 docling
```

指标：**段落覆盖率**（归一化子串命中）、**CER**（字符错误率）、**表格单元格命中率**。

样本说明：

| 样本 | 覆盖点 |
|---|---|
| text-basic | 基础段落文本 |
| table-basic | 3 列表格（付款计划） |
| two-column | 双栏排版 |
| scan-noisy | 150dpi 扫描 + 噪点 + 合成印章，OCR |
| scan-low-quality | 90dpi 降采样 + JPEG q15，低质量扫描 |

> 合成样本只验证评估链路与相对差异；最终判定须用**脱敏真实扫描件**复核（R3 之后的真实样本轮）。

## 2. 内置解析器基线（2026-12-04，`result-builtin.md`）

| 样本 | 段落覆盖 | CER | 表格命中 |
|---|---|---|---|
| text-basic | 1.000 | 0.000 | — |
| table-basic | 1.000 | 0.276 | 1.000 |
| two-column | 1.000 | 0.157 | — |
| scan-noisy | 1.000 | 0.000 | — |
| **scan-low-quality** | **0.000** | **1.000** | — |

**发现**：低质量扫描件（约 45dpi 等效）现有 OCR 完全失败——这是真实缺口，
也是 Docling（或预处理增强）需要证明价值的场景。表格文本可提取但线性化顺序导致 CER 偏高，
需按单元格命中率评估而非 CER。

## 2.1 Docling 首轮（2026-12-04，`result-docling.md`）

> 配置：docling 2.156.0；**TableFormer（accurate）已启用**，模型从本地 artifacts 加载
> （hf-mirror 下载 203MB safetensors + RapidOCR 中文模型）。

| 样本 | 内置 覆盖/CER | Docling 覆盖/CER | 结论 |
|---|---|---|---|
| text-basic | 1.000 / 0.000 | 1.000 / 0.000 | 持平 |
| table-basic | 1.000 / 0.276（命中 1.0） | 0.833 / 1.259（命中 0.833） | **内置更优**（缺“—”类单元格） |
| two-column | 1.000 / 0.157 | 1.000 / 0.186 | 内置略优 |
| scan-noisy | 1.000 / 0.000 | 1.000 / 0.000 | 持平 |
| **scan-low-quality** | **0.000 / 1.000** | **0.000 / 0.259** | **Docling 明显改善 CER，但仍无完整段落** |

**首轮结论（暂定）**：
- 补齐 TableFormer 后，表格单元格命中仍低于内置（0.833 vs 1.000）且 CER 更差；
  正常文本/噪声扫描无优势，双栏略差；
- 唯一实质改善是低质量扫描的 CER（1.0 → 0.259），但段落覆盖率仍为 0；
- **暂不接入**，保持“疑难格式可选 adapter”候选；最终判定待真实脱敏样本轮。

## 3. Docling 接入（已完成首轮）

1. ✅ 安装：docling 2.156.0（清华 PyPI 镜像；依赖 torch 2.15 / transformers 5.25）；
2. ✅ 记录版本与模型来源到 `THIRD_PARTY_COMPONENTS.md`；
3. ✅ 模型补齐：layout-heron（HF 缓存）、TableFormer accurate + RapidOCR 中文模型
   （hf-mirror 直下到 `~/.cache/docling-artifacts`，绕过 HF Xet 停滞）；
4. ✅ 运行 `--engine docling` 生成 `result-docling.md`；
5. 待做：峰值内存对比（`/usr/bin/time -l`）与真实脱敏样本轮
   （接入口径见 `real-samples/README.md`）。

## 4. 建议达标线（PoC 内部）

| 指标 | 内置 Parser | Docling 目标 |
|---|---|---|
| 段落覆盖率（正常样本） | ≥0.98 | 不低于内置 |
| 表格单元格命中 | — | ≥0.95 |
| 正常扫描 CER | ≤0.03 | 不劣于内置 |
| 低质量扫描 CER | 1.0（失败） | **显著改善**（≤0.3 为佳） |
| 峰值内存 | 记录基线 | 若 >2× 基线需在接入时限制页数/并发 |

> 最终是否接入由"疑难格式是否显著优于内置 + 资源可接受"决定；不达标则记录不采纳结论。

## 5. 风险与限制

- Docling 依赖重（torch/模型权重），离线安装与分发体积需评估；不得进入主分发包，
  只能作为服务端可选 adapter；
- 合成样本无法覆盖真实印章遮挡、手写批注、装订阴影；真实样本轮必须做；
- 表格结构还原与 `MaterialSegment`/locator schema 的映射需单独设计（段落定位仍是硬要求）。
