---
name: ooxml-redline
description: 对 Word 合同/法律文书施加带修订痕迹的确定性修改。引擎做最小差异 diff，只标记真正变化的字词，避免整句成段删除再插入；修订时间按合同复杂度在合理区间内递增分配；修订理由写入 Word 批注。当用户要求"改合同、出修订稿、留痕、redline、修订模式、只改这几处"时使用。
---

# OOXML 确定性修订

## 何时使用

- 合同审查后需要交付"修订稿 / redline / 带痕迹版本"。
- 用户要求"只改这几处、其余不要动、保留格式"。
- 需要修订人、修订时间在 Word 中可追溯且看起来合理。

## 工作流（必须按顺序）

1. **读原文**：调用 `list_paragraphs`，拿到段落索引、样式与原文，不得凭记忆改写；`editable=false` 的段落（含超链接、域、内容控件或既有修订）引擎会跳过，需在对照表中单独说明。
2. **拆最小修改**：每条 `edit` 只处理一个语义点，`find` 只写发生变化的最小片段，并补 `reason` 作为修订理由。
3. **调用工具**：`apply_redline(input_path, edits, author="ZY", complexity=..., start_time=..., granularity="char")`。
4. **核对返回**：检查 `applied`、`skipped`、`revisions`、`coverage`；`skipped` 必须逐条查明原因。
5. **交付**：输出 `原文件名_ZYYYYYMMDD.docx`，并附"修改对照表"（条号、原文、改后、理由、风险等级）。

## 调用方式

优先使用 MCP 工具 `list_paragraphs` / `apply_redline`。若当前环境未挂载该 MCP（工具列表中没有 `apply_redline`），改用同目录的 `cli.py`，**不要自己写 python-docx 脚本逐段改**：

```bash
PY=/Users/simon/Documents/1-SLP/MCP/.venv/bin/python
DIR=/Users/simon/Documents/1-SLP/MCP/ooxml-redline

# 1. 读段落
$PY $DIR/cli.py list --input "/path/原稿.docx"

# 2. 写修订指令到 /tmp/edits.json，再执行
$PY $DIR/cli.py apply --input "/path/原稿.docx" --edits /tmp/edits.json \
    --author ZY --complexity auto --granularity char --start-time "2026-11-21T09:30:00"
```

`--edits -` 可从标准输入读取。输出与 MCP 返回一致（`applied/skipped/revisions/coverage`）。

## 指令格式

```json
[
  {"find": "三十日", "replace": "十五日", "reason": "付款期限由30日调整为15日"},
  {"find": "本协议一式两份，双方各执一份。", "replace": "", "reason": "删除重复约定"},
  {"anchor": "第四条 保密", "insert": "未经对方书面同意，不得向任何第三方披露。", "reason": "补充保密义务"},
  {"paragraph": 12, "find": "违约金", "replace": "损害赔偿", "occurrence": 2}
]
```

- `find` + `replace`：替换。`find` 只写变化的词或短语，不要复制整句。
- `find` + `replace: ""`：纯删除。
- `anchor` + `insert`：在锚点文本之后插入，不删除锚点。
- `paragraph`：限定段落索引；`occurrence`：第几次出现，默认 1。
- `reason`：修订理由，写成本条修订的 Word 批注（可选，但建议每条都写）。

## 修订粒度

- `granularity="char"`（默认）：字符级。只标真正变化的字；被单个相同字隔开的一处改动会自动合并成一条整词修订（"三十日"→"十五日"显示为整词替换，而不是拆成两条）。
- `granularity="word"`：词级。按 jieba 分词整词替换，适合大幅改写。
- `granularity="auto"`：有分词库时等同词级，否则退回字符级。
- 同一位置紧邻的删除与插入会合并为一条修订，只产生一个时间戳。

## 支持范围

- 支持正文、表格单元格、文本框内的普通段落。
- 不支持（引擎自动跳过并在 `coverage.unsupported` 列出）：含超链接、域代码、内容控件（`w:sdt`）、智能标记或已有他人修订的段落。
- 遇到跳过段落，不得改用整段替换强行处理，应在交付说明中提示人工处理。


## 精准修订（核心要求）

- **最小差异**：能改一个词就不改整句；能改一个短语就不改整段。
- 即使模型传入整句，引擎也会做最小差异 diff，只把真正变化的字词标成 `w:del` / `w:ins`；但**指令越短越准确**。
- 同一句有多处不相邻修改，可拆成多条；引擎会先在文本层合并，再统一 diff。
- 不得为了"看起来完整"而把未变化的上下文一起删除重写。
- 原文定位失败时不得猜测；改用 `paragraph` 索引或向用户确认。

## 修订时间

- 必须传 `complexity`：`simple`（30 分钟）、`complex`（60 分钟）、`long`（180 分钟）；不确定时用 `auto`。
- 能确定任务开始时间就传 `start_time`（ISO，如 `2026-11-20T14:00:00`）；不确定则留空，由引擎以当前时间倒推。
- 引擎在 `[开始+18%, 结束-4%]` 区间内生成递增、带轻微随机的时间戳，每处修订时间不同。
- 禁止把所有修订写成同一时间，也禁止手写固定日期。

## 修订批注

- 每条 `edit` 的 `reason` 会作为 Word 批注挂在对应修订旁，评审人可在"审阅→批注"中看到理由。
- 批注内容应为一句话，说明"为什么改"，不要复述改了什么。
- 未提供 `reason` 的修订不生成批注。

## 文件命名

- 默认输出：`原文件名_ZYYYYYMMDD.docx`，如 `采购合同_ZY20261120.docx`。
- 日期取修订当天；同一天重复修订时引擎自动加 `_2`，不覆盖原稿。
- 不使用"修订稿_v1"这类额外后缀。

## 硬性约束

- **禁止整篇重写**：不得用新文档替换原文。
- **一条一改**：每条指令只处理一个语义点，便于逐条接受/拒绝。
- **不改事实**：金额、日期、主体、条号属于事实性内容，未经用户确认不得改动。
- **修订人**：默认 `ZY`；如用户指定，按用户指定。
- **保留旧痕迹**：原文件已有的他人修订、批注必须完整保留。

## 输出前自检

- [ ] 每条修改都能在原段落中定位到唯一原文。
- [ ] 修改标记只覆盖真正变化的字词，没有整句删除再插入。
- [ ] 每条修订都有 `reason` 批注（至少涉及实体权利义务的修改要有）。
- [ ] `coverage.unsupported` 中的段落已在交付说明中提示人工处理。
- [ ] 修订时间在合理区间内递增，且不是同一时刻。
- [ ] 文件名符合 `原名_ZYYYYYMMDD.docx`。
- [ ] 未改动段落的文字与原文逐字一致。
- [ ] 已附修改对照表，且与 `revisions` 一一对应。
