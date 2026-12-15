/** 工具域：模型 / MCP / SKILL 独立页面与配置保存 */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase, openCaseDetail } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

async function openManage(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
}

test.describe('工具配置页', () => {
  test('工具二级栏前三项依次为模型、MCP、SKILL', async ({ page }) => {
    await openManage(page);
    const items = page.locator('.sidebar-v2-secondary-item');
    await expect(items.nth(0)).toHaveText('模型');
    await expect(items.nth(1)).toHaveText('MCP');
    await expect(items.nth(2)).toHaveText('SKILL');
    await expect(page.locator('.sidebar-v2-nav-item.active')).toHaveAttribute('data-label', '工具');
  });

  test('模板库内含文书模板与任务模板，任务中心位于审计日志上方', async ({ page }) => {
    await openManage(page);
    const items = page.locator('.sidebar-v2-secondary-item');
    await expect(page.locator('.sidebar-v2-secondary-heading')).toHaveCount(0);
    await expect(items).toHaveCount(8);
    await expect(items.nth(0)).toHaveText('模型');
    await expect(items.nth(1)).toHaveText('MCP');
    await expect(items.nth(2)).toHaveText('SKILL');
    await expect(items.nth(3)).toHaveText('模板库');
    await expect(items.nth(4)).toHaveText('知识库');
    await expect(items.nth(5)).toContainText('期限中心');
    await expect(items.nth(6)).toHaveText('任务中心');
    await expect(items.nth(7)).toHaveText('审计日志');

    await items.filter({ hasText: '模板库' }).click();
    await expect(page.locator('.template-library-main')).toBeVisible();
    await expect(page.locator('.template-library-block')).toHaveCount(2);
    await expect(
      page.locator('.template-library-block[aria-label="文书模板"] #templates-title'),
    ).toContainText('文书模板');
    await expect(
      page.locator('.template-library-block[aria-label="任务模板"] .task-templates-main h1'),
    ).toContainText('任务模板');
  });

  test('案件事实位于案件详情的时间线上方', async ({ page }) => {
    const { name } = await createCase(page, '事实表位置');
    await openCaseDetail(page, name);
    const facts = await page.locator('.fact-sheet-panel').boundingBox();
    const timeline = await page.locator('.timeline-panel').boundingBox();
    expect(facts).not.toBeNull();
    expect(timeline).not.toBeNull();
    expect(facts!.y + facts!.height).toBeLessThanOrEqual(timeline!.y + 1);
  });

  test('模型配置支持多个本地与云端模型', async ({ page }) => {
    await openManage(page);
    await page.locator('.sidebar-v2-secondary-item', { hasText: '模型' }).click();

    const card = page.locator('.model-settings');
    await expect(card).toBeVisible();
    await expect(card.locator('.model-profile-item').first()).toBeVisible();
    await expect(card.locator('.model-field')).toHaveCount(7);
    await expect(card.getByRole('button', { name: '＋ 本地模型' })).toBeVisible();
    await expect(card.getByRole('button', { name: '＋ 云端模型' })).toBeVisible();

    await card.getByRole('button', { name: '＋ 云端模型' }).click();
    await expect(card.locator('.model-editor-head')).toContainText('新增云端模型');
    await expect(card.locator('.model-field input').nth(1)).toHaveValue(/^https:\/\//);
  });

  test('MCP 可添加服务、测试连接并保存配置', async ({ page }) => {
    let savedBody: unknown = null;
    await page.route('**/api/settings/agents/mcp', async route => {
      if (route.request().method() === 'PUT') {
        savedBody = route.request().postDataJSON();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ servers: (savedBody as { servers: unknown[] }).servers }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ servers: [] }),
      });
    });
    await page.route('**/api/settings/agents/mcp/test', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, message: '启动命令可用' }),
      }),
    );

    await openManage(page);
    await page.locator('.sidebar-v2-secondary-item', { hasText: 'MCP' }).click();
    await expect(page.getByText('尚未添加 MCP')).toBeVisible();

    await page.getByRole('button', { name: '＋ 添加服务' }).click();
    await page.locator('.agent-field').filter({ hasText: '服务名称' }).locator('input').fill('本地检索服务');
    await page.locator('.agent-field').filter({ hasText: '启动命令' }).locator('input').fill('python3');
    await page.getByRole('button', { name: '测试连接' }).click();
    await expect(page.locator('.agent-result.ok')).toContainText('启动命令可用');

    await page.getByRole('button', { name: '保存配置' }).click();
    await expect.poll(() => savedBody).not.toBeNull();
    expect((savedBody as { servers: Array<{ name: string }> }).servers[0].name).toBe('本地检索服务');
  });

  test('SKILL 页展示内置技能与启用开关', async ({ page }) => {
    await openManage(page);
    await page.locator('.sidebar-v2-secondary-item', { hasText: 'SKILL' }).click();

    await expect(page.locator('.skill-card')).toHaveCount(3);
    await expect(page.locator('.skill-card').first()).toContainText('引用可核验');
    await expect(page.locator('.agent-switch input')).toHaveCount(3);
    await expect(page.getByRole('button', { name: '＋ 新建 SKILL' })).toBeVisible();
  });
});
