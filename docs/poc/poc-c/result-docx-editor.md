# PoC-C 结果：docx-engine 候选 1 —— docx-editor

> 日期：2026-11-27。执行细则见 `test-plan.md`；本文件对应其 §5 第 5 步产出。
> 结论先行：**自动硬门槛全部通过（183/183 检查、12/12 案例 PASS）**；
> 按 §6 决策规则，正式"采纳"还差 §4 人工双端验证（Word/WPS 均值 ≥4.0）。

## 1. 引擎与合规信息

| 项 | 值 |
|---|---|
| 引擎 | docx-editor 0.9.0（PyPI） |
| 仓库 | github.com/pablospe/docx-editor（41 stars，pushed 2026-11-16，未归档） |
| 许可证 | **MIT（已核实）**：GitHub License API `spdx_id=MIT` + `/license` 端点 decoded content 复核（2026-11-27） |
| 运行时依赖 | 仅 `defusedxml` 0.7.1（PSFL，Python Software Foundation License，宽松） |
| 语言/平台 | 纯 Python；Linux/macOS/Windows |
| 适配器 | `scripts/poc_c/docx_editor_engine.py`（CLI 契约与 `mock_engine.py` 一致：`--fixtures --out --report`） |

## 2. 适配器映射（manifest case → 引擎调用）

| manifest 语义 | docx-editor 调用 | 结果映射 |
|---|---|---|
| 受保护文档（case09） | `Document.open()` 打开即抛 `DocumentProtectedError` | error："文档受保护（readOnly enforcement），引擎拒绝自动修改" |
| 目标不存在（case10） | `find_all()==0` | error："目标文本未找到（unmatched），拒绝修改" |
| 多处匹配（case12） | `find_all()>1` | error："目标文本出现多处（ambiguous），拒绝静默修改" |
| 替换 | `doc.replace(hit, replace_with)` | ok（原生 `w:ins/w:del` + author/date） |
| 删除（replace 为空，case11） | `doc.delete(hit)` | ok（整段文本进入 `w:delText`） |

输出经 `doc.save(out)` 另存，样件原件不动（SHA-256 前后一致由校验器复核）。
引擎失败路径不产出文件（与 mock_engine 相同的"失败即清理"语义）。

## 3. 逐例结果（check_output.py，183/183）

| 例 | 覆盖点 | 结果 | 备注 |
|---|---|---|---|
| case01 | 普通段落替换 | PASS | 修订计数/接受后投影/delText/加粗不变 |
| case02 | 手动编号条款 | PASS | 编号文本完整 |
| case03 | 自动编号 + 已开 Track Changes | PASS | 编号保留、样式集合不变 |
| case04 | 表格（含合并单元格） | PASS | 表格结构/合并不变，单元格内修订 |
| case05 | 跨 run 文本 | PASS | 跨 run 修订正确、粗体字符数不变 |
| case06 | 既有修订（他人作者） | PASS | 既有修订保留、作者可区分 |
| case07 | 批注线程 ×2 | PASS | 批注数与引用 id 全保留 |
| case08 | 页眉页脚 | PASS | 逐字不变 |
| case09 | 受保护文档 | PASS（error 拒绝） | `DocumentProtectedError`，无产物 |
| case10 | 目标不存在 | PASS（error 拒绝） | unmatched，无产物 |
| case11 | 整段删除 | PASS | delText 保留全文 |
| case12 | 多处匹配 | PASS（error 拒绝） | ambiguous，无产物 |

失败清单：无引擎缺陷。开发期 2 处适配器问题（非引擎问题）已修正：
`version` 为函数而非模块属性；`AmbiguousTextError` 等库异常带必填字段、
不可直接 raise（改用适配器本地 `EngineRejected`，避免库异常二次包装消息）。

## 4. 已知限制与观察（R4 接入前须知）

1. **PyPI 0.9.0 的 `replace()` 要求先 `find_all()` 取 `SearchResult`**：
   README 描述的"免 ref 全文搜索"是 main 分支未发布特性。适配器自行做唯一性判定
   （0 hits → unmatched、>1 → ambiguous），语义与硬门槛一致，反而更贴合 R4 的
   "无法唯一定位即报错"要求。
