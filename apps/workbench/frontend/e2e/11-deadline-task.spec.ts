/** B1：期限与任务联动的展示 */

import { test, expect } from '@playwright/test';

const DEADLINES = [
  {
    id: 'd1',
    case_id: 'c1',
    case_name: '联动演示案',
    source_material_id: null,
    title: '提交证据',
    deadline_type: 'CONTRACTUAL',
    due_date: '2099-03-01',
    reminder_rules: ['30d'],
    is_completed: false,
    assignee: null,
    task_id: 't1',
    task_title: '一审证据检索',
    task_status: 'success',
    created_at: '2026-12-10T00:00:00Z',
  },
  {
    id: 'd2',
    case_id: 'c1',
    case_name: '联动演示案',
    source_material_id: null,
    title: '开庭',
    deadline_type: 'CONTRACTUAL',
    due_date: '2099-04-01',
    reminder_rules: ['7d'],
    is_completed: false,
    assignee: null,
    task_id: null,
    task_title: null,
    task_status: null,
    created_at: '2026-12-10T00:00:00Z',
  },
];

test.describe('期限与任务联动', () => {
  test('关联任务时显示任务标记，未关联不显示', async ({ page }) => {
    await page.route('**/api/reminders/reminders', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(DEADLINES),
      }),
    );
    await page.route('**/api/cases**', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 }),
      }),
    );

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '期限中心' }).click();

    const linked = page.locator('.deadlines-item', { hasText: '提交证据' });
    await expect(linked.locator('.task-link')).toContainText('一审证据检索');
    await expect(linked.locator('.task-link')).toContainText('已完成');

    const plain = page.locator('.deadlines-item', { hasText: '开庭' });
    await expect(plain.locator('.task-link')).toHaveCount(0);
  });
});
