/** I1 E2E 基础骨架：Playbook 管理测试 */

import { test, expect } from '@playwright/test';

test.describe('Playbook 管理', () => {
  test('应能访问 Playbook 页面', async ({ page }) => {
    await page.goto('/');
    
    // 点击 Playbook 管理入口
    await page.click('button:has-text("Playbook 管理")');
    await expect(page.locator('.playbook-main')).toBeVisible();
  });

  test('应显示 Playbook 规则列表', async ({ page }) => {
    await page.goto('/');
    await page.click('button:has-text("Playbook 管理")');
    
    // 验证 Playbook 列表存在
    await expect(page.locator('.playbook-list')).toBeVisible();
  });
});