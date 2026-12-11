/** 文件总览：上传材料进入统一索引，支持搜索 / 来源 / 类型筛选与下载 */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

async function openFiles(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="文件"]').click();
  await expect(page.locator('.files-main h1')).toHaveText('文件');
}

test('上传的文件出现在列表，支持搜索、来源与类型筛选', async ({ page }) => {
  const { id: caseId, name } = await createCase(page, '文件总览');
  const stem = `证据清单-${Date.now()}`;
  const filename = `${stem}.txt`;

  const upload = await page.request.post(`/api/cases/${caseId}/materials`, {
    multipart: {
      file: {
        name: filename,
        mimeType: 'text/plain',
        buffer: Buffer.from('证据一：合同原件'),
      },
    },
  });
  expect(upload.status(), await upload.text()).toBe(201);

  await openFiles(page);
  await expect(page.locator('.file-row', { hasText: filename }).first()).toBeVisible();

  // 搜索唯一文件名，排除历史数据干扰
  const search = page.getByLabel('搜索文件');
  await search.fill(stem);
  const row = page.locator('.file-row', { hasText: filename }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText(name);
  await expect(row.locator('.file-source')).toHaveText('本地上传');
  await expect(row.locator('.file-ext')).toHaveText('TXT');

  // 表格列：序号 / 名称 / 类型 / 大小 / 修改日期 / 存储路径 / 操作
  await expect(row.locator('td')).toHaveCount(7);
  await expect(row.locator('.files-index')).toHaveText('1');
  await expect(row.locator('.files-date')).not.toBeEmpty();
  await expect(row.locator('.files-path')).toContainText('files/cases');
  await expect(row.locator('.files-path')).toContainText('original.txt');

  // 固定类型标签始终存在；PDF 无匹配，TXT/MD 命中
  for (const type of ['doc', 'ppt', 'xls', 'pdf', 'wps', 'image', 'text']) {
    await expect(page.locator(`.files-type[data-type="${type}"]`)).toBeVisible();
  }
  await page.locator('.files-type[data-type="pdf"]').click();
  await expect(page.locator('.files-empty')).toContainText('没有匹配的文件');
  await page.locator('.files-type[data-type="text"]').click();
  await expect(row).toBeVisible();

  // 点击行内类型标签同样触发筛选
  await row.locator('.file-ext').click();
  await expect(page.locator('.files-type[data-type="text"]')).toHaveClass(/active/);
  await expect(row).toBeVisible();

  // 来源筛选：任务生成为空，本地上传仍命中
  await page.getByRole('tab', { name: /任务生成/ }).click();
  await expect(page.locator('.files-empty')).toContainText('没有匹配的文件');
  await page.getByRole('tab', { name: /本地上传/ }).click();
  await expect(page.locator('.file-row', { hasText: filename })).toHaveCount(1);

  // 未命中提示
  await search.fill(`不存在-${stem}`);
  await expect(page.locator('.files-empty')).toContainText('没有匹配的文件');
});

test('点击下载得到原文件', async ({ page }) => {
  const { id: caseId } = await createCase(page, '文件下载');
  const filename = `下载验证-${Date.now()}.txt`;

  const upload = await page.request.post(`/api/cases/${caseId}/materials`, {
    multipart: {
      file: {
        name: filename,
        mimeType: 'text/plain',
        buffer: Buffer.from('下载内容'),
      },
    },
  });
  expect(upload.status(), await upload.text()).toBe(201);

  await openFiles(page);
  const row = page.locator('.file-row', { hasText: filename }).first();
  await expect(row).toBeVisible();

  // 浏览器环境不调用系统应用，主按钮为「下载」
  const downloadPromise = page.waitForEvent('download');
  await row.locator('.file-btn.primary').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(filename);
});
