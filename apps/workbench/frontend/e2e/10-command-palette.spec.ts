/** 命令面板：Cmd/Ctrl+K 打开、搜索、执行、关闭 */

import { test, expect } from '@playwright/test';

test.describe('命令面板', () => {
  test('Ctrl+K 打开，可搜索并跳转到目标视图', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sidebar-v2-nav-item')).toHaveCount(10);
    await expect(page.locator('.legal-command-palette')).toHaveCount(0);

    await page.keyboard.press('Control+k');
    await expect(page.locator('.legal-command-palette')).toBeVisible();

    const input = page.locator('.legal-command-palette input[placeholder="输入命令或搜索..."]');
    await input.fill('期限中心');
    await page.locator('.legal-command-palette li', { hasText: '期限中心' }).first().click();

    await expect(page.locator('.deadlines-main')).toBeVisible();
    await expect(page.locator('.legal-command-palette')).toHaveCount(0);
  });

  test('Esc 关闭，再次 Ctrl+K 可切换', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sidebar-v2-nav-item')).toHaveCount(10);
    await page.keyboard.press('Control+k');
    await expect(page.locator('.legal-command-palette')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('.legal-command-palette')).toHaveCount(0);

    await page.keyboard.press('Control+k');
    await expect(page.locator('.legal-command-palette')).toBeVisible();
  });

  test('包含全部导航入口与常用动作', async ({ page }) => {
    await page.goto('/');
    // 等外层挂载完成，避免 Ctrl+K 早于快捷键监听注册
    await expect(page.locator('.sidebar-v2-nav-item')).toHaveCount(10);
    await page.keyboard.press('Control+k');
    await expect(page.locator('.legal-command-palette')).toBeVisible();
    const items = page.locator('.legal-command-palette li');
    // 24 个导航入口 + 新建案件 + 切换右栏
    await expect(items).toHaveCount(26);
    await expect(page.locator('.legal-command-palette li', { hasText: '新建案件' })).toHaveCount(1);
  });
});
