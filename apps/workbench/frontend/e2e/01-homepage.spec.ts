/** I1 E2E 基础骨架：首页测试 */

import { test, expect } from '@playwright/test';

test.describe('首页', () => {
  test('应正确显示品牌标识', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sidebar-brand .sidebar-logo')).toHaveText('SLP');
  });

  test('应显示服务状态指示器', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sidebar-service-status')).toBeVisible();
  });

  test('应显示概览视图', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.home-overview')).toBeVisible();
  });
});

test.describe('导航', () => {
  test('应能切换到我的案件视图', async ({ page }) => {
    await page.goto('/');
    await page.click('button:has-text("我的案件")');
    await expect(page.locator('.view-content')).toBeVisible();
  });

  test('应能切换到任务中心视图', async ({ page }) => {
    await page.goto('/');
    await page.click('button:has-text("任务中心")');
    await expect(page.locator('.task-center')).toBeVisible();
  });
});