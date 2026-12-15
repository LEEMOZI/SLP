/** 自适应布局：不同窗口宽度下不出现横向溢出，卡片自动换行 */

import { test, expect } from '@playwright/test';

async function assertNoOverflow(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(() => {
    const el = document.documentElement;
    return el.scrollWidth - el.clientWidth;
  });
  expect(overflow).toBeLessThanOrEqual(2);
}

test.describe('自适应布局', () => {
  test('1024 宽：概览与设置无横向溢出，功能文件夹纵向排列', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 720 });
    await page.goto('/');
    await assertNoOverflow(page);

    const tabs = page.locator('.quick-folder-tab');
    await expect(tabs).toHaveCount(6);
    const tops = await tabs.evaluateAll(nodes =>
      nodes.map(node => Math.round(node.getBoundingClientRect().top)),
    );
    expect(new Set(tops).size).toBe(6);
    await expect(page.locator('.quick-folder-body')).toBeVisible();

    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="设置"]').click();
    await assertNoOverflow(page);
    await expect(page.locator('.settings-card').first()).toBeVisible();
  });

  test('1440 宽：六个常用功能文件夹纵向堆叠、无横向溢出', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await assertNoOverflow(page);
    const tabs = page.locator('.quick-folder-tab');
    await expect(tabs).toHaveCount(6);
    const tops = await tabs.evaluateAll(nodes =>
      nodes.map(node => Math.round(node.getBoundingClientRect().top)),
    );
    expect(new Set(tops).size).toBe(6);
    await expect(page.locator('.quick-folder-body')).toBeVisible();
  });

  test('1280 宽：通知与帮助无横向溢出', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/');
    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="通知"]').click();
    await assertNoOverflow(page);

    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="帮助"]').click();
    await assertNoOverflow(page);
  });
});
