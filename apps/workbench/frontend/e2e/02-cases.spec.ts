/** I1 E2E 基础骨架：案件管理测试 */

import { test, expect } from '@playwright/test';

test.describe('案件管理', () => {
  test('应能打开我的案件视图', async ({ page }) => {
    await page.goto('/');
    
    // 点击我的案件视图
    await page.click('button:has-text("我的案件")');
    await expect(page.locator('.case-panel')).toBeVisible();
  });

  test('应能打开任务中心视图', async ({ page }) => {
    await page.goto('/');
    
    // 点击任务中心视图
    await page.click('button:has-text("任务中心")');
    await expect(page.locator('.task-center')).toBeVisible();
  });
});