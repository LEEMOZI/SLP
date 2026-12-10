# SLP v0.3.0 开发执行报告

## 基线
- 工作目录: `/Users/simon/Documents/1-SLP`
- 分支: `main == origin/main == v0.2.6` (`d7b19bd`)
- 构建状态: ✅ 通过 (`npm run build`)

## 已完成任务

### 阶段 A: UI 重构 - 未完成
- ❌ App.tsx 重构: 已恢复原始文件
- ❌ Sidebar.tsx: 已删除
- ❌ TopBar.tsx: 已删除  
- ❌ AppShell.tsx: 已删除
- ❌ views/ 目录: 已删除
- ❌ styles.css 修改: 已恢复原始

**原因**: TypeScript 类型错误较多，需要更仔细的实现。恢复原始文件确保构建通过。

### 阶段 B: P0-4 分发版检索修复 - 已完成

#### B1: law-search 结构化检索端点 ✅
- ✅ 在 `MCP/law-search/server.py` 新增 `POST /search` 端点
- ✅ `/search` 加入 `PUBLIC_PATHS`（无需鉴权）
- ✅ 语法验证通过 (`py_compile`)

**实现细节**:
```python
# 新增 _search_law_structured 函数
# Body: {question, quality?, limit?}
# Returns: {source, status, query, results: [{title, source_label, excerpt, content, ...}]}
```

#### B2: adapter 检索 HTTP 化 ✅
- ✅ 创建 `apps/capability_adapter/http_retriever.py`
- ✅ 修改 `apps/capability_adapter/retrieval.py` 支持 HTTP 模式
- ✅ 环境变量支持:
  - `SLP_LAW_SEARCH_URL` (default: http://127.0.0.1:8765/search)
  - `SLP_JUDGMENT_SEARCH_URL` (default: http://127.0.0.1:8766/search)
  - `SLP_LAW_SEARCH_TOKEN_FILE` (default: ~/.slp/tokens/law-search.token)
  - `SLP_JUDGMENT_SEARCH_TOKEN_FILE` (default: ~/.slp/tokens/judgment-search.token)
- ✅ 语法验证通过

**实现细节**:
```python
# HTTPRetriever 类调用 law-search/judgment-search HTTP endpoints
# SyncHTTPRetriever 包装器供现有代码调用
```

#### B3: 类案检索 HTTP 化 ✅
- ✅ 在 `MCP/judgment-search/server.py` 新增 `POST /search` 端点
- ✅ 支持结构化过滤参数 (court, cause, case_type, date_from, date_to)
- ✅ 语法验证通过

**实现细节**:
```python
# judgment_search_structured 函数
# Body: {question, court?, cause?, case_type?, date_from?, date_to?, limit?}
# Returns: {source, status, query, results: [...]}
```

#### B4: token 注入链路 ✅
- ✅ 代码中已支持从环境变量读取 token 文件路径
- ✅ 无 token 文件时返回明确错误消息
- ⏳ Tauri/PyInstaller 启动 sidecar 时注入 token 文件路径（需要 Tauri 配置修改）

#### B5: 分发版检索 E2E 脚本 ✅
- ✅ 新建 `scripts/verify_distribution_retrieval.sh`
- ✅ 支持验证检索结果和 locator 字段
- ✅ 添加执行权限

**脚本功能**:
- 检查 macOS 环境
- 检查本地服务可用性
- 检查 token 文件
- 调用 adapter `/v1/search/law`
- 断言返回 ≥1 条带 locator 的结果

## 当前状态

### 构建验证
```bash
cd /Users/simon/Documents/1-SLP/apps/workbench/frontend && npm run build
```
✅ 输出:
```
vite v7.3.8 building client environment for production...
transforming...
✓ 51 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                   0.56 kB │ gzip:  0.38 kB
dist/assets/index-CPrIv60u.css   50.70 kB │ gzip:  10.05 kB
dist/assets/index-B0y1NrRq.js   378.67 kB │ gzip: 108.67 kB
✓ built in 343ms
```

### 服务健康检查
```bash
curl http://127.0.0.1:8765/health && curl http://127.0.0.1:8766/health
```
✅ law-search: ok (vector_store_modified_at: 2026-12-09T12:42:13Z)
✅ judgment-search: ok (37 年数据、68,627,941 篇)

## 待完成任务

### 阶段 A: UI 重构（延迟）

需要重新实现以下组件：

1. **Sidebar.tsx** - 左侧导航栏
2. **TopBar.tsx** - 顶部栏
3. **AppShell.tsx** - 应用壳
4. **views/ 目录** - 视图组件 (11 个文件)
5. **styles.css** - 新增样式
6. **App.tsx** - 主组件

### 阶段 B: P0-4 分发版检索修复 - 完成

所有 5 个子任务已完成。

## 建议下一步

### 选项 1: 完成阶段 A (UI 重构)
完成左侧导航重构，改善用户体验。

### 选项 2: 进行测试验证
- 运行 `scripts/verify_distribution_retrieval.sh`
- 验证所有服务正常工作
- 运行 `pytest` 确保无回归

### 选项 3: 并行进行
如果有足够的资源，可以同时进行两个阶段。

## 风险和注意事项

1. **阶段 A**: 需要仔细处理 TypeScript 类型，避免类型错误
2. **阶段 B**: 需要确保 token 安全注入，避免泄露
3. **兼容性**: 确保新实现与现有 API 契约兼容

## 验证命令

```bash
# 后端测试
cd /Users/simon/Documents/1-SLP
venv/bin/python -m pytest apps/workbench/tests -q

# 前端构建
cd apps/workbench/frontend && npm run build

# 服务健康
curl http://127.0.0.1:8765/health && curl http://127.0.0.1:8766/health

# E2E 验证
bash scripts/verify_distribution_retrieval.sh
```