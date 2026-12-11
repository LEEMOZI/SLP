/** 首页常用功能入口与关联方式 */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

async function openQuick(page: import('@playwright/test').Page, label: string) {
  await page.goto('/');
  await page.locator('.quick-action', { hasText: label }).click();
  await expect(page.locator('.quick-dialog')).toBeVisible();
}

test.describe('常用功能', () => {
  test('概览页展示五个入口', async ({ page }) => {
    await page.goto('/');
    const tiles = page.locator('.quick-action');
    await expect(tiles).toHaveCount(5);
    for (const label of ['法律检索', '案例检索', '文书起草', '文件修改', '法律咨询']) {
      await expect(page.locator('.quick-action', { hasText: label })).toHaveCount(1);
    }
  });

  test('不关联案件：检索类进入跨案知识库', async ({ page }) => {
    await openQuick(page, '法律检索');
    await expect(page.locator('.quick-mode')).toHaveCount(3);

    await page.locator('.quick-mode', { hasText: '不关联案件' }).click();
    await page.locator('.quick-dialog-actions button', { hasText: '进入功能' }).click();

    await expect(page.locator('.knowledge-main')).toBeVisible();
  });

  test('已有案件：进入对应功能并带案件上下文', async ({ page }) => {
    const { name } = await createCase(page, '快捷入口案件');
    await page.goto('/');

    await page.locator('.quick-action', { hasText: '文书起草' }).click();
    await page.locator('.quick-mode', { hasText: '已有案件' }).click();
    await page.locator('.quick-case-field select').selectOption({ label: name });
    await page.locator('.quick-dialog-actions button', { hasText: '进入功能' }).click();

    await expect(page.locator('.case-context-bar')).toContainText(name);
  });

  test('新建案件：先打开建案对话框', async ({ page }) => {
    await openQuick(page, '文件修改');
    await page.locator('.quick-mode', { hasText: '新建案件' }).click();
    await page.locator('.quick-dialog-actions button', { hasText: '去新建案件' }).click();

    await expect(page.locator('.quick-dialog')).toHaveCount(0);
    await expect(page.locator('.case-create')).toBeVisible();
    await page.locator('.case-create button', { hasText: '取消' }).click();
  });
});
