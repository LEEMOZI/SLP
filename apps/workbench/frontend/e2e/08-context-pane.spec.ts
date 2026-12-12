/** 三区工作区：右栏存在性、折叠、Tab、不重叠 */

import { test, expect, type Page } from '@playwright/test';
import { archiveCreatedCases, createCase, openCaseDetail } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

async function gotoManage(page: Page, entry: string) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click(); // 工具域
  await page.locator('.sidebar-v2-secondary-item', { hasText: entry }).first().click();
}

async function openCaseTool(page: Page, name: string, entry = '智能检索') {
  await openCaseDetail(page, name);
  await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: entry }).click();
  await expect(page.locator('.context-pane')).toHaveCount(1);
}

test.describe('右栏', () => {
  test('概览页与我的案件列表不显示右栏', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.context-pane')).toHaveCount(0);

    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await expect(page.locator('.context-pane')).toHaveCount(0);
    await expect(page.locator('.app-shell-content')).toBeVisible();
  });

  test('管理类页面不显示右栏，内容占满', async ({ page }) => {
    await gotoManage(page, '期限中心');
    await expect(page.locator('.context-pane')).toHaveCount(0);
    await expect(page.locator('.topbar-action[aria-label="展开上下文栏"]')).toHaveCount(0);

    await gotoManage(page, '任务中心');
    await expect(page.locator('.context-pane')).toHaveCount(0);
  });

  test('收起后可通过案件上下文栏按钮恢复，Ctrl+. 可切换', async ({ page }) => {
    const { name } = await createCase(page, '右栏收起');
    await openCaseTool(page, name);

    // 收起
    await page.locator('.context-pane-collapse').click();
    await expect(page.locator('.context-pane')).toHaveCount(0);

    // Agent 工作区恢复右栏
    await page
      .locator('.agent-workspace button[aria-label="展开上下文栏"]')
      .click();
    await expect(page.locator('.context-pane')).toHaveCount(1);

    // Ctrl+. 收起
    await page.keyboard.press('Control+.');
    await expect(page.locator('.context-pane')).toHaveCount(0);
  });

  test('Tab 可切换到案内问答面板', async ({ page }) => {
    const { name } = await createCase(page, '案内问答');
    await openCaseTool(page, name);

    await page.locator('.context-pane-tab', { hasText: '案内问答' }).click();
    await expect(page.locator('.context-assistant-input')).toBeVisible();
    await expect(page.locator('.context-pane-tab', { hasText: '助手' })).toHaveCount(0);

    await page.locator('.context-pane-tab', { hasText: '上下文' }).click();
    await expect(page.locator('.context-section-title').first()).toBeVisible();
  });

  test('未选案件时 Agent 页面不显示右栏', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '智能检索' }).click();
    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.context-pane')).toHaveCount(0);
  });

  test('材料管理位于案件详情的时间线下方', async ({ page }) => {
    const { name } = await createCase(page, '材料位置');
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await page.locator('.case-list-item', { hasText: name }).first().click();
    await expect(page.locator('.case-workspace h2')).toContainText(name);

    const timeline = await page.locator('.timeline-panel').boundingBox();
    const materials = await page.locator('.materials-panel').boundingBox();
    expect(timeline).not.toBeNull();
    expect(materials).not.toBeNull();
    expect(materials!.y).toBeGreaterThan(timeline!.y + timeline!.height - 1);
  });

  test('有案件时右栏显示案件摘要与期限统计', async ({ page }) => {
    const { name } = await createCase(page, '右栏验收');

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await page.locator('.case-list-item', { hasText: name }).first().click();
    await expect(page.locator('.case-workspace')).toBeVisible();

    // 右栏在案件工具页出现
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '智能检索' }).click();
    await expect(page.locator('.context-matter-name')).toHaveText(name);
    await expect(page.locator('.context-stat').first()).toBeVisible();
  });
});
