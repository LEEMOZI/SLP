# SLP 自有 Skill MVP（草案，未审阅）

> 2026-12-04 建立。三项 Skill 均为**草案**，**未经律师审阅，禁止接入任务向导**。
> 本目录只作为律师审阅与评测材料；任何一项通过审阅前不得在 UI/模板注册表中暴露。

## 目录

| Skill | 目录 | 用途 | 对应任务模板（暂未注册） |
|---|---|---|---|
| 法律检索报告 | `legal-research-report/` | 问题 → 可回溯检索报告 | 法律研究（已有生成链路，Skill 版待审） |
| 事实与证据梳理 | `fact-evidence-analysis/` | 材料 → 时间线 + 证据目录 | 事实时间线 / 证据目录（并入 R3） |
| 合同条款审查 | `contract-clause-review/` | 条款 → 风险 + 修改后条款 | 合同审查（`revision` 已接 R4 修订层） |

每个 Skill 包含：

- `SKILL.md`：目的、输入 schema、输出格式、引用格式、**拒绝条件**、审阅闸门
- `schema.json`：输入 JSON Schema
- `examples.jsonl`：10 条脱敏合成样例（输入 + 预期处理类别 + 考察点；
  **不含标准法律答案**，避免用机器生成内容冒充律师结论）

## 校验

```bash
python3 scripts/skills/make_skill_examples.py   # 重新生成样例（确定性）
python3 scripts/skills/validate_skills.py       # 结构校验（10-20 条/项、id 唯一、expected 合法）
```

## 审阅闸门（全部通过后才可注册）

- [ ] 律师逐条审阅三项 SKILL.md 的输出格式与拒绝条件
- [ ] 律师审阅 30 条样例的预期处理类别（proceed / ask_missing / refuse）
- [ ] 法律检索报告：source_id/locator 能命中本地 law-search
- [ ] 事实证据：来源可定位到 material segment
- [ ] 合同条款：样例可被 R4 修订层唯一匹配并生成批注
- [ ] 通过后在模板注册表中登记（当前**不登记**）

## 说明

样例中的当事人（甲/乙公司）、日期与条款均为合成内容，不对应任何真实客户或案件；
样例不包含法律结论，避免与“待核实”原则冲突。
