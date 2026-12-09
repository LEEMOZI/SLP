# SLP 测试体系审计

> 基线：本地工作区 `main@20572b2` + 未提交改动。测试代码在 `apps/workbench/tests`、`apps/capability_adapter/tests`、`MCP/law-search/tests`。
> 所有结论来自实际执行（`pytest -p no:cacheprovider`，只写临时目录）。

---

## 1. 当前状态

| 项 | 结果 | 证据 |
|---|---|---|
| 测试框架 | pytest 8.4.2（唯一框架） | `venv/bin/python -m pytest --version` |
| 收集用例 | **115 个**（workbench 78 + adapter 37） | `--collect-only` |
| 执行结果 | **115 passed in 4.30s** | 实跑 |
| 覆盖率工具 | ❌ 未安装 `pytest-cov`；无 `.coveragerc` | `import pytest_cov` → ModuleNotFoundError |
| pytest 配置 | ❌ 无 `pytest.ini`/`pyproject.toml`/`setup.cfg`；靠默认发现 | 全仓搜索无结果 |
| 测试数据隔离 | ✅ 全部使用临时目录 + 临时 SQLite；不碰 `~/.slp-workbench` | `conftest.py`、`test_materials.py` |
| 外部依赖替身 | ✅ `StubHealthChecker`、`LitigationGateway`、fake gateway | 各测试文件 |
| 前端测试 | ❌ 0（无 vitest/jest/playwright） | `package.json` |
| CI 执行 | ❌ `build.yml` 无 `pytest`/`npm test` 步骤 | `.github/workflows/build.yml` |
| E2E | ⚠️ 有 `apps/workbench/scripts/smoke-test.sh`（142 行，需 LM Studio），**未纳入 CI、未纳入文档验收** | 脚本头注释 |
| TypeScript | ✅ `npx tsc --noEmit` 退出码 0 | 实跑 |

**一句话**：后端测试写得好、跑得快、隔离干净；但"好测试"没有接入任何门禁，且恰好漏掉了两个 100% 失败的接口。

---

## 2. 已有测试覆盖矩阵

| 领域 | 覆盖情况 | 代表用例 |
|---|---|---|
| 案件生命周期 | ✅ 创建/去重/归档/跨重启/校验 | `test_case_lifecycle`、`test_cases_persist_across_app_restarts` |
| 任务状态机 | ✅ 终态、取消（协作式）、重试保留历史、`recovery_pending` | `test_cancel_is_cooperative_and_retry_preserves_history`、`test_restart_marks_unknown_work_recovery_pending_and_allows_new_attempt` |
| 幂等 | ✅ 同键同内容返回原任务；同键异内容 409 | `test_task_creation_idempotency_returns_existing_and_rejects_changed_request` |
| 材料上传/解析 | ✅ 20MB/100 份限制、归档禁写、跨案隔离、重复材料确认、部分解析 | `test_upload_limits_archived_access_and_cross_case_isolation`、`test_partial_parse_retry_creates_new_version_without_overwriting_old_segments` |
| 解析安全 | ✅ 路径逃逸、哈希不符、伪装扩展名、加密/损坏 PDF | `test_parse_rejects_path_escape_and_hash_mismatch` 等 |
| OCR/定位 | ✅ 页码、段落、行号/字符区间、OCR 页数上限、OCR 不可用 | `test_pdf_uses_text_layer_and_ocr_per_page`、`test_docx_emits_paragraph_and_table_row_locators_without_pages` |
| 检索 | ✅ 多源并行、部分失败、零命中、单源失败、证据隔离 | `test_zero_hits_all_failed_and_partial_source_failure_are_distinct` |
| 摘要 | ✅ 版本、来源冻结、引用校验、内置抽取不调模型、真实模型失败不降级 | `test_builtin_extractive_uses_only_sources_and_never_calls_a_model`、`test_openai_configuration_failure_does_not_fall_back_to_extractive` |
| 合同审查 | ✅ 生成/确认/重试/归档只读/导出 | `test_generate_idempotency_versions_failure_and_retry_preserve_work` |
| 诉讼文书 | ✅ 生成/确认/归档只读/重试；❌ **导出无测试** | `test_archive_case_makes_litigation_docs_readonly` |
| 交付 | ✅ 不可变、事实抽取、可追溯性、草稿导出、DOCX 可读 | `test_exports_are_immutable_across_new_versions`、`test_unverified_fact_blocks_export_and_keep_issues_exports_draft` |
| 迁移 | ✅ v3/v4/v6/v7/v8 升级与幂等 | `test_v7_migration_upgrades_delivery_tables` |
| 健康检查 | ✅ 部分失败、模型已加载、降级不阻塞建案 | `test_readiness_degradation_does_not_block_case_management` |
| 鉴权（sidecar） | ✅ 业务路由需 token，`/v1/capabilities` 免鉴权 | `test_internal_token_protects_every_business_route_but_not_capabilities` |
| 隐私 | ✅ 校验错误不回显敏感输入 | `test_validation_errors_do_not_echo_sensitive_input` |