2. **保存 redline 时引擎自动把 settings.xml 的 Track Changes 置为开启**：
   对 R4 是利好（接收方后续编辑继续被跟踪），但需在导出验收时确认为预期行为。
3. **容器部件（页眉/页脚/脚注/尾注）编辑不在库 scope 内**：本轮门槛只要求
   "不被破坏"（case08 通过）。若 R4 需要**修改**页眉页脚文本，需另行评估
   （风险注记，当前需求为只读保持，已满足）。
4. **`note=` 参数可把修改理由锚定为批注**（挂在它创建的修订上、接受/拒绝后自动删除）：
   本轮为对齐 mock 基线未启用；R4 的 `{理由}` 字段可直接映射，属加分项。
5. `rewrite_paragraph()` 提供整段重写 + 词级 diff，可作为 R4 处理
   "模型给出整段新文本"场景的备用入口。
6. 红线（redaction）为永久拒绝设计——与本系统"不得静默直改/不得篡改历史"原则一致。

## 5. 依赖树

```
docx-editor 0.9.0
└── defusedxml 0.7.1        # PSFL
```

## 6. 结论

- **自动验证：达标**（12/12 案例 PASS、183/183 检查通过，2026-11-27）。
- **人工验证（WPS 单端）：达标**——2026-12-04 用户确认 9 个样件（case01-08、case11）
  全部合格（修订显示、接受后文本、格式保持、既有修订与批注保留）。
- **正式采纳状态**：WPS 单端达标；第二端（Word 桌面 / Word 在线 / LibreOffice）补测通过后
  正式采纳（WPS 不替代 Word 的 OOXML 兼容性结论）。**引擎选型事实已定**，R4 适配层可先行开发；
  `THIRD_PARTY_COMPONENTS.md` 状态在第二端补测后由"候选"改为"在用"。

### 人工验证记录（待填）

> 2026-12-04 调整：本机未安装 Microsoft Word / LibreOffice，先做 **WPS 单端**验证；
> WPS 均值 ≥4.0 记为「单端达标」，**第二端（Word 桌面/Word 在线/LibreOffice）补测通过后方可正式采纳**
> （WPS 不能替代 Word 的 OOXML 兼容性结论）。

评分：5=修订显示正确、接受后文本与格式完全符合；4=符合，仅有轻微显示差异；3=可用但需修正；
2=明显问题；1=不可用。

| 样件 | 预期要点 | WPS（1-5） | 第二端（待补测） | 问题记录 |
|---|---|---|---|---|
| case01-plain | “三十日”→“六十日”；加粗字符数不变 | ✓ | ☐ | |
| case02-manual-numbering | 仅目标句变更，“第一条/第二条”编号完整 | ✓ | ☐ | |
| case03-auto-numbering | 自动编号保留、样式不变 | ✓ | ☐ | |
| case04-table-merged | 表格列数/合并单元格不变，单元格内修订正常 | ✓ | ☐ | |
| case05-cross-run | 跨 run 替换正确，粗体字符数不变 | ✓ | ☐ | |
| case06-existing-revisions | **两套作者**并存：既有修订（Opposing Counsel）未被接受，新修订可区分 | ✓ | ☐ | |
| case07-comments | 2 条既有批注仍在、引用正确 | ✓ | ☐ | |
| case08-header-footer | 页眉页脚逐字不变 | ✓ | ☐ | |
| case11-delete-paragraph | 整段删除显示删除线，接受后该段内容消失 | ✓ | ☐ | |

> case09（受保护）/ case10（目标不存在）/ case12（多处匹配）没有输出文件——自动校验已确认引擎报错拒绝，无需人工打开。
>
> **WPS 列：用户 2026-12-04 确认 9 例全部合格**（未逐例打分，记 ✓）。第二端（Word/LibreOffice/Word 在线）补测通过后正式采纳。
