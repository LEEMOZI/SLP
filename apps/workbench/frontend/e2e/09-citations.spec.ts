/** 右栏「引用来源」：真实数据接入后的渲染（用路由拦截构造确定性数据） */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

const SUMMARY_LIST = {
  items: [{ id: 's1', updated_at: '2026-12-10T00:00:00Z', title: '争议焦点摘要' }],
  total: 1,
};

const SUMMARY_DETAIL = {
  summary: { id: 's1', title: '争议焦点摘要' },
  sources: [
    {
      handle: 'S1',
      kind: 'evidence',
      source_id: 'ev-1',
      case_id: 'c1',
      title: '李某与公司劳动合同纠纷一审民事判决书',
      text: '……',
      locator: { article: '第三十八条' },
      source_label: '劳动合同法',
      origin_status: 'confirmed',
      attempt_id: null,
      task_id: null,
    },
    {
      handle: 'S2',
      kind: 'material_segment',
      source_id: 'seg-9',
      case_id: 'c1',
      title: '劳动合同（扫描件）',
      text: '……',
      locator: { paragraph: '12' },
      source_label: '材料：劳动合同.pdf',
      origin_status: 'confirmed',
      attempt_id: null,
      task_id: null,
    },
  ],
  current_version: null,
  versions: [],
  coverage: {},
  issues: [],
};

test.describe('引用来源', () => {
  test('聚合本案研究摘要的来源并渲染', async ({ page }) => {
    await page.route('**/api/cases/*/summaries', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SUMMARY_LIST) }),
    );
    await page.route('**/api/summaries/s1', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SUMMARY_DETAIL) }),
    );

    const { name } = await createCase(page, '引用来源验收');
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
    await page.locator('.case-list-item', { hasText: name }).first().click();

    await page.locator('.sidebar-v2-nav-item[data-label="案件工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '材料管理' }).click();

    const items = page.locator('.context-source-item');
    await expect(items).toHaveCount(2);

    await expect(items.nth(0)).toContainText('劳动合同纠纷一审民事判决书');
    await expect(items.nth(0)).toContainText('检索');
    await expect(items.nth(0)).toContainText('劳动合同法');
    await expect(items.nth(0)).toContainText('第三十八条');

    await expect(items.nth(1)).toContainText('劳动合同（扫描件）');
    await expect(items.nth(1)).toContainText('材料');
    await expect(items.nth(1)).toContainText('第 12 段');
  });

  test('无来源时给出可操作的空状态', async ({ page }) => {
    await page.route('**/api/cases/*/summaries', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [], total: 0 }) }),
    );

    const { name } = await createCase(page, '引用来源空态');
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
    await page.locator('.case-list-item', { hasText: name }).first().click();

    await page.locator('.sidebar-v2-nav-item[data-label="案件工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '材料管理' }).click();

    await expect(page.locator('.context-source-item')).toHaveCount(0);
    await expect(page.locator('.context-empty', { hasText: '暂无来源' })).toBeVisible();
  });
});

test('点击材料来源跳转到材料管理', async ({ page }) => {
  await page.route('**/api/cases/*/summaries', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SUMMARY_LIST) }),
  );
  await page.route('**/api/summaries/s1', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SUMMARY_DETAIL) }),
  );

  const { name } = await createCase(page, '引用跳转验收');
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
  await page.locator('.case-list-item', { hasText: name }).first().click();

  await page.locator('.sidebar-v2-nav-item[data-label="案件工具"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '合同审查' }).click();

  const materialSource = page.locator('.context-source-item', { hasText: '劳动合同（扫描件）' });
  await expect(materialSource).toBeVisible();
  await materialSource.click();

  // 跳到材料管理视图（有案件上下文条即说明已在该视图）
  await expect(page.locator('.case-context-bar')).toBeVisible();
  await expect(page.locator('.case-context-bar')).toContainText(name);
});
