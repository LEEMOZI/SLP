/** D1 工作流 + D3 案件包 */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

async function openCaseTool(page: import('@playwright/test').Page, caseName: string, tool: string) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
  await page.locator('.case-list-item', { hasText: caseName }).first().click();
  await page.locator('.sidebar-v2-nav-item[data-label="高级工具"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: tool }).click();
}

test.describe('工作流', () => {
  test('建模板 → 启动 → 勾选步骤', async ({ page }) => {
    const { name } = await createCase(page, '工作流闭环');
    const templateName = `开庭准备-${Date.now()}`;
    await openCaseTool(page, name, '工作流');

    await page.locator('.workflow-create input').fill(templateName);
    await page.locator('.workflow-create textarea').fill('整理证据|search\n起草代理词|litigation');
    await page.locator('.workflow-create button').click();

    const template = page.locator('.workflow-template', { hasText: templateName }).first();
    await expect(template).toBeVisible();
    await template.locator('button', { hasText: '启动' }).click();

    const run = page.locator('.workflow-run').first();
    await expect(run.locator('.workflow-progress')).toHaveText('0/2');

    await run.locator('.workflow-step input[type="checkbox"]').first().click();
    await expect(run.locator('.workflow-progress')).toHaveText('1/2');

    // 清理：模板是全局的，避免污染后续运行
    const templates = await (await page.request.get('/api/workflow-templates')).json();
    for (const item of templates) {
      if (item.name === templateName) {
        await page.request.delete(`/api/workflow-templates/${item.id}`);
      }
    }
  });
});

test.describe('案件包', () => {
  test('导出 JSON 后可导入为副本', async ({ page }) => {
    const { name } = await createCase(page, '案件包验收');
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="高级工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '案件包' }).click();

    await page.locator('.package-row select').selectOption({ label: name });

    const downloadPromise = page.waitForEvent('download');
    await page.locator('.package-block', { hasText: '导出' }).locator('button').click();
    const download = await downloadPromise;
    const path = await download.path();
    expect(path).toBeTruthy();

    const fs = await import('node:fs/promises');
    const content = await fs.readFile(path!, 'utf-8');
    const pkg = JSON.parse(content);
    expect(pkg.format).toBe('slp-case-package');

    await page.locator('.package-block', { hasText: '导入' }).locator('input[type="file"]').setInputFiles({
      name: 'package.json',
      mimeType: 'application/json',
      buffer: Buffer.from(content),
    });

    await expect(page.locator('.package-notice')).toContainText('已导入');
  });
});
