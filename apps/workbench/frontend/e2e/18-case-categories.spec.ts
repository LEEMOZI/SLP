/** 案件两级分类：新建时选择、列表筛选与徽标 */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases } from './helpers';

const createdIds: string[] = [];

test.afterEach(async ({ page }, testInfo) => {
  while (createdIds.length > 0) {
    const id = createdIds.pop();
    try {
      await page.request.post(`/api/cases/${id}/archive`);
    } catch {
      testInfo.annotations.push({ type: 'cleanup-warning', description: id ?? '' });
    }
  }
  await archiveCreatedCases(page, testInfo);
});

async function openMyCases(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
}

test.describe('案件分类', () => {
  test('新建案件时可选两级分类，并在列表显示徽标', async ({ page }) => {
    const name = `仲裁分类-${Date.now()}`;
    await openMyCases(page);

    await page.locator('button', { hasText: '新建案件' }).first().click();
    const dialog = page.locator('.case-create');
    await expect(dialog).toBeVisible();

    await dialog.locator('input').first().fill(name);
    await dialog.locator('select').nth(0).selectOption('ARBITRATION');
    await dialog.locator('select').nth(1).selectOption('LABOR');
    await dialog.locator('button', { hasText: '创建案件' }).click();

    await expect(dialog).toHaveCount(0);

    const created = await (await page.request.get(`/api/cases?include_archived=false`)).json();
    const hit = created.items.find((item: { name: string }) => item.name === name);
    expect(hit).toBeTruthy();
    expect(hit.case_category).toBe('ARBITRATION');
    expect(hit.case_subcategory).toBe('LABOR');
    createdIds.push(hit.id);

    // 建案后直接进入详情；列表保持可见，详情展示在右侧
    await expect(page.locator('.case-back')).toBeVisible();
    await expect(page.locator('.case-panel')).toBeVisible();
    const panel = await page.locator('.case-panel').boundingBox();
    const detail = await page.locator('.case-workspace').boundingBox();
    expect(panel).not.toBeNull();
    expect(detail).not.toBeNull();
    expect(detail!.x).toBeGreaterThanOrEqual(panel!.x + panel!.width - 1);

    const item = page.locator('.case-list-item', { hasText: name }).first();
    await expect(item).toHaveClass(/selected/);
    await expect(item.locator('.case-category-badge')).toHaveText('仲裁案件 · 劳动仲裁');
  });

  test('一级分类筛选与二级分类筛选生效', async ({ page }) => {
    await openMyCases(page);

    const unique = `筛选-${Date.now()}`;
    const created = await page.request.post('/api/cases', {
      data: {
        name: unique,
        case_category: 'LITIGATION_CASE',
        case_subcategory: 'ADMINISTRATIVE',
      },
    });
    expect(created.ok(), await created.text()).toBeTruthy();
    const body = await created.json();
    createdIds.push(body.id);

    // reload 会回到概览，需要重新进入「我的案件」
    await openMyCases(page);

    // 全部可见
    await expect(page.locator('.case-list-item', { hasText: unique })).toHaveCount(1);

    // 第二列切到「仲裁案件」后应不可见
    await page.locator('.sidebar-v2-secondary-item', { hasText: '仲裁案件' }).click();
    await expect(page.locator('.case-list-item', { hasText: unique })).toHaveCount(0);

    // 切回「诉讼案件」，二级标签为 民商诉讼 / 行政诉讼 / 刑事诉讼
    await page.locator('.sidebar-v2-secondary-item', { hasText: '诉讼案件' }).click();
    const chips = page.locator('.category-filter.sub .category-chip');
    await expect(chips).toHaveText(['民商诉讼', '行政诉讼', '刑事诉讼']);
    await expect(page.locator('.category-filter.sub')).toHaveCSS('justify-content', 'center');
    await expect(page.locator('.category-filter.sub .category-chip', { hasText: '民事诉讼' })).toHaveCount(0);
    await expect(page.locator('.category-filter.sub .category-chip', { hasText: '商事诉讼' })).toHaveCount(0);

    await page.locator('.category-filter.sub .category-chip', { hasText: '行政诉讼' }).click();
    await expect(page.locator('.case-list-item', { hasText: unique })).toHaveCount(1);

    // 二级切到「民商诉讼」应不可见
    await page.locator('.category-filter.sub .category-chip', { hasText: '民商诉讼' }).click();
    await expect(page.locator('.case-list-item', { hasText: unique })).toHaveCount(0);
  });

  test('常年法律顾问没有子分类选择', async ({ page }) => {
    await openMyCases(page);
    await page.locator('button', { hasText: '新建案件' }).first().click();

    const dialog = page.locator('.case-create');
    await dialog.locator('select').nth(0).selectOption('ANNUAL_COUNSEL');

    const subSelect = dialog.locator('select').nth(1);
    await expect(subSelect).toBeDisabled();
    await expect(subSelect.locator('option')).toHaveText('无子分类');
  });
});
