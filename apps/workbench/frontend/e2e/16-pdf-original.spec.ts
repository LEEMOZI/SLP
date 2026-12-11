/** PDF 最小闭环：上传 PDF → 查看原文 → 渲染页数 */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

/** 最小可用单页 PDF（含一行中文文本） */
function buildPdf(): Buffer {
  const content = 'BT /F1 18 Tf 60 700 Td (试用期不得超过六个月) Tj ET';
  const objects = [
    '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 5 0 R>>>>/Contents 4 0 R>>endobj',
    `4 0 obj<</Length ${content.length}>>stream\n${content}\nendstream endobj`,
    '5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj',
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const object of objects) {
    offsets.push(body.length);
    body += `${object}\n`;
  }
  const xrefStart = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xrefStart}\n%%EOF`;
  return Buffer.from(body, 'latin1');
}

test.describe('PDF 原文', () => {
  test('上传 PDF 后可在材料管理查看原文', async ({ page }) => {
    const { id: caseId, name } = await createCase(page, 'PDF原文验收');

    const upload = await page.request.post(`/api/cases/${caseId}/materials`, {
      multipart: {
        file: {
          name: '劳动合同.pdf',
          mimeType: 'application/pdf',
          buffer: buildPdf(),
        },
      },
    });
    expect(upload.status(), await upload.text()).toBe(201);

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '我的案件' }).click();
    await page.locator('.case-list-item', { hasText: name }).first().click();
    await page.locator('.sidebar-v2-nav-item[data-label="案件工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '材料管理' }).click();

    // 选中最新的 PDF 材料
    await page.locator('.material-list-item', { hasText: '劳动合同.pdf' }).first().click();

    const toggle = page.locator('button', { hasText: '查看原文' });
    await expect(toggle).toBeVisible();
    await toggle.click();

    // pdf.js 渲染出至少一页
    await expect(page.locator('.pdf-page')).toHaveCount(1, { timeout: 30_000 });
    await expect(page.locator('.pdf-original-meta')).toContainText('共 1 页');
  });
});
