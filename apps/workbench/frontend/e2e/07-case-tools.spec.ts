/** 选中案件后的功能可用性：工具面板 + 期限创建闭环 */

import { test, expect, type Page } from '@playwright/test';

let seq = 0;

/** 案件名唯一：后端有唯一约束，重复会 409 */
function uniqueName(base: string): string {
  seq += 1;
  return `${base}-${Date.now()}-${seq}`;
}

async function createCase(page: Page, base: string): Promise<{ id: string; name: string }> {
  const name = uniqueName(base);
  const response = await page.request.post('/api/cases', { data: { name } });
  expect(response.ok(), `创建案件失败: ${response.status()}`).toBeTruthy();
  return { id: (await response.json()).id, name };
}

async function openCase(page: Page, name: string) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item').nth(1).click(); // 案件域
  await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
  await page.locator('.case-list-item', { hasText: name }).first().click();
  await expect(page.locator('.case-workspace')).toBeVisible();
}

const CASE_TOOLS = ['材料管理', '智能检索', '研究摘要', '合同审查', '诉讼文书'];

test.describe('选中案件后的工具面板', () => {
  for (const tool of CASE_TOOLS) {
    test(`${tool}：有案件时能进入并渲染面板`, async ({ page }) => {
      const { name } = await createCase(page, `工具验收-${tool}`);
      await openCase(page, name);

      await page.locator('.sidebar-v2-nav-item').nth(2).click(); // 案件工具域
      await page.locator('.sidebar-v2-secondary-item', { hasText: tool }).click();

      // 有案上下文条 + 具体面板必须出现（而不是空白页）
      await expect(page.locator('.case-context-bar')).toBeVisible();
      await expect(page.locator('.view-error')).toHaveCount(0);
      const content = page.locator('.view-content-inner');
      await expect(content).toBeVisible();
      await expect(content.locator('*')).not.toHaveCount(0);
    });
  }
});

test.describe('期限中心闭环', () => {
  test('能创建期限并在列表看到', async ({ page }) => {
    const { id: caseId } = await createCase(page, '期限闭环验收');
    const title = `E2E 举证期限-${Date.now()}`;

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item').nth(3).click(); // 管理域
    await page.locator('.sidebar-v2-secondary-item', { hasText: '期限中心' }).click();
    await expect(page.locator('.deadlines-main')).toBeVisible();

    await page.locator('button', { hasText: '创建期限' }).click();
    await expect(page.locator('.modal-overlay')).toBeVisible();

    await page.locator('.modal select').selectOption(caseId);
    await page.locator('.modal input[type="text"]').fill(title);
    await page.locator('.modal input[type="date"]').fill('2099-05-05');
    await page.locator('.modal-actions button', { hasText: '创建' }).click();

    await expect(page.locator('.modal-overlay')).toHaveCount(0);
    await expect(
      page.locator('.deadlines-item', { hasText: title }).first(),
    ).toBeVisible();

    // 后端确实落库
    const listed = await page.request.get(`/api/cases/${caseId}/deadlines`);
    expect(listed.ok()).toBeTruthy();
    const rows = await listed.json();
    expect(rows.filter((row: { title: string }) => row.title === title).length).toBe(1);
  });
});
