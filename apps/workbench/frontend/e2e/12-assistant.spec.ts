/** B2：右栏助手面板 */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

const ANSWER = {
  answer: '付款节点明确：验收后 30 日内付款。',
  citations: [
    {
      source_id: 'seg-9',
      title: '劳动合同（扫描件）',
      locator: { paragraph: '5' },
      source_label: '材料：劳动合同.pdf',
    },
  ],
  source_count: 1,
  warning: '',
};

async function openAssistantTab(page: import('@playwright/test').Page, caseName: string) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
  await page.locator('.case-list-item', { hasText: caseName }).first().click();
  await page.locator('.sidebar-v2-nav-item[data-label="案件工具"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '材料管理' }).click();
  await page.locator('.context-pane-tab', { hasText: '助手' }).click();
}

test.describe('案内助手', () => {
  test('提问后显示回答与可点击引用', async ({ page }) => {
    await page.route('**/api/cases/*/assistant', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ANSWER) }),
    );

    const { name } = await createCase(page, '助手面板验收');
    await openAssistantTab(page, name);

    await page.locator('.context-assistant-input').fill('付款节点是否明确？');
    await page.locator('.context-assistant-send').click();

    await expect(page.locator('.context-assistant-answer')).toContainText('30 日内付款');
    const cite = page.locator('.context-assistant-cite');
    await expect(cite).toHaveCount(1);
    await expect(cite).toContainText('劳动合同.pdf');

    // 点击引用应触发溯源跳转（回到材料管理）
    await cite.click();
    await expect(page.locator('.case-context-bar')).toBeVisible();
  });

  test('无引用时展示警示', async ({ page }) => {
    await page.route('**/api/cases/*/assistant', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          answer: '现有来源不足以回答。',
          citations: [],
          source_count: 0,
          warning: '本案暂无可引用的来源。',
        }),
      }),
    );

    const { name } = await createCase(page, '助手空引用');
    await openAssistantTab(page, name);
    await page.locator('.context-assistant-input').fill('有依据吗？');
    await page.locator('.context-assistant-send').click();

    await expect(page.locator('.context-assistant-warning')).toContainText('无可引用的来源');
    await expect(page.locator('.context-assistant-cite')).toHaveCount(0);
  });

  test('后端错误时给出可读提示', async ({ page }) => {
    await page.route('**/api/cases/*/assistant', route =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ detail: '助手服务暂不可用' }),
      }),
    );

    const { name } = await createCase(page, '助手错误');
    await openAssistantTab(page, name);
    await page.locator('.context-assistant-input').fill('测试');
    await page.locator('.context-assistant-send').click();

    await expect(page.locator('.context-assistant-error')).toBeVisible();
  });

  test('未选案件时提示先选案件', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="管理"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '期限中心' }).click();
    await page.locator('.context-pane-tab', { hasText: '助手' }).click();
    await expect(page.locator('.context-empty', { hasText: '请先选择案件' })).toBeVisible();
  });
});
