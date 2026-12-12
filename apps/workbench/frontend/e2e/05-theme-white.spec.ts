/** 主题：全白统一（侧栏、顶栏、内容区） */

import { test, expect } from '@playwright/test';

const WHITE = 'rgb(255, 255, 255)';

async function bg(locator: import('@playwright/test').Locator): Promise<string> {
  return locator.evaluate(el => getComputedStyle(el).backgroundColor);
}

test.describe('全白主题', () => {
  test('侧栏一级栏、二级栏背景为白色', async ({ page }) => {
    await page.goto('/');
    expect(await bg(page.locator('.sidebar-v2-primary'))).toBe(WHITE);
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    expect(await bg(page.locator('.sidebar-v2-secondary'))).toBe(WHITE);
  });

  test('顶栏白、画布中性底', async ({ page }) => {
    await page.goto('/');
    expect(await bg(page.locator('.topbar'))).toBe(WHITE);
    // 三区重构后画布为 #F8FAFC，纸面卡片才是纯白
    expect(await bg(page.locator('.app-shell-content'))).toBe('rgb(248, 250, 252)');
  });

  test('正文主色为深色（白底可读）', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    const color = await page
      .locator('.sidebar-v2-secondary-label')
      .first()
      .evaluate(el => getComputedStyle(el).color);
    // 不能是白色系，否则白底白字
    expect(color).not.toBe(WHITE);
    expect(color).not.toBe('rgb(255, 255, 255)');
  });
});
