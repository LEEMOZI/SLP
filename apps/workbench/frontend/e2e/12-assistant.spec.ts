/** 右栏案内问答面板 */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase, openCaseDetail } from './helpers';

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
  await openCaseDetail(page, caseName);
  await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '智能检索' }).click();
  await page.locator('.context-pane-tab', { hasText: '案内问答' }).click();
}

test.describe('案内问答', () => {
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

    // 点击引用应触发溯源跳转（回到案件详情内的材料管理）
    await cite.click();
    await expect(page.locator('.materials-panel')).toBeVisible();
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

  test('未选案件时不显示案内问答', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '智能检索' }).click();
    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.context-pane')).toHaveCount(0);
    await expect(page.locator('.context-pane-tab', { hasText: '案内问答' })).toHaveCount(0);
  });
});