**评价**：这不是"为了覆盖率写的测试"，而是按业务不变量写的（幂等、冻结、不可变、归档只读、失败不降级），质量高于多数同类项目。

---

## 3. 关键测试缺口（按风险）

| # | 缺口 | 导致/会遗漏的缺陷 | 等级 |
|---|---|---|---|
| G1 | 无 `GET /api/cases/{id}/dashboard` 测试 | 该接口 100% 500（已发生） | **P0** |
| G2 | 无诉讼文书导出测试（markdown/docx/draft/归档） | 导出 100% 500（已发生），且渲染标签错误 | **P0** |
| G3 | 无"打包产物"测试（导入/路径/provider 默认值） | 分发版无检索、无 provider（已发生） | **P0** |
| G4 | 无检索链路集成测试（真实 Chroma/reranker 探活） | reranker 加载失败无人发现（正在发生） | **P0** |
| G5 | 无并发/背压测试 | sidecar 阻塞、任务无上限 | P1 |
| G6 | 无 workbench 鉴权/Host 校验测试 | API 完全裸奔 | P1 |
| G7 | 无 FK/一致性测试（开启 `foreign_keys` 后跑全量套件） | 迁移 7 的错误 FK 被掩盖 | P1 |
| G8 | 无迁移失败/中断恢复测试 | 非原子迁移的二次失败 | P1 |
| G9 | `MCP/law-search` 仅 3 个测试文件（`map_reduce`/`office_reader`/`routing_regression`），覆盖 3.9 万行 | pipeline/evidence_fusion/answer_guard 回归只能靠人工 | P1 |
| G10 | 无前端测试 | 类型漂移、白屏、SSE 语义 | P2 |
| G11 | 无端到端（UI→API→sidecar→DB）自动化 | 同上 G1/G2/G3 | P1 |
| G12 | 无性能/内存基线 | 2.1 GB RSS、OCR +0.66 GB 只写在 README | P2 |
| G13 | 无安全用例（提示注入、`deliver_file` 越权、令牌轮换） | S7 类风险 | P1 |

**统计口径说明**：115 个用例覆盖了 workbench 8 个领域与 adapter 6 个端点的大多数分支。49 个路由中经检索确认**完全无测试**的有 3 个：`GET /api/cases/{id}/dashboard`、`GET /api/tasks/{id}/stream`（SSE）、`POST /api/litigation-docs/{id}/exports`；其余（readiness/capabilities/original/download/searches/evidence/segments/deliveries）均有直接或间接触达。

---

## 4. 测试基础设施问题

| 问题 | 说明 | 建议 |
|---|---|---|
| 无 pytest 配置 | `rootdir` 靠隐式推断；不同 cwd 执行结果可能不同 | 加 `pyproject.toml`：`testpaths`、`markers`（unit/integration/slow/llm）、`filterwarnings=error` |
| 测试跨目录 import | `from conftest import StubHealthChecker` 依赖 pytest 的 sys.path 注入 | 改为 `tests/helpers.py` + 包安装 |
| 轮询式等待 | `wait_for_task` 用 `time.sleep(0.01)` + 4s 超时 | 保留但标注 `flaky` 风险；CI 提高超时 |
| 无覆盖率 | 无法知道增量是否有测试 | 加 `pytest-cov`，先记录基线（建议 `--cov=apps --cov-report=term-missing`），门槛从现状+5% 起 |
| 无分层标记 | 4.4s 全量可接受，但未来接真实模型会很慢 | 标记 `slow`/`llm`，PR 跑 fast，nightly 跑全量 |
| 无失败诊断产物 | 断言失败只给文本 | 加 `--tb=short`、失败时 dump task/evidence 快照 |
| E2E 脚本孤立 | `smoke-test.sh` 需手动启动 LM Studio | 纳入 `Makefile`/CI nightly，输出 JSON 结果 |

