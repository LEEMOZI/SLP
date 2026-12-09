#!/usr/bin/env python3
"""
性能基准测试脚本
用于测量 SLP 关键路径的性能指标
"""

import os
import statistics
import time
from pathlib import Path

# 设置环境变量
os.environ["SLP_WORKBENCH_TOKEN"] = ""
os.environ["SLP_WORKBENCH_ALLOWED_HOSTS"] = "testserver,127.0.0.1:8780,localhost:8780,127.0.0.1,localhost"

# 确保使用虚拟环境
import sys

if not sys.prefix.endswith("1-SLP/venv"):
    print("请使用虚拟环境运行此脚本")
    sys.exit(1)

from fastapi.testclient import TestClient

from apps.workbench.backend.app import create_app
from apps.workbench.backend.cases import CaseRepository
from apps.workbench.backend.health import ReadinessReport


class StubHealthChecker:
    def __init__(self, status="ready"):
        self.status = status

    async def check(self):
        return ReadinessReport(
            status=self.status,
            can_manage_cases=True,
            available_count=1,
            total_count=1,
            checked_at="2026-12-09T00:00:00.000Z",
            services=[],
        )


def benchmark_startup():
    """启动性能测试"""
    print("\n=== 启动性能测试 ===")

    start = time.time()
    repo = CaseRepository(Path("/tmp/benchmark.db"))
    TestClient(create_app(repository=repo, health_checker=StubHealthChecker()))
    elapsed = time.time() - start

    print(f"后端初始化时间: {elapsed:.3f}秒")
    return elapsed


def benchmark_case_creation():
    """案件创建性能测试"""
    print("\n=== 案件创建性能测试 ===")

    tmp_path = Path("/tmp/benchmark")
    tmp_path.mkdir(exist_ok=True)
    repo = CaseRepository(tmp_path / "workbench.db")
    client = TestClient(create_app(repository=repo, health_checker=StubHealthChecker()))

    times = []
    for i in range(5):
        start = time.time()
        client.post("/api/cases", json={"name": f"测试案件 {i}"})
        elapsed = time.time() - start
        times.append(elapsed)
        print(f"案件 {i + 1} 创建时间: {elapsed:.3f}秒")

    print(f"平均时间: {statistics.mean(times):.3f}秒")
    print(f"最小时间: {min(times):.3f}秒")
    print(f"最大时间: {max(times):.3f}秒")
    return times


def benchmark_health_check():
    """健康检查性能测试"""
    print("\n=== 健康检查性能测试 ===")

    tmp_path = Path("/tmp/benchmark")
    tmp_path.mkdir(exist_ok=True)
    repo = CaseRepository(tmp_path / "workbench.db")
    client = TestClient(create_app(repository=repo, health_checker=StubHealthChecker()))

    times = []
    for i in range(10):
        start = time.time()
        client.get("/api/readiness")
        elapsed = time.time() - start
        times.append(elapsed)
        print(f"健康检查 {i + 1}: {elapsed:.3f}秒")

    print(f"平均时间: {statistics.mean(times):.3f}秒")
    print(f"P50: {statistics.median(times):.3f}秒")
    return times


def benchmark_home_aggregation():
    """首页聚合性能测试"""
    print("\n=== 首页聚合性能测试 ===")

    tmp_path = Path("/tmp/benchmark")
    tmp_path.mkdir(exist_ok=True)
    repo = CaseRepository(tmp_path / "workbench.db")
    client = TestClient(create_app(repository=repo, health_checker=StubHealthChecker()))

    # 先创建一些数据
    for i in range(5):
        client.post("/api/cases", json={"name": f"测试案件 {i}"})

    times = []
    for i in range(5):
        start = time.time()
        client.get("/api/home")
        elapsed = time.time() - start
        times.append(elapsed)
        print(f"首页聚合 {i + 1}: {elapsed:.3f}秒")

    print(f"平均时间: {statistics.mean(times):.3f}秒")
    return times


def main():
    """运行所有基准测试"""
    print("=" * 60)
    print("SLP 性能基准测试")
    print("=" * 60)

    results = {}

    try:
        results["startup"] = benchmark_startup()
        results["case_creation"] = benchmark_case_creation()
        results["health_check"] = benchmark_health_check()
        results["home_aggregation"] = benchmark_home_aggregation()
    except Exception as e:
        print(f"测试失败: {e}")
        import traceback

        traceback.print_exc()
        return 1

    # 输出摘要
    print("\n" + "=" * 60)
    print("性能基准测试摘要")
    print("=" * 60)

    if "startup" in results:
        print(f"后端初始化: {results['startup']:.3f}秒")
    if "case_creation" in results:
        print(f"案件创建 (平均): {statistics.mean(results['case_creation']):.3f}秒")
    if "health_check" in results:
        print(f"健康检查 (平均): {statistics.mean(results['health_check']):.3f}秒")
    if "home_aggregation" in results:
        print(f"首页聚合 (平均): {statistics.mean(results['home_aggregation']):.3f}秒")

    print("\n性能目标:")
    print("- 后端初始化: < 1秒")
    print("- 案件创建: < 0.5秒")
    print("- 健康检查: < 0.2秒")
    print("- 首页聚合: < 0.5秒")

    return 0


if __name__ == "__main__":
    sys.exit(main())
