/** I1 E2E 基础骨架：审计日志测试 */

import { test, expect } from '@playwright/test';

test.describe('审计日志', () => {
  test('应能访问审计日志页面', async ({ page }) => {
    await page.goto('/');
    
    // 点击审计日志入口
    await page.click('button:has-text("审计日志")');
    await expect(page.locator('.audit-main')).toBeVisible();
  });

  test('应显示审计日志列表', async ({ page }) => {
    await page.goto('/');
    await page.click('button:has-text("审计日志")');
    
    // 验证审计日志列表存在
    await expect(page.locator('.audit-list')).toBeVisible();
  });
});