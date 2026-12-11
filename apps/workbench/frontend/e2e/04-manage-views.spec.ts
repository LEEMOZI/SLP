/** 期限/审计/Playbook：独立视图，不得再套一层外壳 */

import { test, expect } from '@playwright/test';

async function gotoManageItem(page: import('@playwright/test').Page, label: string) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="管理"]').click(); // 管理域
  await page.locator('.sidebar-v2-secondary-item', { hasText: label }).click();
}

test.describe('管理类页面', () => {
  test('期限中心：无嵌套外壳', async ({ page }) => {
    await gotoManageItem(page, '期限中心');
    await expect(page.locator('.deadlines-main')).toBeVisible();
    await expect(page.locator('.app-shell')).toHaveCount(1);
    await expect(page.locator('.sidebar-v2')).toHaveCount(1);
  });

  test('审计日志：无嵌套外壳', async ({ page }) => {
    await gotoManageItem(page, '审计日志');
    await expect(page.locator('.audit-main')).toBeVisible();
    await expect(page.locator('.app-shell')).toHaveCount(1);
    await expect(page.locator('.sidebar-v2')).toHaveCount(1);
  });

  test('Playbook：无嵌套外壳', async ({ page }) => {
    await gotoManageItem(page, 'Playbook 管理');
    await expect(page.locator('.playbook-main')).toBeVisible();
    await expect(page.locator('.app-shell')).toHaveCount(1);
    await expect(page.locator('.sidebar-v2')).toHaveCount(1);
  });
});
