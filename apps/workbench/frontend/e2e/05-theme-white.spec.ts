/** 主题：中性浅灰 + 钢蓝 */

import { test, expect } from '@playwright/test';

const CHROME = 'rgb(247, 248, 250)';
const TABS = 'rgb(246, 247, 249)';

async function bg(locator: import('@playwright/test').Locator): Promise<string> {
  return locator.evaluate(el => getComputedStyle(el).backgroundColor);
}

test.describe('中性浅灰主题', () => {
  test('侧栏一级栏、二级栏背景为中性浅灰', async ({ page }) => {
    await page.goto('/');
    expect(await bg(page.locator('.sidebar-v2-primary'))).toBe(CHROME);
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    expect(await bg(page.locator('.sidebar-v2-secondary'))).toBe(CHROME);
  });

  test('窗口标签栏与画布背景', async ({ page }) => {
    await page.goto('/');
    expect(await bg(page.locator('.window-tabs'))).toBe(TABS);
    expect(await bg(page.locator('.app-shell-content'))).toBe(CHROME);
  });

  test('正文主色为深色（浅底可读）', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    const color = await page
      .locator('.sidebar-v2-secondary-label')
      .first()
      .evaluate(el => getComputedStyle(el).color);
    expect(color).not.toBe('rgb(255, 255, 255)');
  });
});
