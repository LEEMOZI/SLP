/** 客户与联系人：必须是可正常使用的独立页面，而不是关不掉的弹窗 */

import { test, expect } from '@playwright/test';

test.describe('客户与联系人页', () => {
  test('从菜单进入后呈现页面而非遮罩弹窗', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="管理"]').click(); // 管理域
    await page.locator('.sidebar-v2-secondary-item', { hasText: '客户与联系人' }).click();

    await expect(page.locator('.page-panel')).toBeVisible();
    // 关键回归：不应出现模态遮罩
    await expect(page.locator('.dialog-backdrop')).toHaveCount(0);
    // 关键回归：页面模式下不应有「关闭」按钮
    await expect(page.locator('.page-panel button[aria-label="关闭"]')).toHaveCount(0);
  });

  test('页面内标题正确且可继续操作其它菜单', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="管理"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '客户与联系人' }).click();
    await expect(page.locator('#clients-title')).toHaveText('客户与联系人');

    // 能自由切走 —— 之前的问题就是「进去了出不来」
    await page.locator('.sidebar-v2-secondary-item', { hasText: '期限中心' }).click();
    await expect(page.locator('.deadlines-main')).toBeVisible();
  });
});
