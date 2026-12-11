/** D2 跨案知识库：检索与结果渲染 */

import { test, expect } from '@playwright/test';

const HITS = [
  {
    kind: 'material_segment',
    source_id: 'seg-1',
    case_id: 'c1',
    case_name: '甲劳动争议案',
    title: '劳动合同.pdf',
    source_label: '案件材料',
    locator: { paragraph: '3' },
    snippet: '…试用期不得超过六个月…',
  },
  {
    kind: 'evidence',
    source_id: 'ev-1',
    case_id: 'c2',
    case_name: '乙劳动争议案',
    title: '劳动合同法第十九条',
    source_label: '劳动合同法',
    locator: { article: '第十九条' },
    snippet: '…试用期最长不得超过六个月…',
  },
];

test.describe('跨案知识库', () => {
  test('检索后按案件与类型展示结果', async ({ page }) => {
    await page.route('**/api/knowledge/search**', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(HITS) }),
    );

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="高级工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '跨案知识库' }).click();

    await page.locator('.knowledge-search input').fill('试用期');
    await page.locator('.knowledge-search button').click();

    const items = page.locator('.knowledge-item');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText('甲劳动争议案');
    await expect(items.nth(0)).toContainText('材料段落');
    await expect(items.nth(1)).toContainText('检索证据');
  });

  test('关键词过短时提示且不发请求', async ({ page }) => {
    let requested = false;
    await page.route('**/api/knowledge/search**', route => {
      requested = true;
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    });

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="高级工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '跨案知识库' }).click();

    await page.locator('.knowledge-search input').fill('试');
    await page.locator('.knowledge-search button').click();

    await expect(page.locator('.view-error')).toContainText('至少 2 个字');
    expect(requested).toBe(false);
  });

  test('无结果时给出空状态', async ({ page }) => {
    await page.route('**/api/knowledge/search**', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="高级工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '跨案知识库' }).click();
    await page.locator('.knowledge-search input').fill('不存在的词');
    await page.locator('.knowledge-search button').click();

    await expect(page.locator('.knowledge-empty', { hasText: '没有匹配结果' })).toBeVisible();
  });
});

test('检索按钮不被压扁（回归：曾显示为两行）', async ({ page }) => {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="高级工具"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '跨案知识库' }).click();

  const button = page.locator('.knowledge-search button');
  const box = await button.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.height).toBeLessThan(44);
  expect(box!.width).toBeGreaterThan(40);

  const whiteSpace = await button.evaluate(el => getComputedStyle(el).whiteSpace);
  expect(whiteSpace).toBe('nowrap');
});
