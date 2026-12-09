# SLP 性能基准测试

## 运行基准测试

```bash
cd /Users/simon/Documents/1-SLP
./venv/bin/python scripts/benchmark.py
```

## 性能目标

| 指标 | 目标 | 当前 |
|---|---|---|
| 后端初始化 | < 1秒 | ~0.02秒 |
| 案件创建 | < 0.5秒 | ~0.002秒 |
| 健康检查 | < 0.2秒 | ~0.001秒 |
| 首页聚合 | < 0.5秒 | ~0.002秒 |

## 性能测试场景

### 1. 启动性能
- 后端初始化时间
- 前端启动时间
- 数据库连接时间

### 2. 案件创建性能
- 创建单个案件
- 批量创建案件
- 案件查询性能

### 3. 检索性能
- 法规检索响应时间
- 类案检索响应时间
- 引用验证响应时间

### 4. 大文件处理
- 68M 级裁判文书检索
- OCR 内存峰值
- 大文件解析时间

### 5. 并发性能
- 多用户并发访问
- 任务并发执行
- 数据库连接池

## 性能分析工具

### cProfile

```bash
# 分析 Python 代码性能
python -m cProfile -o profile.out your_script.py
snakeviz profile.out
```

### Py-Spy

```bash
# 实时性能分析
pip install py-spy
py-spy top --pid <pid>
```

### 内存分析

```bash
# 分析内存使用
pip install tracemalloc
python -m tracemalloc your_script.py
```

## 性能优化策略

### 1. 启动优化
- 懒加载模型
- 并行初始化服务
- 缓存数据库连接

### 2. 检索优化
- 索引优化
- 查询缓存
- 分页限制

### 3. 大文件处理
- 流式处理
- 内存限制
- 分块处理

### 4. 并发优化
- 连接池
- 异步处理
- 任务队列

## 性能监控

### 关键指标
- API 响应时间 P50/P95/P99
- 数据库查询时间
- 内存使用峰值
- CPU 使用率

### 监控工具
- Prometheus + Grafana
- Datadog
- 自定义日志分析

## 性能回归检测

```bash
# 运行基准测试
./venv/bin/python scripts/benchmark.py

# 对比历史数据
# 如果性能回退 > 10%，触发告警
```

## 性能改进流程

1. **测量**: 运行基准测试获取基线
2. **分析**: 使用 profiling 工具定位瓶颈
3. **优化**: 实施优化方案
4. **验证**: 重新运行基准测试
5. **提交**: 提交优化代码和新基线