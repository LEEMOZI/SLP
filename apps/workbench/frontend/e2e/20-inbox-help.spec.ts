/** 消息中心与帮助：图标悬浮提示、界面卡片 */

import { test, expect } from '@playwright/test';

test.describe('侧栏悬浮提示', () => {
  test('图标带即时提示文本', async ({ page }) => {
    await page.goto('/');
    const labels = await page
      .locator('.sidebar-v2-nav-item')
      .evaluateAll(nodes => nodes.map(node => node.getAttribute('data-label')));
    expect(labels).toEqual(['概览', '案件', '客户', '文件', '案件工具', '高级工具', '管理', '消息中心', '帮助', '设置']);

    // 悬停后提示层可见（::after 由 data-label 生成）
    const first = page.locator('.sidebar-v2-nav-item').first();
    await first.hover();
    // 等待过渡完成，避免读到中间值
    await expect
      .poll(async () => Number(await first.evaluate(node => getComputedStyle(node, '::after').opacity)))
      .toBeGreaterThan(0.5);
  });
});

test.describe('消息中心', () => {
  test('事项卡片支持重要标记与状态切换', async ({ page }) => {
    const title = `更新提醒-${Date.now()}`;
    const created = await page.request.post('/api/inbox/items', {
      data: { kind: 'update', title, body: '发现新版本，可前往设置更新' },
    });
    expect(created.ok()).toBeTruthy();

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="消息中心"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);

    const item = page.locator('.inbox-item', { hasText: title });
    await expect(item).toBeVisible();
    await expect(item.locator('.inbox-kind')).toHaveText('更新');

    // 重要标记
    const priority = item.locator('.inbox-chip').first();
    if (!(await item.evaluate(node => node.classList.contains('important')))) {
      await priority.click();
    }
    await expect(item).toHaveClass(/important/);

    // 状态：在办 → 已完成
    await item.locator('.inbox-status', { hasText: '在办' }).click();
    await expect(item.locator('.inbox-status', { hasText: '在办' })).toHaveClass(/active/);

    await item.locator('.inbox-status', { hasText: '已完成' }).click();
    await expect(item).toHaveClass(/done/);
  });

  test('全部已读接口生效并反映到未读数', async ({ page }) => {
    await page.request.post('/api/inbox/items', {
      data: { kind: 'manual', title: `待读-${Date.now()}` },
    });

    // 后端语义：先有未读，read-all 后归零
    const before = await (await page.request.get('/api/inbox/unread-count')).json();
    expect(before.count).toBeGreaterThan(0);

    await page.request.post('/api/inbox/read-all');
    const after = await (await page.request.get('/api/inbox/unread-count')).json();
    expect(after.count).toBe(0);

    // 界面：进入后未读徽标不再显示
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="消息中心"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);
    await expect(page.locator('.inbox-unread-badge')).toHaveCount(0);
  });
});

test.describe('帮助', () => {
  test('展示推荐流程与常见问题，不再有快捷键', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="帮助"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);

    await expect(page.locator('.help-main')).toBeVisible();
    await expect(page.locator('.help-flow li')).toHaveCount(5);
    await expect(page.locator('.help-faq div')).toHaveCount(4);

    // 使用咨询在右侧，并自动撑满右侧可用高度
    const left = await page.locator('.help-left').boundingBox();
    const consult = await page.locator('.help-consult-card').boundingBox();
    expect(left).not.toBeNull();
    expect(consult).not.toBeNull();
    expect(consult!.x).toBeGreaterThanOrEqual(left!.x + left!.width - 1);
    expect(consult!.height).toBeGreaterThanOrEqual(left!.height - 2);
    // 快捷键区块已移除
    await expect(page.locator('.help-shortcuts')).toHaveCount(0);
  });

  test('使用咨询：可选模型并显示回答', async ({ page }) => {
    await page.route('**/api/help/chat', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          answer: '请在设置 → 模型配置中确认服务地址与模型名。',
          mode: '云端模型',
          model: 'gpt-4o-mini',
        }),
      }),
    );

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="帮助"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);

    await expect(page.locator('.help-mode')).toHaveCount(2);
    await page.locator('.help-mode', { hasText: '云端模型' }).click();
    await page.locator('.help-consult-input').fill('模型怎么配置？');
    await page.locator('.help-consult button', { hasText: '发送' }).click();

    await expect(page.locator('.help-answer-text')).toContainText('模型配置');
    await expect(page.locator('.help-answer-meta')).toContainText('云端模型');
  });
});
