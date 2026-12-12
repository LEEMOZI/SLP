import { expect, test } from '@playwright/test';

test('期限中心同步提醒调用后端并显示结果', async ({ page }) => {
  await page.route('**/api/reminders/reminders', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/api/reminders/check-and-notify', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'ok',
        message: '已同步期限与任务提醒，新增 2 条通知',
        created: 2,
      }),
    }),
  );

  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '期限中心' }).click();
  await page.getByRole('button', { name: '同步提醒' }).click();

  await expect(page.getByText('已同步期限与任务提醒，新增 2 条通知')).toBeVisible();
});
