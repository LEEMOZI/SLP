import { expect, test } from '@playwright/test';

test.describe('Agent 运行与设置', () => {
  test('助手二级菜单可进入 Agent 运行中心', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: 'Agent 运行' }).click();

    await expect(
      page.getByRole('heading', { name: 'Agent 运行中心' }),
    ).toBeVisible();
    await expect(page.locator('.agent-runs-stats')).toBeVisible();
    await expect(page.locator('.agent-runs-toolbar')).toBeVisible();
  });

  test('模型设置页展示 Agent 运行框架参数', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '模型' }).click();

    await expect(
      page.getByRole('heading', { name: 'Agent 运行框架' }),
    ).toBeVisible();
    await expect(page.locator('.agent-runtime-settings select')).toBeVisible();
    await expect(page.locator('.agent-runtime-settings input[type="checkbox"]')).toBeVisible();
    await expect(page.locator('.agent-runtime-settings .agent-runtime-meta')).toBeVisible();
  });
});
