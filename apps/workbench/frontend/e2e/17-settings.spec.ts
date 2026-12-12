/** 设置页：分组卡片、图标、真实版本、诚实的禁用态 */

import fs from 'node:fs';
import { test, expect } from '@playwright/test';

async function openSettings(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="设置"]').click();
  await expect(page.locator('.settings-page-head h1')).toBeVisible();
}

test.describe('设置页', () => {
  test('四个分组都有图标与标题，模型和 iCloud 已移出设置', async ({ page }) => {
    await openSettings(page);
    await expect(page.locator('.settings-card')).toHaveCount(4);

    for (const title of ['服务状态', '服务连接', '数据与备份', '关于']) {
      const card = page.locator('.settings-card', { hasText: title });
      await expect(card.locator('h2', { hasText: title })).toHaveCount(1);
    }
    // 每个分组标题前都有图标
    await expect(page.locator('.settings-card-icon')).toHaveCount(4);
    await expect(page.locator('.model-settings')).toHaveCount(0);
    await expect(page.locator('.icloud-card')).toHaveCount(0);
  });

  test('设置页内容随窗口铺满', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openSettings(page);
    const pageBox = await page.locator('.settings-page').boundingBox();
    const contentBox = await page.locator('.app-shell-content').boundingBox();
    expect(pageBox).not.toBeNull();
    expect(contentBox).not.toBeNull();
    expect(pageBox!.width).toBeGreaterThan(1180);
    expect(pageBox!.width).toBeGreaterThanOrEqual(contentBox!.width - 60);

    const serviceCard = await page.locator('.settings-card-services').boundingBox();
    expect(serviceCard).not.toBeNull();
    expect(serviceCard!.width).toBeGreaterThanOrEqual(pageBox!.width - 2);
  });

  test('服务连接：选项卡与标题上端对齐，参数单行紧凑展示', async ({ page }) => {
    await openSettings(page);
    const card = page.locator('.settings-card', { hasText: '服务连接' });
    const tabs = card.locator('.connection-folder-tab');
    await expect(tabs).toHaveCount(2);
    await expect(tabs.nth(0)).toHaveText('本地连接');
    await expect(tabs.nth(1)).toHaveText('远程连接');

    const titleBox = await card.locator('.connection-head h2').boundingBox();
    const tabBox = await tabs.nth(0).boundingBox();
    expect(titleBox).not.toBeNull();
    expect(tabBox).not.toBeNull();
    expect(Math.abs(tabBox!.y - titleBox!.y)).toBeLessThanOrEqual(2);

    const bodyBox = await card.locator('.connection-folder-body').boundingBox();
    const tabsBox = await card.locator('.connection-folder-tabs').boundingBox();
    expect(bodyBox).not.toBeNull();
    expect(tabsBox).not.toBeNull();
    expect(Math.abs(tabsBox!.x + tabsBox!.width - (bodyBox!.x + bodyBox!.width))).toBeLessThanOrEqual(2);

    const row = card.locator('.connection-param-row');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('服务器');
    await expect(row).toContainText('IP:端口');
    await expect(row).toContainText('127.0.0.1:8780');
    await expect(row).toContainText('状态');
    await expect(row).toContainText('延迟');
    const testButton = row.getByRole('button', { name: '测试' });
    const applyButton = row.getByRole('button', { name: '应用' });
    await expect(testButton).toBeVisible();
    await expect(applyButton).toBeVisible();

    const params = row.locator('.connection-param-main > .connection-param');
    await expect(params).toHaveCount(4);
    const divider = await params.nth(1).evaluate(el => getComputedStyle(el).borderLeftWidth);
    expect(divider).toBe('1px');

    const serverTitle = params.nth(0).locator('em');
    await expect(serverTitle).toHaveCSS('font-weight', '600');
    await expect(serverTitle).toHaveCSS('font-size', '11px');
    await expect(params.nth(0)).toHaveCSS('font-size', '11px');
    await expect(row).not.toContainText(/v\d+\.\d+\.\d+/);
    await expect(row.locator('.connection-latency')).toHaveClass(/ok/);

    const rowBox = await row.boundingBox();
    const testBox = await testButton.boundingBox();
    const applyBox = await applyButton.boundingBox();
    expect(rowBox).not.toBeNull();
    expect(testBox).not.toBeNull();
    expect(applyBox).not.toBeNull();
    const rowCenter = rowBox!.y + rowBox!.height / 2;
    expect(Math.abs(testBox!.y + testBox!.height / 2 - rowCenter)).toBeLessThanOrEqual(5);
    expect(Math.abs(applyBox!.y + applyBox!.height / 2 - rowCenter)).toBeLessThanOrEqual(5);
  });

  test('服务连接：测试通过后才可应用', async ({ page }) => {
    await openSettings(page);
    const card = page.locator('.settings-card', { hasText: '服务连接' });
    const testButton = card.getByRole('button', { name: '测试' });
    const applyButton = card.getByRole('button', { name: '应用' });
    await expect(testButton).toBeEnabled();
    await expect(applyButton).toBeDisabled();

    await testButton.click();
    await expect(card.locator('.connection-result.ok')).toContainText('连接测试成功');
    await expect(applyButton).toBeEnabled();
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

  test('关于卡片内含更新按钮，页面内不再有独立更新卡片', async ({ page }) => {
    await openSettings(page);
    await expect(page.locator('.settings-card-heading h2', { hasText: '软件更新' })).toHaveCount(0);

    const card = page.locator('.settings-card', { hasText: '关于' });
    await expect(card.locator('button', { hasText: '检查更新' })).toHaveCount(0);
    await expect(card.locator('.settings-kv', { hasText: '构建类型' })).toHaveCount(0);
    const versionRow = card.locator('.settings-kv', { hasText: '应用版本' });
    const icon = versionRow.locator('.settings-update-btn');
    await expect(icon).toBeVisible();
    await expect(icon).toHaveAttribute('aria-label', '检查软件更新');
    await expect(icon).not.toHaveClass(/has-update/);

    const versionBox = await versionRow.locator('strong').boundingBox();
    const iconBox = await icon.boundingBox();
    expect(versionBox).not.toBeNull();
    expect(iconBox).not.toBeNull();
    expect(iconBox!.x).toBeGreaterThan(versionBox!.x + versionBox!.width - 1);
  });

  test('版本来自后端而非写死', async ({ page }) => {
    await openSettings(page);
    const card = page.locator('.settings-card', { hasText: '关于' });
    const version = card
      .locator('.settings-kv', { hasText: '应用版本' })
      .locator('strong');
    await expect(version).toHaveText(/^v\d+\.\d+\.\d+$/);

    const release = card
      .locator('.settings-kv', { hasText: '发布日期' })
      .locator('strong');
    await expect(release).toHaveText(/^\d{4}\/\d{1,2}\/\d{1,2}$/);
  });

  test('点击更新按钮后显示状态反馈（浏览器预览为错误提示）', async ({ page }) => {
    await openSettings(page);
    const card = page.locator('.settings-card', { hasText: '关于' });
    await expect(card.locator('.settings-update-box')).toHaveCount(0);
    await card.locator('.settings-update-btn').click();
    const box = card.locator('.settings-update-box');
    await expect(box).toHaveClass(/error/);
    await expect(box).toContainText(/浏览器预览不支持|检查更新失败|当前已是最新版本|正在下载/);
  });

  test('数据与备份：数据目录、备份操作与备份位置卡片', async ({ page }) => {
    await openSettings(page);
    const card = page.locator('.settings-card', { hasText: '数据与备份' });
    await expect(card.locator('.settings-kv', { hasText: '数据目录' }).locator('code')).toHaveText(/\/.+/);
    await expect(card.getByRole('button', { name: '选择数据目录' })).toBeVisible();

    const actions = card.locator('.settings-backup-actions');
    await expect(actions.getByRole('button', { name: '自动备份' })).toBeVisible();
    await expect(actions.getByRole('button', { name: '手动备份' })).toBeVisible();
    await expect(actions.getByRole('button', { name: '备份位置' })).toBeVisible();
    // 数据备份行不再显示路径或文件夹按钮
    await expect(card.locator('.settings-kv', { hasText: '数据备份' })).toHaveCount(0);

    await actions.getByRole('button', { name: '备份位置' }).click();
    const dialog = page.getByRole('dialog', { name: '备份位置' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.settings-kv', { hasText: '本地备份目录' }).locator('code')).toHaveText(/\/.+/);
    await expect(dialog.locator('.settings-remote-toggle')).toBeVisible();
    await expect(dialog.getByRole('button', { name: '配置远程凭据（即将支持）' })).toHaveCount(0);

    // 浏览器预览无法唤起系统目录选择器
    await dialog.getByRole('button', { name: '选择本地备份目录' }).click();
    await expect(dialog.locator('.settings-storage-status.bad')).toContainText('桌面应用');

    await dialog.getByRole('button', { name: '完成' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('自动备份可切换，手动备份生成快照', async ({ page }) => {
    await openSettings(page);
    const local = `/tmp/slp-e2e-backup-${Date.now()}`;
    const response = await page.request.put('/api/settings/storage/backup', {
      data: {
        local_dir: local,
        auto_enabled: false,
        remote_enabled: false,
        remote_kind: 'nas',
        remote_dir: '',
      },
    });
    expect(response.ok()).toBeTruthy();

    await page.reload();
    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="设置"]').click();
    const card = page.locator('.settings-card', { hasText: '数据与备份' });
    const autoButton = card.getByRole('button', { name: '自动备份' });
    await expect(autoButton).toHaveAttribute('aria-pressed', 'false');
    await autoButton.click();
    await expect(autoButton).toHaveAttribute('aria-pressed', 'true');
    await autoButton.click();
    await expect(autoButton).toHaveAttribute('aria-pressed', 'false');

    await card.getByRole('button', { name: '手动备份' }).click();
    await expect(card.locator('.settings-storage-status.ok')).toContainText('备份完成');
    const files = fs.readdirSync(local).filter(name => name.startsWith('workbench-') && name.endsWith('.db'));
    expect(files.length).toBeGreaterThan(0);
  });

  test('远程备份配置可保存并在备份位置卡片展开', async ({ page }) => {
    await openSettings(page);
    const local = `/tmp/slp-e2e-backup-${Date.now()}`;
    const remote = `${local}-nas`;
    const response = await page.request.put('/api/settings/storage/backup', {
      data: {
        local_dir: local,
        auto_enabled: false,
        remote_enabled: true,
        remote_kind: 'nas',
        remote_dir: remote,
      },
    });
    expect(response.ok()).toBeTruthy();

    await page.reload();
    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="设置"]').click();
    const card = page.locator('.settings-card', { hasText: '数据与备份' });
    await card.getByRole('button', { name: '备份位置' }).click();
    const dialog = page.getByRole('dialog', { name: '备份位置' });
    await expect(dialog.locator('.settings-remote-config')).toBeVisible();
    await expect(dialog.locator('.settings-remote-select')).toHaveValue('nas');
    await expect(dialog.locator('.settings-remote-config code')).toContainText(remote);
    await expect(dialog.getByRole('button', { name: '配置远程凭据（即将支持）' })).toBeDisabled();
  });

  test('数据与备份、关于标题下无说明文字，卡片保持等高', async ({ page }) => {
    await openSettings(page);
    for (const title of ['数据与备份', '关于']) {
      const heading = page.locator('.settings-card-heading', { hasText: title });
      await expect(heading.locator('p')).toHaveCount(0);
    }
    await expect(page.locator('.settings-card-storage > .settings-hint')).toHaveCount(0);
    await expect(page.locator('.settings-card-about .settings-update-box')).toHaveCount(0);
    const heights = await page
      .locator('.settings-row .settings-card')
      .evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().height)));
    expect(heights).toHaveLength(2);
    expect(new Set(heights).size).toBe(1);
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
