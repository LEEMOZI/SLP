import { expect, test } from '@playwright/test';

function usagePayload(range: string, total = 123456) {
  const today = new Date();
  const daily = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(today);
    day.setDate(today.getDate() - (6 - index));
    const value = Math.round(total / 7) * (index + 1);
    return {
      date: day.toISOString().slice(0, 10),
      requests: index + 1,
      prompt_tokens: Math.round(value * 0.7),
      completion_tokens: Math.round(value * 0.3),
      total_tokens: value,
    };
  });
  return {
    range,
    summary: {
      requests: 28,
      prompt_tokens: Math.round(total * 0.7),
      completion_tokens: Math.round(total * 0.3),
      total_tokens: total,
      cached_tokens: 3200,
      active_days: 7,
      model_count: 2,
      avg_tokens_per_request: Math.round(total / 28),
    },
    daily,
    models: [
      {
        model: 'qwen4-35b-a3b',
        provider: 'LM Studio 本地',
        profile_kind: 'local',
        requests: 20,
        prompt_tokens: 70000,
        completion_tokens: 30000,
        total_tokens: 100000,
        last_used: today.toISOString(),
      },
      {
        model: 'deepseek-chat',
        provider: 'DeepSeek',
        profile_kind: 'cloud',
        requests: 8,
        prompt_tokens: 16000,
        completion_tokens: 7456,
        total_tokens: 23456,
        last_used: today.toISOString(),
      },
    ],
    providers: [
      { provider: 'LM Studio 本地', requests: 20, total_tokens: 100000, model_count: 1 },
      { provider: 'DeepSeek', requests: 8, total_tokens: 23456, model_count: 1 },
    ],
    tasks: [
      {
        task: 'Agent 任务',
        requests: 18,
        prompt_tokens: 50000,
        completion_tokens: 24000,
        total_tokens: 74000,
      },
      {
        task: '研究摘要',
        requests: 10,
        prompt_tokens: 36000,
        completion_tokens: 13456,
        total_tokens: 49456,
      },
    ],
  };
}

test('左侧用量菜单位于帮助上方并展示模型用量统计', async ({ page }) => {
  const ranges: string[] = [];
  await page.route('**/api/usage?*', route => {
    const range = new URL(route.request().url()).searchParams.get('range') || '30d';
    ranges.push(range);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(usagePayload(range)),
    });
  });
  await page.goto('/');
  const footer = page.locator('.sidebar-v2-footer .sidebar-v2-nav-item');
  await expect(footer).toHaveCount(4);
  await expect(footer.nth(1)).toHaveAttribute('data-label', '用量');
  await expect(footer.nth(2)).toHaveAttribute('data-label', '帮助');

  await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="用量"]').click();
  await expect(page.getByRole('heading', { name: '用量', exact: true })).toBeVisible();
  await expect(page.locator('.usage-metric-card')).toHaveCount(4);
  await expect(page.locator('.usage-metric-card.accent')).toContainText('12.3 万');
  await expect(page.locator('.usage-models')).toContainText('qwen4-35b-a3b');
  await expect(page.locator('.usage-models')).toContainText('deepseek-chat');
  await expect(page.locator('.usage-tasks-card')).toContainText('Agent 任务');
  await expect(page.locator('.usage-heatmap-cell').nth(1)).toBeVisible();
  expect(ranges[0]).toBe('30d');

  await page.getByRole('tab', { name: '最近 90 天' }).click();
  await expect.poll(() => ranges.at(-1)).toBe('90d');
});
