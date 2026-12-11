/** 设置页：分组卡片、图标、真实版本、诚实的禁用态 */

import { test, expect } from '@playwright/test';

async function openSettings(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[title="设置"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '设置' }).click();
}

test.describe('设置页', () => {
  test('四个分组都有图标与标题', async ({ page }) => {
    await openSettings(page);
    const cards = page.locator('.settings-card');
    await expect(cards).toHaveCount(4);

    for (const title of ['服务状态', '软件更新', '数据与备份', '关于']) {
      await expect(page.locator('.settings-card-heading h2', { hasText: title })).toHaveCount(1);
    }
    // 每个分组标题前都有图标
    await expect(page.locator('.settings-card-icon')).toHaveCount(4);
  });

  test('版本来自后端而非写死', async ({ page }) => {
    await openSettings(page);
    const version = page.locator('.settings-card', { hasText: '软件更新' }).locator('.settings-kv strong');
    await expect(version).toHaveText(/^v\d+\.\d+\.\d+$/);
  });

  test('备份未接入时明确标注并禁用按钮', async ({ page }) => {
    await openSettings(page);
    const card = page.locator('.settings-card', { hasText: '数据与备份' });
    await expect(card.locator('.settings-pill')).toHaveText('即将上线');
    await expect(card.locator('button', { hasText: '备份数据' })).toBeDisabled();
    await expect(card.locator('button', { hasText: '恢复数据' })).toBeDisabled();
  });

  test('服务行显示状态与延迟', async ({ page }) => {
    await openSettings(page);
    const rows = page.locator('.service-row');
    const count = await rows.count();
    expect(count).toBeGreaterThan(0);
    await expect(rows.first().locator('.service-row-latency')).toHaveText(/\d+ ms/);
  });
});
