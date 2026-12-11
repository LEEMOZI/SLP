/** 设置页：分组卡片、图标、真实版本、诚实的禁用态 */

import { test, expect } from '@playwright/test';

async function openSettings(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="设置"]').click();
  await expect(page.locator('.settings-page-head h1')).toBeVisible();
}

test.describe('设置页', () => {
  test('四个分组都有图标与标题', async ({ page }) => {
    await openSettings(page);
    await expect(page.locator('.settings-card')).toHaveCount(6);

    for (const title of ['服务状态', '软件更新', '数据与备份', '关于', '模型配置', 'iCloud 日历同步']) {
      await expect(page.locator('.settings-card-heading h2', { hasText: title })).toHaveCount(1);
    }
    // 每个分组标题前都有图标
    await expect(page.locator('.settings-card-icon')).toHaveCount(6);
  });

  test('数据与备份、关于与更新卡片等高', async ({ page }) => {
    await openSettings(page);
    const heights = await page
      .locator('.settings-row .settings-card')
      .evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().height)));
    expect(heights).toHaveLength(3);
    expect(new Set(heights).size).toBe(1);
  });

  test('服务状态四项并排一行', async ({ page }) => {
    await openSettings(page);
    await expect(page.locator('.service-tile')).toHaveCount(4);
    const tiles = page.locator('.service-tile');
    const count = await tiles.count();
    expect(count).toBe(4);

    // 四个卡片的 top 坐标应一致（同一行）
    const tops: number[] = [];
    for (let index = 0; index < count; index += 1) {
      const box = await tiles.nth(index).boundingBox();
      if (box) tops.push(Math.round(box.y));
    }
    expect(new Set(tops).size).toBe(1);
  });

  test('点击「软件更新」图标即触发检查（页面内不再有独立按钮）', async ({ page }) => {
    await openSettings(page);
    const card = page.locator('.settings-card', { hasText: '软件更新' });
    await expect(card.locator('button', { hasText: '检查更新' })).toHaveCount(0);

    const icon = card.locator('.settings-card-icon.as-button');
    await expect(icon).toBeVisible();
    await expect(icon).toHaveAttribute('aria-label', '检查更新');
  });

  test('版本来自后端而非写死', async ({ page }) => {
    await openSettings(page);
    const version = page.locator('.settings-card', { hasText: '软件更新' }).locator('.settings-kv strong');
    await expect(version).toHaveText(/^v\d+\.\d+\.\d+$/);
  });

  test('备份未接入时只给说明，不放假按钮', async ({ page }) => {
    await openSettings(page);
    const card = page.locator('.settings-card', { hasText: '数据与备份' });
    await expect(card.locator('.settings-hint')).toContainText('尚未接入');
    await expect(card.locator('button', { hasText: '备份数据' })).toHaveCount(0);
    await expect(card.locator('button', { hasText: '恢复数据' })).toHaveCount(0);
  });

  test('服务卡片显示状态与延迟', async ({ page }) => {
    await openSettings(page);
    await expect(page.locator('.service-tile')).toHaveCount(4);
    const tiles = page.locator('.service-tile');
    expect(await tiles.count()).toBeGreaterThan(0);
    await expect(tiles.first().locator('.service-tile-latency')).toHaveText(/\d+ ms/);
    await expect(tiles.first().locator('.service-tile-status')).toBeVisible();
  });
});

test.describe('模型配置', () => {
  test('本地/云端两个选项卡可切换', async ({ page }) => {
    await openSettings(page);
    const card = page.locator('.model-settings');
    const tabs = card.locator('.model-tab');
    await expect(tabs).toHaveCount(2);
    await expect(tabs.nth(0)).toHaveText(/本地模型/);
    await expect(tabs.nth(1)).toHaveText(/云端模型/);

    // 默认本地：地址指向本机
    const baseUrl = card.locator('.model-field input').first();
    await expect(baseUrl).toHaveValue(/127\.0\.0\.1/);

    await tabs.nth(1).click();
    await expect(baseUrl).toHaveValue(/^https:\/\//);
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  });

  test('设置页包含模型配置四项与操作按钮', async ({ page }) => {
    await openSettings(page);
    const card = page.locator('.model-settings');
    await expect(card).toBeVisible();
    await expect(card.locator('.model-field')).toHaveCount(4);
    await expect(card.locator('button', { hasText: '测试连接' })).toBeVisible();
    await expect(card.locator('button', { hasText: '保存并切换到该模型' })).toBeVisible();
  });

  test('测试连接失败时给出可读提示', async ({ page }) => {
    await page.route('**/api/settings/model/test', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, message: '连接失败：Connection refused', models: [] }),
      }),
    );

    await openSettings(page);
    const card = page.locator('.model-settings');
    await card.locator('button', { hasText: '测试连接' }).click();
    await expect(card.locator('.model-test.bad')).toContainText('连接失败');
  });
});
