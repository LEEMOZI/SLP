import { expect, test } from '@playwright/test';

test.describe('Agent 运行与设置', () => {
  test('助手二级菜单可进入运行中心', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '运行中心' }).click();

    await expect(page.getByRole('heading', { name: '运行中心' })).toBeVisible();
    await expect(page.locator('.agent-runs-stats')).toBeVisible();
    await expect(page.locator('.agent-runs-toolbar')).toBeVisible();
  });

  test('运行中心页展示 Agent 运行框架参数', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '运行中心' }).click();

    await expect(
      page.getByRole('heading', { name: 'Agent 运行框架' }),
    ).toBeVisible();
    await expect(page.locator('.agent-runtime-settings select')).toBeVisible();
    await expect(page.locator('.agent-runtime-settings input[type="checkbox"]')).toBeVisible();
    await expect(page.locator('.agent-runtime-settings .agent-runtime-meta')).toBeVisible();
  });

  test('模型设置页不再展示 Agent 运行框架参数', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '模型' }).click();

    await expect(page.getByRole('heading', { name: '模型', exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Agent 运行框架' }),
    ).toHaveCount(0);
    await expect(page.locator('.agent-runtime-settings')).toHaveCount(0);
  });
});
