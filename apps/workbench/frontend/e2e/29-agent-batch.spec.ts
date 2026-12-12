import { expect, test } from '@playwright/test';

function waitingRun(id: string, title: string) {
  return {
    id,
    task_id: `task-${id}`,
    attempt_id: `attempt-${id}`,
    case_id: 'case-e2e',
    review_id: 'review-e2e',
    document_id: null,
    resource_title: title,
    workflow: 'contract_review',
    status: 'waiting_approval',
    thread_id: `thread-${id}`,
    input_snapshot: {},
    state: {},
    result: { version_number: 1, risk_count: 2, authority_count: 1 },
    error: null,
    created_at: '2026-12-12T10:00:00Z',
    updated_at: '2026-12-12T10:01:00Z',
    started_at: '2026-12-12T10:00:00Z',
    finished_at: null,
  };
}

test('运行中心支持全选并批量通过等待审批运行', async ({ page }) => {
  let resumeCalls = 0;
  const runs = [waitingRun('run-1', '合同 A'), waitingRun('run-2', '合同 B')];

  await page.route(/\/api\/agent-runs\?/, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: runs, total: runs.length, counts: { waiting_approval: 2 } }),
    }),
  );
  await page.route(/\/api\/agent-runs\/[^/]+\/resume$/, route => {
    resumeCalls += 1;
    const id = route.request().url().split('/').at(-2) || 'run-unknown';
    const approved = {
      ...runs.find(run => run.id === id)!,
      status: 'approved',
      result: { version_number: 1, risk_count: 2, authority_count: 1, approval: { decision: 'approve' } },
    };
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ run: approved, events: [] }),
    });
  });

  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: 'Agent 运行' }).click();

  await expect(page.locator('.agent-run-select')).toHaveCount(2);
  await page.locator('.agent-runs-batch input[type="checkbox"]').check();
  await expect(page.getByText('已选 2 条')).toBeVisible();

  await page.getByRole('button', { name: '批量通过' }).click();
  await expect(page.getByText(/批量通过：成功 2 条/)).toBeVisible();
  await expect.poll(() => resumeCalls).toBe(2);
});