---

## 5. 建议的测试体系（与六 Agent 对应）

### 5.1 分层

| 层 | 范围 | 工具 | 门禁 |
|---|---|---|---|
| L1 单元 | 纯函数：`extract_facts`、`parse_risks_from_body`、`article_number_variants`、`chunking` | pytest | 每次提交，<10s |
| L2 契约 | 49 个 workbench 路由 + 10 个 sidecar 路由的请求/响应 schema | pytest + OpenAPI snapshot | 每次提交 |
| L3 集成 | 临时 SQLite + stub gateway（现有 115 项） | pytest | 每次提交，<30s |
| L4 组件 | 真实 Chroma + reranker + judgment FTS + LM Studio（可用时） | pytest `-m llm` | nightly |
| L5 打包 | PyInstaller 产物在干净目录启动、导入、`/v1/capabilities`、一次解析 | bash + pytest | 每次 tag |
| L6 UI | 关键路径：建案→上传→检索→摘要→确认→导出 | Playwright + Tauri driver 或 Web 模式 | nightly |

### 5.2 必须先补的 10 个用例（P0/P1）

1. `test_dashboard_returns_zero_stats_for_new_case`
2. `test_dashboard_counts_confirmed_versions`
3. `test_litigation_export_official_markdown_and_docx`
4. `test_litigation_export_draft_keeps_issues_and_no_orphan_file`
5. `test_delivery_kind_enum_matches_frontend_types`
6. `test_packaged_sidecar_imports_retrieval_and_defaults`（在 CI 的 PyInstaller 产物上跑）
7. `test_retrieval_reranker_unavailable_returns_degraded_not_failed`（或修复后断言 200）
8. `test_workbench_api_rejects_missing_internal_token`
9. `test_foreign_key_check_clean_after_all_flows`
10. `test_concurrent_generation_tasks_are_throttled`

### 5.3 CI 流水线目标

```yaml
# 建议插入 build.yml 的 test job（PR + tag 均触发）
- ruff check .
- ruff format --check .
- pytest -q -m "not llm and not slow" --cov=apps --cov-fail-under=<基线+5>
- cd apps/workbench/frontend && npm ci && npx tsc --noEmit && npm run lint && npm test
- gitleaks detect
# nightly
- pytest -q -m llm            # 需要自托管 runner + LM Studio
- bash apps/workbench/scripts/smoke-test.sh
- 打包产物冒烟（L5）
```

---

## 6. 风险与优先级

| 优先级 | 动作 | 产出 |
|---|---|---|
| 立即 | 补 G1/G2 回归测试（先写失败测试再修） | 两个 P0 有护栏 |
| 立即 | CI 加 `pytest`（web 只需 4.4s） | 115 项从"文档"变"门禁" |
| 2 周 | 加 `pytest-cov` + ruff + 前端 lint；补 G3/G6/G7 | 基线可度量 |
| 2 周 | 把 `MCP/law-search/tests` 纳入统一入口；补 pipeline/answer_guard 关键用例 | 检索回归可发现 |
| 1 个月 | L4/L5/L6 分层与 nightly | 发布前自动验证 |
| 长期 | 固定脱敏评测集（检索 Hit@1、答案覆盖率、引用准确率）随模型/索引变更跑 A/B | 质量回退不发布（与 DEVELOPMENT_PLAN §5 一致） |

**结论**：测试体系不是从零开始，而是"已完成 70%，缺最后一公里（门禁 + 缺口用例）"。把现有 115 项接进 CI 的成本约半天，收益是立刻拦住本报告里的三个 P0 中的两个。
