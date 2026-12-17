/** 选中案件后的功能可用性：工具面板 + 期限创建闭环 */

import { test, expect, type Page } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

async function openCase(page: Page, name: string) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click(); // 案件域（默认全部案件）
  await page.locator('.case-list-item', { hasText: name }).first().click();
  await expect(page.locator('.case-workspace')).toBeVisible();
}

const CASE_TOOLS = ['智能检索', '法规检索', '案例检索', '文件起草', '文件修改', '材料分析'];

test.describe('选中案件后的工具面板', () => {
  for (const tool of CASE_TOOLS) {
    test(`${tool}：有案件时能进入并渲染面板`, async ({ page }) => {
      const { name } = await createCase(page, `工具验收-${tool}`);
      await openCase(page, name);

      await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click(); // 案件工具域
      await page.locator('.sidebar-v2-secondary-item', { hasText: tool }).click();

      await expect(page.locator('.agent-workspace')).toBeVisible();
      await expect(page.locator('.agent-workspace-head h2')).toHaveText(tool);
      await expect(page.locator('.view-error')).toHaveCount(0);
      await expect(page.locator('.agent-card')).toHaveCount(2);
    });
  }
  test('Agent 工作区包含配置、任务参数与历史任务，执行进入问答页', async ({ page }) => {
    const { name } = await createCase(page, 'Agent 工作区验收');
    await openCase(page, name);
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '智能检索' }).click();

    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.agent-card')).toHaveCount(2);
    await expect(page.locator('.agent-workspace-head h2')).toHaveText('智能检索');
    await expect(page.locator('#agent-history-title')).toHaveText('历史任务');
    await expect(page.locator('.agent-param-grid')).toBeVisible();
    await expect(page.locator('.agent-composer')).toBeVisible();
    await expect(page.locator('.agent-param-grid')).not.toContainText('关联案件');

    const caseBind = page.locator('.agent-case-bind');
    await expect(caseBind).toBeVisible();
    await expect(caseBind).toContainText('关联案件');
    await expect(caseBind.locator('svg')).toBeVisible();
    await expect(caseBind.locator('span')).toHaveCSS('font-size', '13px');
    await expect(caseBind.locator('select')).toHaveCount(0);
    const bindBox = await caseBind.boundingBox();
    const settingsBox = await page.locator('.agent-settings-btn').boundingBox();
    expect(bindBox).not.toBeNull();
    expect(settingsBox).not.toBeNull();
    expect(bindBox!.x + bindBox!.width).toBeLessThanOrEqual(settingsBox!.x);

    await caseBind.click();
    const caseDialog = page.locator('.case-bind-dialog');
    await expect(caseDialog).toBeVisible();
    await expect(caseDialog.locator('.case-bind-option', { hasText: '不关联案件' })).toBeVisible();
    const caseOption = caseDialog.locator('.case-bind-option', { hasText: name });
    await expect(caseOption).toBeVisible();
    await caseOption.locator('input').check();
    await caseDialog.getByRole('button', { name: '确定关联' }).click();
    await expect(caseDialog).toHaveCount(0);
    await expect(caseBind).toHaveAttribute('title', `当前：${name}`);

    await page.locator('.agent-settings-btn').click();
    const dialog = page.locator('.agent-config-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('默认模型');
    await expect(dialog).toContainText('权限模式');
    await expect(dialog).toContainText('系统提示词');
    await expect(dialog).toContainText('MCP 配置');
    await expect(dialog).toContainText('Skills 配置');
    await dialog.locator('.agent-system-prompt textarea').fill('测试系统提示词');
    await dialog.getByRole('button', { name: '保存参数' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.agent-main-card .agent-save-hint')).toContainText('参数已保存');

    await page.locator('.agent-param-grid textarea').fill('试用期解除劳动合同');
    await page.locator('.agent-composer textarea').fill('重点关注赔偿标准');
    await page.route('**/api/agent-workspace/run', route =>
      route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ run_id: 'e2e-run-1' }),
      }),
    );
    await page.route('**/api/agent-runs/*', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          run: {
            id: 'e2e-run-1',
            status: 'completed',
            error: null,
            result: {
              title: '模拟结果',
              summary: 'Agent 已执行',
              sections: [{ heading: '结论', content: 'Agent 已执行', points: [] }],
              sources: [],
              next_actions: [],
              unresolved_questions: [],
              confidence: 'medium',
              actual_model: 'test-model',
              structured_mode: 'prompt',
            },
          },
          events: [{ id: 1, sequence: 1, type: 'run_completed', message: '任务完成', payload: {} }],
        }),
      }),
    );
    await page.locator('.agent-composer-send').click();

    await expect(page.locator('.agent-chat-page')).toBeVisible();
    await expect(page.locator('.agent-chat-title h2')).toHaveText('智能检索');
    const userMessage = page.locator('.agent-chat-message.user .agent-chat-bubble').first();
    await expect(userMessage).toContainText('试用期解除劳动合同');
    await expect(userMessage).toContainText('重点关注赔偿标准');
    await expect(userMessage).not.toContainText('补充要求：');
    await expect(page.locator('.agent-chat-message.assistant').last()).toContainText('Agent 已执行');
    await page.locator('.agent-chat-back').click();

    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.agent-history-item').first()).toBeVisible();
    const historyTitle =
      (await page.locator('.agent-history-item strong').first().textContent())?.trim() ?? '';
    expect(historyTitle).toMatch(/^\d{8}_.+/);
    expect(historyTitle).toContain('试用期解除劳动合同');
  });

  test('无归属历史保留在本地，不自动上传；服务端历史规范化显示', async ({ page }) => {
    const createdAt = new Date(2026, 11, 1, 12, 0, 0).toISOString();
    const taskId = `e2e-legacy-task-${Date.now()}`;
    await page.goto('/');
    await page.evaluate(
      ({ createdAt: legacyCreatedAt, taskId: legacyTaskId }) => {
        const key = 'slp-agent-tasks';
        const existing = JSON.parse(localStorage.getItem(key) || '[]');
        existing.push({
          id: legacyTaskId,
          agentId: 'smart-search',
          title: '旧版任务标题',
          createdAt: legacyCreatedAt,
          updatedAt: legacyCreatedAt,
          status: 'done',
          messages: [
            {
              role: 'user',
              content: '请执行「智能检索」Agent 任务。\n补充要求：劳动仲裁时效如何计算',
            },
            { role: 'assistant', content: '旧结果' },
          ],
          params: {},
        });
        localStorage.setItem(key, JSON.stringify(existing));
      },
      { createdAt, taskId },
    );
    const legacy = await page.evaluate(() => JSON.parse(localStorage.getItem('slp-agent-tasks') || '[]').at(-1));
    const writes: string[] = [];
    await page.route('**/api/agent-workspace/**', route => {
      if (route.request().method() !== 'GET') writes.push(route.request().method());
      return route.fulfill({ json: {} });
    });
    await page.route('**/api/agent-workspace', route => route.fulfill({
      json: { configs: {}, tasks: [{ ...legacy, id: 'remote-sample' }] },
    }));
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '智能检索' }).click();
    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.agent-history-item').first()).toBeVisible();
    await expect(
      page.locator('.agent-history-item', { hasText: '20261201_劳动仲裁时效如何计算' }),
    ).toBeVisible();
    expect(writes).toEqual([]);
    expect(await page.evaluate(() => localStorage.getItem('slp-agent-tasks'))).toContain(taskId);
    await expect(page.locator('.agent-history-item')).toHaveCount(1);
  });

  test('关联案件列表支持分页，翻页组件位于底部按钮左侧', async ({ page }) => {
    for (let index = 0; index < 12; index += 1) {
      await createCase(page, `关联分页-${index}`);
    }
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '智能检索' }).click();
    await page.locator('.agent-case-bind').click();

    const dialog = page.locator('.case-bind-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.case-bind-option').first()).toContainText('不关联案件');
    await expect(dialog.locator('.case-bind-page-size select')).toHaveValue('10');
    await expect(dialog.locator('.case-bind-page-size option')).toHaveText(['10', '20', '50']);
    await expect(dialog.locator('.case-bind-page-info')).toContainText('/');

    const paginationBox = await dialog.locator('.case-bind-pagination').boundingBox();
    const actionsBox = await dialog.locator('.dialog-actions').boundingBox();
    expect(paginationBox).not.toBeNull();
    expect(actionsBox).not.toBeNull();
    expect(paginationBox!.x + paginationBox!.width).toBeLessThan(actionsBox!.x);

    const next = dialog.locator('.case-bind-page-btn[aria-label="下一页"]');
    await expect(next).toBeEnabled();
    await next.click();
    const pageCases = dialog.locator('.case-bind-option').filter({ hasNotText: '不关联案件' });
    await expect(pageCases.first()).toBeVisible();
    await pageCases.first().locator('input').check();
    const picked = (await pageCases.first().locator('strong').textContent())?.trim() ?? '';
    await dialog.getByRole('button', { name: '确定关联' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.agent-case-bind')).toHaveAttribute('title', `当前：${picked}`);
  });

  test('未选案件时七个 Agent 工作区仍完整显示', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    for (const tool of ['智能检索', '法规检索', '案例检索', '文件起草', '文件修改', '材料分析', '法律咨询']) {
      await page.locator('.sidebar-v2-secondary-item', { hasText: tool }).click();
      await expect(page.locator('.agent-workspace')).toBeVisible();
      await expect(page.locator('.agent-card')).toHaveCount(2);
      await expect(page.locator('.agent-workspace-head h2')).toHaveText(tool);
      await expect(page.locator('.agent-param-grid')).toBeVisible();
      await expect(page.locator('#agent-history-title')).toHaveText('历史任务');
      await expect(page.locator('.agent-settings-btn')).toBeVisible();
    }
  });

  test('Agent 页面不再显示原专业工作台', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();

    await page.locator('.sidebar-v2-secondary-item', { hasText: '智能检索' }).click();
    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.search-panel')).toHaveCount(0);

    await page.locator('.sidebar-v2-secondary-item', { hasText: '文件起草' }).click();
    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.litigation-panel')).toHaveCount(0);

    await page.locator('.sidebar-v2-secondary-item', { hasText: '文件修改' }).click();
    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.contract-module')).toHaveCount(0);

    await page.locator('.sidebar-v2-secondary-item', { hasText: '材料分析' }).click();
    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.research-panel')).toHaveCount(0);

    await page.locator('.sidebar-v2-secondary-item', { hasText: '法律咨询' }).click();
    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.consultations-main')).toHaveCount(0);
  });
});

test.describe('期限中心闭环', () => {
  test('能创建期限并在列表看到', async ({ page }) => {
    const { id: caseId } = await createCase(page, '期限闭环验收');
    const title = `E2E 举证期限-${Date.now()}`;

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click(); // 工具域
    await page.locator('.sidebar-v2-secondary-item', { hasText: '期限中心' }).click();
    await expect(page.locator('.deadlines-main')).toBeVisible();

    await page.locator('button', { hasText: '创建期限' }).click();
    await expect(page.locator('.modal-overlay')).toBeVisible();

    await page.locator('.modal select').selectOption(caseId);
    await page.locator('.modal input[type="text"]').fill(title);
    await page.locator('.modal input[type="date"]').fill('2099-05-05');
    await page.locator('.modal-actions button', { hasText: '创建' }).click();

    await expect(page.locator('.modal-overlay')).toHaveCount(0);
    await expect(
      page.locator('.deadlines-item', { hasText: title }).first(),
    ).toBeVisible();

    // 后端确实落库
    const listed = await page.request.get(`/api/cases/${caseId}/deadlines`);
    expect(listed.ok()).toBeTruthy();
    const rows = await listed.json();
    expect(rows.filter((row: { title: string }) => row.title === title).length).toBe(1);
  });
});
