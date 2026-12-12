/** E2E 公共工具：创建案件并在测试结束后归档，避免污染开发库 */

import { expect, type Page, type TestInfo } from '@playwright/test';

const createdCaseIds: string[] = [];

/** 案件名唯一：后端有唯一约束，重复会 409 */
export function uniqueName(base: string): string {
  return `${base}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

export async function createCase(
  page: Page,
  base: string,
): Promise<{ id: string; name: string }> {
  const name = uniqueName(base);
  const response = await page.request.post('/api/cases', { data: { name } });
  expect(response.ok(), `创建案件失败: ${response.status()}`).toBeTruthy();
  const body = await response.json();
  createdCaseIds.push(body.id);
  return { id: body.id, name };
}

/** 打开指定案件的详情页（材料管理现在位于案件时间线下方） */
export async function openCaseDetail(page: Page, name: string): Promise<void> {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
  const item = page.locator('.case-list-item', { hasText: name }).first();
  await expect(item).toBeVisible();
  await item.click();
  await expect(page.locator('.case-workspace h2')).toContainText(name);
  await expect(page.locator('.materials-panel')).toBeVisible();
}

/** 测试收尾：归档本文件创建的案件（可逆，不删除） */
export async function archiveCreatedCases(page: Page, testInfo: TestInfo): Promise<void> {
  while (createdCaseIds.length > 0) {
    const caseId = createdCaseIds.pop();
    try {
      await page.request.post(`/api/cases/${caseId}/archive`);
    } catch {
      testInfo.annotations.push({
        type: 'cleanup-warning',
        description: `归档失败: ${caseId}`,
      });
    }
  }
}
