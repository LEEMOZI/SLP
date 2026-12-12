/** 文件总览：上传材料进入统一索引，支持搜索 / 来源 / 类型筛选与下载 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

async function openFiles(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="文件"]').click();
  await expect(page.locator('.files-main h1')).toHaveText('文件');
  const heading = await page.locator('.files-head-main h1').boundingBox();
  const desc = await page.locator('.files-head-main p').boundingBox();
  expect(heading).not.toBeNull();
  expect(desc).not.toBeNull();
  expect(desc!.x).toBeGreaterThan(heading!.x + heading!.width - 1);
  expect(desc!.y).toBeLessThan(heading!.y + heading!.height);
  await expect(page.locator('.files-types + p')).toHaveCount(0);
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

  await expect(row.locator('.files-index')).toHaveCSS('text-align', 'center');
  await expect(row.locator('.files-type-cell')).toHaveCSS('text-align', 'center');
  await expect(row.locator('.files-size')).toHaveCSS('text-align', 'center');
  await expect(row.locator('.files-date')).toHaveCSS('text-align', 'center');
  await expect(row.locator('.files-name-cell')).toHaveCSS('text-align', 'left');
  await expect(row.locator('.file-name')).toHaveCSS('font-size', '12px');
  await expect(row.locator('.file-name')).toHaveCSS('font-weight', '400');
  await expect(row.locator('.files-actions')).toHaveCSS('justify-content', 'center');
  await expect(row.locator('.file-icon-btn')).toHaveCount(3);

  const previewButton = row.locator('button[aria-label^="预览"]');
  const downloadButton = row.locator('button[aria-label^="下载"]');
  const shareButton = row.locator('button[aria-label^="转发"]');
  await expect(previewButton).toHaveClass(/file-icon-btn/);
  await expect(downloadButton).toHaveClass(/file-icon-btn/);
  await expect(shareButton).toHaveClass(/file-icon-btn/);
  const previewBox = await previewButton.boundingBox();
  const downloadBox = await downloadButton.boundingBox();
  const shareBox = await shareButton.boundingBox();
  expect(previewBox).not.toBeNull();
  expect(downloadBox).not.toBeNull();
  expect(shareBox).not.toBeNull();
  expect(previewBox!.x).toBeLessThan(downloadBox!.x);
  expect(downloadBox!.x).toBeLessThan(shareBox!.x);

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

test('默认每页 10 个文件，可切换每页数量并翻页', async ({ page }) => {
  const { id: caseId } = await createCase(page, '文件分页');
  const prefix = `分页-${Date.now()}`;
  for (let index = 1; index <= 12; index += 1) {
    const upload = await page.request.post(`/api/cases/${caseId}/materials`, {
      multipart: {
        file: {
          name: `${prefix}-${String(index).padStart(2, '0')}.txt`,
          mimeType: 'text/plain',
          buffer: Buffer.from(`第 ${index} 份分页测试文件`),
        },
      },
    });
    expect(upload.status(), await upload.text()).toBe(201);
  }

  await openFiles(page);
  await page.getByLabel('搜索文件').fill(prefix);
  await expect(page.locator('.file-row')).toHaveCount(10);
  await expect(page.locator('.files-page-info')).toHaveText('第 1 / 2 页');
  await expect(page.locator('.files-index').first()).toHaveText('1');
  await expect(page.locator('.files-page-btn[aria-label="第一页"]')).toBeDisabled();
  await expect(page.locator('.files-page-btn[aria-label="上一页"]')).toBeDisabled();

  const sizeBox = await page.locator('.files-page-size').boundingBox();
  const pagerBox = await page.locator('.files-pager').boundingBox();
  const tableBox = await page.locator('.files-table-wrap').boundingBox();
  expect(sizeBox).not.toBeNull();
  expect(pagerBox).not.toBeNull();
  expect(tableBox).not.toBeNull();
  await expect(page.locator('.files-pagination-divider')).toHaveCount(0);
  expect(sizeBox!.x).toBeGreaterThanOrEqual(tableBox!.x + 31);
  expect(sizeBox!.x).toBeLessThanOrEqual(tableBox!.x + 33);
  const pagerRight = pagerBox!.x + pagerBox!.width;
  const tableRight = tableBox!.x + tableBox!.width;
  expect(pagerRight).toBeLessThanOrEqual(tableRight - 31);
  expect(pagerRight).toBeGreaterThanOrEqual(tableRight - 33);
  await expect(page.locator('.files-pagination')).toHaveCSS('justify-content', 'space-between');
  await expect(page.locator('.files-pagination')).toHaveCSS('gap', '20px');
  await expect(page.locator('.files-page-size')).toHaveCSS('color', 'rgb(100, 116, 139)');
  await expect(page.locator('.files-page-size')).toHaveCSS('font-size', '12px');
  await expect(page.locator('.files-page-size select')).toHaveCSS('font-size', '12px');
  await expect(page.locator('.files-page-info')).toHaveCSS('color', 'rgb(100, 116, 139)');
  await expect(page.locator('.files-page-info')).toHaveCSS('font-size', '12px');
  await expect(page.locator('.files-page-btn').first()).toHaveCSS(
    'color',
    'rgb(100, 116, 139)',
  );
  await expect(page.locator('.files-page-btn').first()).toHaveCSS('font-size', '12px');
  const paginationFonts = await page
    .locator('.files-page-size, .files-page-btn, .files-page-info')
    .evaluateAll(nodes => nodes.map(node => getComputedStyle(node).fontFamily));
  expect(new Set(paginationFonts).size).toBe(1);

  const headers = page.locator('.files-table th');
  await expect(headers).toHaveText([
    '序号',
    '文件名称',
    '文件类型',
    '文件大小',
    '修改日期',
    '存储路径',
    '操作',
  ]);
  await expect(headers.nth(1)).toHaveCSS('text-align', 'center');
  await expect(headers.first()).toHaveCSS('font-size', '12px');
  await expect(headers.first()).toHaveCSS('font-weight', '700');
  const alignments = await headers.evaluateAll(nodes =>
    nodes.map(node => getComputedStyle(node).textAlign),
  );
  expect(alignments.every(value => value === 'center')).toBeTruthy();

  await page.locator('.files-page-btn[aria-label="下一页"]').click();
  await expect(page.locator('.file-row')).toHaveCount(2);
  await expect(page.locator('.files-index').first()).toHaveText('11');
  await expect(page.locator('.files-page-info')).toHaveText('第 2 / 2 页');
  await expect(page.locator('.files-page-btn[aria-label="下一页"]')).toBeDisabled();
  await expect(page.locator('.files-page-btn[aria-label="最后一页"]')).toBeDisabled();

  await page.locator('.files-page-btn[aria-label="第一页"]').click();
  await expect(page.locator('.files-page-info')).toHaveText('第 1 / 2 页');

  await page.locator('.files-page-btn[aria-label="最后一页"]').click();
  await expect(page.locator('.files-page-info')).toHaveText('第 2 / 2 页');
  await page.locator('.files-page-btn[aria-label="上一页"]').click();
  await expect(page.locator('.files-page-info')).toHaveText('第 1 / 2 页');

  await expect(page.locator('.files-page-size option')).toHaveText(['10', '20', '50']);
  await page.locator('.files-page-size select').selectOption('20');
  await expect(page.locator('.file-row')).toHaveCount(12);
  await expect(page.locator('.files-page-info')).toHaveText('第 1 / 1 页');
  await expect(page.locator('.files-page-btn[aria-label="下一页"]')).toBeDisabled();
});

test('预览按钮以图标显示并可打开文本预览', async ({ page }) => {
  const { id: caseId } = await createCase(page, '文件预览');
  const filename = `预览-${Date.now()}.txt`;
  const content = `预览内容-${Date.now()}`;
  const upload = await page.request.post(`/api/cases/${caseId}/materials`, {
    multipart: {
      file: {
        name: filename,
        mimeType: 'text/plain',
        buffer: Buffer.from(content),
      },
    },
  });
  expect(upload.status(), await upload.text()).toBe(201);

  await openFiles(page);
  const row = page.locator('.file-row', { hasText: filename }).first();
  await expect(row).toBeVisible();
  await row.locator('button[aria-label^="预览"]').click();

  const dialog = page.locator('.file-preview-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.file-preview-text')).toContainText(content);
  await dialog.getByRole('button', { name: '关闭预览' }).click();
  await expect(dialog).toHaveCount(0);
});

test('转发按钮调用系统分享面板', async ({ page }) => {
  const { id: caseId } = await createCase(page, '文件转发');
  const filename = `转发-${Date.now()}.txt`;
  const upload = await page.request.post(`/api/cases/${caseId}/materials`, {
    multipart: {
      file: {
        name: filename,
        mimeType: 'text/plain',
        buffer: Buffer.from('转发测试内容'),
      },
    },
  });
  expect(upload.status(), await upload.text()).toBe(201);

  await openFiles(page);
  const row = page.locator('.file-row', { hasText: filename }).first();
  await expect(row).toBeVisible();

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        const target = window as unknown as {
          __sharedFileName?: string;
          __sharedFileSize?: number;
        };
        target.__sharedFileName = data.files?.[0]?.name ?? '';
        target.__sharedFileSize = data.files?.[0]?.size ?? 0;
      },
    });
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: () => true,
    });
  });

  await row.locator('button[aria-label^="转发"]').click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __sharedFileName?: string }).__sharedFileName ?? '',
      ),
    )
    .toBe(filename);
  expect(
    await page.evaluate(
      () => (window as unknown as { __sharedFileSize?: number }).__sharedFileSize ?? 0,
    ),
  ).toBeGreaterThan(0);
  await expect(page.locator('.message')).toContainText('已打开系统分享面板');
});

test('PDF 预览按钮渲染页面画布', async ({ page }) => {
  const { id: caseId } = await createCase(page, 'PDF 预览');
  const filename = `预览-${Date.now()}.pdf`;
  const pdf = readFileSync(
    resolve(process.cwd(), '../../../docs/poc/poc-b/samples/text-basic.pdf'),
  );
  const upload = await page.request.post(`/api/cases/${caseId}/materials`, {
    multipart: {
      file: {
        name: filename,
        mimeType: 'application/pdf',
        buffer: pdf,
      },
    },
  });
  expect(upload.status(), await upload.text()).toBe(201);

  await openFiles(page);
  const row = page.locator('.file-row', { hasText: filename }).first();
  await expect(row).toBeVisible();
  await row.locator('button[aria-label^="预览"]').click();

  const dialog = page.locator('.file-preview-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.file-pdf-canvas').first()).toBeVisible({ timeout: 15000 });
  await expect(dialog.locator('.file-pdf-status')).toContainText('共');
  await dialog.getByRole('button', { name: '关闭预览' }).click();
  await expect(dialog).toHaveCount(0);
});

test('点击存储路径在文件夹中定位原文件', async ({ page }) => {
  const { id: caseId } = await createCase(page, '文件定位');
  const filename = `路径定位-${Date.now()}.txt`;
  const upload = await page.request.post(`/api/cases/${caseId}/materials`, {
    multipart: {
      file: {
        name: filename,
        mimeType: 'text/plain',
        buffer: Buffer.from('定位内容'),
      },
    },
  });
  expect(upload.status(), await upload.text()).toBe(201);

  let revealCalls = 0;
  await page.route('**/api/files/*/reveal', route => {
    revealCalls += 1;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ revealed: true, name: filename, folder: '/tmp/files/cases' }),
    });
  });

  await openFiles(page);
  const row = page.locator('.file-row', { hasText: filename }).first();
  await expect(row).toBeVisible();
  await expect(row.locator('.files-path')).toBeVisible();
  await row.locator('.files-path').click();

  expect(revealCalls).toBe(1);
  await expect(page.locator('.message')).toContainText('已在文件夹中显示');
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

  // 浏览器环境不调用系统应用，下载按钮以图标显示
  const downloadPromise = page.waitForEvent('download');
  await row.locator('button[aria-label^="下载"]').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(filename);
});
