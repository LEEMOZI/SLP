/** I1 E2E 基础骨架：期限中心测试 */

import { test, expect } from '@playwright/test';

test.describe('期限中心', () => {
  test('应能访问期限中心页面', async ({ page }) => {
    await page.goto('/');
    
    // 点击期限中心入口
    await page.click('button:has-text("⏰")');
    await expect(page.locator('.deadlines-main')).toBeVisible();
  });

  test('应显示期限列表', async ({ page }) => {
    await page.goto('/');
    await page.click('button:has-text("⏰")');
    
    // 验证期限列表存在
    await expect(page.locator('.deadlines-list')).toBeVisible();
  });

  test('应能创建新期限', async ({ page }) => {
    await page.goto('/');
    await page.click('button:has-text("⏰")');
    
    // 点击创建期限按钮
    await page.click('button:has-text("创建期限")');
    await expect(page.locator('.modal-overlay')).toBeVisible();
  });
});