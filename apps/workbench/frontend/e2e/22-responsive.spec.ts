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
  test('1024 宽：概览与设置无横向溢出，快捷卡片换行', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 720 });
    await page.goto('/');
    await assertNoOverflow(page);

    const tiles = page.locator('.quick-action');
    await expect(tiles).toHaveCount(5);
    const tops = await tiles.evaluateAll(nodes =>
      nodes.map(node => Math.round(node.getBoundingClientRect().top)),
    );
    // 窄窗口下必然换成多行
    expect(new Set(tops).size).toBeGreaterThan(1);

    await page.locator('.sidebar-v2-nav-item[data-label="设置"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '设置' }).click();
    await assertNoOverflow(page);
    await expect(page.locator('.settings-card').first()).toBeVisible();
  });

  test('1440 宽：快捷卡片 2 大 + 3 小分两行，无横向溢出', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await assertNoOverflow(page);
    const tiles = page.locator('.quick-action');
    const tops = await tiles.evaluateAll(nodes =>
      nodes.map(node => Math.round(node.getBoundingClientRect().top)),
    );
    expect(new Set(tops).size).toBe(2);

    const widths = await tiles.evaluateAll(nodes =>
      nodes.map(node => Math.round(node.getBoundingClientRect().width)),
    );
    // 第一行两张检索卡明显宽于第二行三张
    expect(widths[0]).toBeGreaterThan(widths[2]);
  });

  test('1280 宽：消息中心与帮助无横向溢出', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="消息中心"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '消息中心' }).click();
    await assertNoOverflow(page);

    await page.locator('.sidebar-v2-nav-item[data-label="帮助"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '帮助' }).click();
    await assertNoOverflow(page);
  });
});
