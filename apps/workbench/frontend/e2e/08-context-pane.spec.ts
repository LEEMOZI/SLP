/** 三区工作区：右栏存在性、折叠、Tab、不重叠 */

import { test, expect, type Page } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

async function gotoManage(page: Page, entry: string) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item').nth(3).click(); // 管理域
  await page.locator('.sidebar-v2-secondary-item', { hasText: entry }).first().click();
}

test.describe('右栏', () => {
  test('概览页与我的案件列表不显示右栏', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.context-pane')).toHaveCount(0);

    await page.locator('.sidebar-v2-nav-item').nth(1).click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
    await expect(page.locator('.context-pane')).toHaveCount(0);
    await expect(page.locator('.app-shell-content')).toBeVisible();
  });

  test('管理类页面显示右栏，且与中间区不重叠', async ({ page }) => {
    await gotoManage(page, '期限中心');
    await expect(page.locator('.context-pane')).toHaveCount(1);

    const main = await page.locator('.app-shell-content').boundingBox();
    const pane = await page.locator('.context-pane').boundingBox();
    expect(main).not.toBeNull();
    expect(pane).not.toBeNull();
    expect(main!.x + main!.width).toBeLessThanOrEqual(pane!.x + 1);
  });

  test('收起后可通过顶栏按钮恢复，Ctrl+. 可切换', async ({ page }) => {
    await gotoManage(page, '期限中心');
    await expect(page.locator('.context-pane')).toHaveCount(1);

    // 收起
    await page.locator('.context-pane-collapse').click();
    await expect(page.locator('.context-pane')).toHaveCount(0);

    // 顶栏恢复
    await page.locator('.topbar-action[aria-label="展开上下文栏"]').click();
    await expect(page.locator('.context-pane')).toHaveCount(1);

    // Ctrl+. 收起
    await page.keyboard.press('Control+.');
    await expect(page.locator('.context-pane')).toHaveCount(0);
  });

  test('Tab 可切换到助手占位', async ({ page }) => {
    await gotoManage(page, 'Playbook 管理');
    await page.locator('.context-pane-tab', { hasText: '助手' }).click();
    await expect(page.locator('.context-assistant-placeholder')).toBeVisible();
    await expect(page.locator('.context-assistant-input')).toBeDisabled();

    await page.locator('.context-pane-tab', { hasText: '上下文' }).click();
    await expect(page.locator('.context-section-title').first()).toBeVisible();
  });

  test('有案件时右栏显示案件摘要与期限统计', async ({ page }) => {
    const { name } = await createCase(page, '右栏验收');

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item').nth(1).click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
    await page.locator('.case-list-item', { hasText: name }).first().click();
    await expect(page.locator('.case-workspace')).toBeVisible();

    // 右栏在案件工具页出现
    await page.locator('.sidebar-v2-nav-item').nth(2).click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '材料管理' }).click();
    await expect(page.locator('.context-matter-name')).toHaveText(name);
    await expect(page.locator('.context-stat').first()).toBeVisible();
  });
});
