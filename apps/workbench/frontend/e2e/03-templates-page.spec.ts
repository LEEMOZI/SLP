/** 模板库：独立页面，内含文书模板与任务模板两个子模块 */

import { test, expect } from '@playwright/test';

test.describe('模板库页', () => {
  test('模板库包含文书模板与任务模板两个功能块', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '模板库' }).click();

    await expect(page.locator('.template-library-main')).toBeVisible();
    await expect(page.locator('.template-library-head h1')).toContainText('模板库');
    await expect(page.locator('.template-library-block')).toHaveCount(2);

    const documentBlock = page.locator('.template-library-block[aria-label="文书模板"]');
    await expect(documentBlock).toBeVisible();
    await expect(documentBlock.locator('#templates-title')).toContainText('文书模板');
    await expect(documentBlock.locator('#templates-title')).toContainText('法律文件范本');
    await expect(documentBlock.locator('.dialog-backdrop')).toHaveCount(0);
    await expect(documentBlock.locator('button[aria-label="关闭"]')).toHaveCount(0);

    const taskBlock = page.locator('.template-library-block[aria-label="任务模板"]');
    await expect(taskBlock).toBeVisible();
    await expect(taskBlock.locator('.task-templates-main h1')).toContainText('任务模板');
    await expect(taskBlock.locator('.panel-section-heading h4')).toHaveCount(0);

    await expect(documentBlock.locator('#templates-title')).toHaveCSS('font-size', '16px');
    await expect(taskBlock.locator('.task-templates-main h1')).toHaveCSS('font-size', '16px');
  });
});
