import { expect, test } from '@playwright/test';

test.describe('Agent 运行与设置', () => {
  test('助手二级菜单可进入运行中心', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '运行中心' }).click();

    await expect(page.getByRole('heading', { name: '运行中心' })).toBeVisible();
    await expect(page.locator('.agent-runs-stats')).toBeVisible();
    await expect(page.locator('.agent-runs-toolbar')).toBeVisible();
  });

  test('运行中心页展示 Agent 运行框架参数', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '运行中心' }).click();

    await expect(
      page.getByRole('heading', { name: 'Agent 运行框架' }),
    ).toBeVisible();
    await expect(page.locator('.agent-runtime-settings select')).toBeVisible();
    await expect(page.locator('.agent-runtime-settings input[type="checkbox"]')).toBeVisible();
    await expect(page.locator('.agent-runtime-settings .agent-runtime-meta')).toBeVisible();
  });

  test('模型设置页不再展示 Agent 运行框架参数', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '模型' }).click();

    await expect(page.getByRole('heading', { name: '模型', exact: true })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Agent 运行框架' }),
    ).toHaveCount(0);
    await expect(page.locator('.agent-runtime-settings')).toHaveCount(0);
  });

  test('运行中心默认每页显示 5 条运行记录并支持翻页', async ({ page }) => {
    const runs = Array.from({ length: 12 }, (_, index) => ({
      id: `run-${index + 1}`,
      task_id: `task-${index + 1}`,
      attempt_id: `attempt-${index + 1}`,
      case_id: 'case-e2e',
      review_id: `review-${index + 1}`,
      document_id: null,
      resource_title: `合同审查 ${index + 1}`,
      workflow: 'contract_review',
      status: 'completed',
      thread_id: `thread-${index + 1}`,
      input_snapshot: {},
      state: {},
      result: { version_number: 1, risk_count: 1, authority_count: 1 },
      error: null,
      created_at: '2026-12-12T10:00:00Z',
      updated_at: '2026-12-12T10:01:00Z',
      started_at: '2026-12-12T10:00:00Z',
      finished_at: '2026-12-12T10:01:00Z',
    }));
    const requests: Array<{ limit: number; offset: number }> = [];
    await page.route(/\/api\/agent-runs\?/, route => {
      const url = new URL(route.request().url());
      const limit = Number(url.searchParams.get('limit') ?? 50);
      const offset = Number(url.searchParams.get('offset') ?? 0);
      requests.push({ limit, offset });
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: runs.slice(offset, offset + limit),
          total: runs.length,
          counts: { completed: runs.length },
        }),
      });
    });
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '运行中心' }).click();

    await expect(page.locator('.agent-run-row')).toHaveCount(5);
    await expect(page.locator('.agent-runs-page-info')).toHaveText('第 1 / 3 页');
    expect(requests[0]).toEqual({ limit: 5, offset: 0 });

    await page.getByRole('button', { name: '下一页' }).click();
    await expect(page.locator('.agent-runs-page-info')).toHaveText('第 2 / 3 页');
    await expect.poll(() => requests.at(-1)).toEqual({ limit: 5, offset: 5 });
    await expect(page.locator('.agent-run-row')).toHaveCount(5);

    await page.locator('.agent-runs-page-size select').selectOption('10');
    await expect(page.locator('.agent-runs-page-info')).toHaveText('第 1 / 2 页');
    await expect.poll(() => requests.at(-1)).toEqual({ limit: 10, offset: 0 });
    await expect(page.locator('.agent-run-row')).toHaveCount(10);
  });
});
