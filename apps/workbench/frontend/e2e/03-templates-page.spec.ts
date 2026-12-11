/** 文书模板库：独立页面，非遮罩弹窗 */

import { test, expect } from '@playwright/test';

test.describe('文书模板库页', () => {
  test('呈现页面而非遮罩弹窗，且无关闭按钮', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="管理"]').click(); // 管理域
    await page.locator('.sidebar-v2-secondary-item', { hasText: '文书模板库' }).click();

    await expect(page.locator('.page-panel')).toBeVisible();
    await expect(page.locator('.dialog-backdrop')).toHaveCount(0);
    await expect(page.locator('.page-panel button[aria-label="关闭"]')).toHaveCount(0);
    await expect(page.locator('#templates-title')).toHaveText('文书模板库');
  });
});
