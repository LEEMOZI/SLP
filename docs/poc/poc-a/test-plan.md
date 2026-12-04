# PoC-A：china-law-mcp 引用核验对照试验

> 状态：**评估框架就绪，等待外部依赖与真实样本**（2026-12-04）。
> 上游：`DEVELOPMENT_PLAN.md` R3；目标：为摘要/审查/文书生成增加**第二校验器**。

## 1. 目的

验证 `china-law-mcp`（或等效独立法条库）能否作为第二校验器，对主检索给出的引用做
**独立核验**：条文是否存在、是否现行有效、是否被修订/废止。

## 2. 达标线（来自 R3）

- 样本：≥200 条**真实**检索/引用样本（覆盖有效 / 无效 / 已修订 / 不确定）；
- precision（判为 valid 中确实有效的比例）≥ **99%**；
- **关键有效性错误 = 0**（把无效/已修订条文判为有效）；
- 未覆盖或无法确认 → 必须返回 `unknown`，不得猜。

## 3. 依赖与数据状态（2026-12-04 更新）

| 项 | 状态 |
|---|---|
| `china-law-mcp` 安装与调用 | ✅ `@ansvar/chinese-law-mcp@3.0.0`（Apache-2.0，npm 元数据）已装于 `~/.cache/china-law-mcp`；stdio MCP 适配器 `scripts/poc_a/china_law_verifier.py` 可用 |
| 数据库新鲜度 | ⚠️ 服务返回 `data_freshness: Database is 281 days old`（库龄约 9 个月），**必须记录为风险** |
| ≥200 条真实样本 | ❌ 0 条已标注（`samples.template.jsonl` 仅 10 条格式示例，全部 `todo`） |
| 律师标注 | ❌ 未开始 |

> 在这些条件满足前，**不得**宣称 PoC-A 通过，也不得把第二校验器接入生产链路。

**链路实测（10 条模板样例，非判定）**：`verifier.template.jsonl` 输出
7 valid / 1 invalid（司法解释第六十五条）/ 2 amended（民诉法第三十四条、公司法第八十八条）
/ 0 unknown；因无 ground truth 标签，`evaluate.py` 报告 0 条已标注、判定 FAIL（符合预期）。

## 4. 数据集格式

每行一条（JSONL，schema 见 `dataset.schema.json`）：

```json
{"id":"pa-001","citation":{"law_name":"《中华人民共和国民法典》","article":"第五百八十五条"},
 "context":"违约金调整","expected":"valid","label_status":"labeled","note":"来源：某脱敏审查意见"}
```

- `expected`：`valid` / `invalid` / `amended` / `unknown`；
- `label_status`：`labeled` 才参与指标；`todo` 表示待标注；
- 样本来源：历史脱敏审查意见、检索报告、文书草稿中的引用；**不得**用模型生成的引用充当真实样本。

## 5. 评估器与校验器

```bash
# ① 第二校验器批量输出 verifier.jsonl（stdio MCP）
python scripts/poc_a/china_law_verifier.py \
  --labeled docs/poc/poc-a/labeled.jsonl \
  --out docs/poc/poc-a/verifier.jsonl

# ② 对比标注并计算指标
python scripts/poc_a/evaluate.py \
  --labeled docs/poc/poc-a/labeled.jsonl \
  --verifier docs/poc/poc-a/verifier.jsonl
```

`verifier.jsonl` 由第二校验器批量输出：`{id, status, evidence?}`。
评估器输出 `result.json` / `result.md`，并按阈值 exit 1（未通过时）。

## 6. 采样分层（200 条建议）

| 类型 | 建议占比 | 说明 |
|---|---|---|
| valid | 50% | 现行有效常用条文 |
| invalid | 25% | 不存在/条文号错误/已废止 |
| amended | 15% | 已被修订（新旧对照） |
| unknown | 10% | 来源无法确认，应返回 unknown |

覆盖法律/行政法规/司法解释/地方性法规；至少 30% 来自真实合同审查场景。

## 7. 步骤

1. 确认 `china-law-mcp` 包源、许可证、离线可用性（不引入云端密钥）；
2. 律师按 §6 分层整理并标注 200 条样本（双人复核争议项）；
3. 用第二校验器批量核验 → `verifier.jsonl`；
4. 跑评估器；未达标则记录失败类型（误判 valid 的条文清单）；
5. 结论：达标 → 作为第二校验器接入（不替换主检索）；不达标 → 记录限制，暂不接入。

## 8. 风险

- 数据集时效性：第二校验器自身库若滞后，会把已修订条文判为有效——需记录库版本/更新日期；
- 引用格式差异（中文数字/阿拉伯数字、修正案名称）需归一化；
- 真实样本涉及客户信息，必须脱敏后入库。
