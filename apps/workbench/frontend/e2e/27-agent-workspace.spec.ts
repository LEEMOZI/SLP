import { expect, test } from '@playwright/test';

test('助手页从后端加载 Agent 配置', async ({ page }) => {
  const saved = await page.request.put('/api/agent-workspace/configs/analysis', {
    data: {
      mode: 'remote',
      model: 'e2e-model',
      permission: 'write',
      systemPrompt: '后端持久化提示词：只依据材料作答。',
      mcpServers: [],
      skills: [],
      knowledge: 'all',
    },
  });
  expect(saved.status(), await saved.text()).toBe(200);

  await page.goto('/');
  const workspace = page.waitForResponse(
    response =>
      response.url().includes('/api/agent-workspace') &&
      response.request().method() === 'GET',
  );
  await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: '材料分析' }).click();
  await workspace;
  await page.waitForTimeout(300);

  await page.locator('.agent-settings-btn').click();
  const dialog = page.getByRole('dialog', { name: /材料分析参数设置/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('运行环境')).toHaveValue('remote');
  await expect(dialog.getByLabel('权限模式')).toHaveValue('write');
  await expect(dialog.getByLabel('知识库')).toHaveValue('all');
  await expect(dialog.getByLabel('系统提示词')).toHaveValue(
    '后端持久化提示词：只依据材料作答。',
  );
});
