import { expect, test } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

test('上传 TXT 后真实 sidecar 解析出可定位段落', async ({ page }) => {
  const { id: caseId } = await createCase(page, '材料解析链路');
  const filename = `解析验证-${Date.now()}.txt`;
  const content = [
    '证据一：双方于2026年1月签订《软件服务合同》。',
    '',
    '证据二：被告于2026年5月完成验收但未支付尾款。',
    '',
    '证据三：原告于2026年6月通过微信催告被告付款。',
  ].join('\n');

  const upload = await page.request.post(`/api/cases/${caseId}/materials`, {
    multipart: {
      file: {
        name: filename,
        mimeType: 'text/plain',
        buffer: Buffer.from(content, 'utf-8'),
      },
    },
  });
  expect(upload.status(), await upload.text()).toBe(201);
  const uploaded = await upload.json();
  const taskId = uploaded.task.id as string;
  const materialId = uploaded.material.id as string;

  let task = uploaded.task;
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const response = await page.request.get(`/api/tasks/${taskId}`);
    expect(response.ok()).toBeTruthy();
    task = await response.json();
    if (['completed', 'partial', 'failed', 'cancelled'].includes(task.status)) break;
    await page.waitForTimeout(400);
  }
  expect(task.status, JSON.stringify(task)).toBe('completed');

  const detailResponse = await page.request.get(`/api/materials/${materialId}`);
  expect(detailResponse.ok()).toBeTruthy();
  const detail = await detailResponse.json();
  expect(detail.versions.length).toBeGreaterThan(0);
  const version = detail.versions[0];
  expect(version.status).toBe('success');
  expect(version.segment_count).toBeGreaterThan(0);

  const segmentsResponse = await page.request.get(
    `/api/materials/${materialId}/versions/${version.id}/segments`,
  );
  expect(segmentsResponse.ok()).toBeTruthy();
  const segments = await segmentsResponse.json();
  expect(segments.items.length).toBeGreaterThan(0);
  expect(segments.items.map((item: { text: string }) => item.text).join('\n')).toContain(
    '证据一',
  );
});
