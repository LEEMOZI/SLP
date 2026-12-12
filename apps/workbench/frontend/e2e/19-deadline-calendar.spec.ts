/** 期限日历：显示当月期限、点击日期筛选列表 */

import { test, expect } from '@playwright/test';

const DEADLINES = [
  {
    id: 'd1', case_id: 'c1', case_name: '日历演示案', source_material_id: null,
    title: '开庭', deadline_type: 'CONTRACTUAL', due_date: '2026-12-20',
    reminder_rules: [], is_completed: false, assignee: null,
    task_id: null, task_title: null, task_status: null, created_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 'd2', case_id: 'c1', case_name: '日历演示案', source_material_id: null,
    title: '下月举证', deadline_type: 'CONTRACTUAL', due_date: '2027-01-15',
    reminder_rules: [], is_completed: false, assignee: null,
    task_id: null, task_title: null, task_status: null, created_at: '2026-12-01T00:00:00Z',
  },
];

test.describe('期限日历', () => {
  test('显示当月期限并有日期标记', async ({ page }) => {
    await page.route('**/api/reminders/reminders', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DEADLINES) }),
    );
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '期限中心' }).click();

    await expect(page.locator('.deadline-calendar')).toBeVisible();
    await expect(page.locator('.deadline-calendar-weekday')).toHaveCount(7);

    const day20 = page.locator('.deadline-calendar-cell[data-date="2026-12-20"]');
    await expect(day20.locator('.deadline-dot')).toHaveCount(1);
  });

  test('点击日期后只显示该日期期限，再次点击取消', async ({ page }) => {
    await page.route('**/api/reminders/reminders', route =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DEADLINES) }),
    );
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '期限中心' }).click();

    await expect(page.locator('.deadlines-item')).toHaveCount(2);

    await page.locator('.deadline-calendar-cell[data-date="2026-12-20"]').click();
    await expect(page.locator('.deadlines-item')).toHaveCount(1);
    await expect(page.locator('.deadlines-item')).toContainText('开庭');

    await page.locator('.deadline-calendar-cell[data-date="2026-12-20"]').click();
    await expect(page.locator('.deadlines-item')).toHaveCount(2);
  });
});

test('导出 .ics 可下载且内容为日历', async ({ page }) => {
  await page.route('**/api/reminders/reminders', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(DEADLINES) }),
  );

  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '期限中心' }).click();

  const downloadPromise = page.waitForEvent('download');
  await page.locator('button', { hasText: '导出 .ics' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('slp-deadlines.ics');

  const path = await download.path();
  const fs = await import('node:fs/promises');
  const content = await fs.readFile(path!, 'utf-8');
  expect(content).toContain('BEGIN:VCALENDAR');
  expect(content).toContain('BEGIN:VEVENT');
  expect(content).toContain('@slp.local');
});
