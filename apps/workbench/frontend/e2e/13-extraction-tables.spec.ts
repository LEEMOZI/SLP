/** C1 审查表：建表、写格、展示 */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

for (const tool of ['审查表']) {
  test(`案件工具包含「${tool}」`, async ({ page }) => {
    const { name } = await createCase(page, '审查表入口');
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
    await page.locator('.case-list-item', { hasText: name }).first().click();
    await page.locator('.sidebar-v2-nav-item[data-label="高级工具"]').click();
    await expect(page.locator('.sidebar-v2-secondary-item', { hasText: tool })).toBeVisible();
  });
}

test('新建审查表并写入单元格', async ({ page }) => {
  const { id: caseId, name } = await createCase(page, '审查表闭环');
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
  await page.locator('.case-list-item', { hasText: name }).first().click();
  await page.locator('.sidebar-v2-nav-item[data-label="高级工具"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '审查表' }).click();

  await page.locator('.extraction-create input').nth(0).fill('合同关键条款');
  await page.locator('.extraction-create input').nth(1).fill('金额|amount');
  await page.locator('.extraction-create button').click();

  await expect(page.locator('.extraction-grid')).toBeVisible();
  await page.locator('.extraction-add-row input').fill('采购合同.pdf');
  await page.locator('.extraction-add-row button').click();

  const cellInput = page.locator('.extraction-cell-input').first();
  await expect(cellInput).toBeVisible();
  await cellInput.fill('120 万元');
  await cellInput.blur();

  // 落库校验
  await expect
    .poll(async () => {
      const tables = await page.request.get(`/api/cases/${caseId}/extraction-tables`);
      const list = await tables.json();
      if (!list.length) return '';
      const detail = await page.request.get(`/api/extraction-tables/${list[0].id}`);
      const body = await detail.json();
      return body.cells[0]?.value ?? '';
    })
    .toBe('120 万元');
});
