/** 通知与帮助：图标悬浮提示、界面卡片 */

import { test, expect } from '@playwright/test';

test.describe('侧栏悬浮提示', () => {
  test('图标带即时提示文本', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sidebar-v2-nav-item')).toHaveCount(10);
    const labels = await page
      .locator('.sidebar-v2-nav-item')
      .evaluateAll(nodes => nodes.map(node => node.getAttribute('data-label')));
    expect(labels).toEqual(['概览', '案件', '助手', '工具', '文件', '联系人', '通知', '用量', '帮助', '设置']);

    // 悬停后提示层可见（::after 由 data-label 生成）
    const first = page.locator('.sidebar-v2-nav-item').first();
    await first.hover();
    // 等待过渡完成，避免读到中间值
    await expect
      .poll(async () => Number(await first.evaluate(node => getComputedStyle(node, '::after').opacity)))
      .toBeGreaterThan(0.5);
  });
});

test.describe('通知', () => {
  test('事项卡片支持重要标记与状态切换', async ({ page }) => {
    const title = `更新提醒-${Date.now()}`;
    const created = await page.request.post('/api/inbox/items', {
      data: { kind: 'update', title, body: '发现新版本，可前往设置更新' },
    });
    expect(created.ok()).toBeTruthy();

    await page.goto('/');
    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="通知"]').click();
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
    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="通知"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);
    await expect(page.locator('.inbox-unread-badge')).toHaveCount(0);
  });
});

test.describe('帮助', () => {
  test('展示推荐流程与常见问题，不再有快捷键', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="帮助"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);

    await expect(page.locator('.help-main')).toBeVisible();
    await expect(page.locator('.help-flow li')).toHaveCount(5);
    await expect(page.locator('.help-faq-item')).toHaveCount(4);
    await expect(page.locator('.help-faq-index')).toHaveText(['1', '2', '3', '4']);

    // 使用咨询与左侧两卡总高度保持一致
    const left = await page.locator('.help-left').boundingBox();
    const consult = await page.locator('.help-consult-card').boundingBox();
    expect(left).not.toBeNull();
    expect(consult).not.toBeNull();
    expect(consult!.x).toBeGreaterThanOrEqual(left!.x + left!.width - 1);
    expect(Math.abs(consult!.height - left!.height)).toBeLessThanOrEqual(2);
    // 快捷键区块已移除
    await expect(page.locator('.help-shortcuts')).toHaveCount(0);
  });

  test('帮助页列表内容单行截断，卡片随窗口铺满', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="帮助"]').click();

    const mainBox = await page.locator('.help-main').boundingBox();
    const contentBox = await page.locator('.app-shell-content').boundingBox();
    expect(mainBox).not.toBeNull();
    expect(contentBox).not.toBeNull();
    expect(mainBox!.width).toBeGreaterThan(1100);
    expect(mainBox!.width).toBeGreaterThanOrEqual(contentBox!.width - 60);

    const flowDesc = page.locator('.help-flow-desc').first();
    await expect(flowDesc).toHaveCSS('white-space', 'nowrap');
    await expect(flowDesc).toHaveCSS('text-overflow', 'ellipsis');
    const faqAnswer = page.locator('.help-faq dd').first();
    await expect(faqAnswer).toHaveCSS('white-space', 'nowrap');
    await expect(faqAnswer).toHaveCSS('text-overflow', 'ellipsis');
  });

  test('推荐流程与常见问题的更多窗口可展开', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="帮助"]').click();

    await page
      .locator('.help-section-head', { hasText: '推荐流程' })
      .getByRole('button', { name: '更多' })
      .click();
    const flowDialog = page.getByRole('dialog', { name: '全部推荐流程' });
    await expect(flowDialog).toBeVisible();
    await expect(flowDialog.locator('.help-info-item')).toHaveCount(5);
    await flowDialog.locator('.help-info-item summary').first().click();
    await expect(flowDialog.locator('.help-info-content').first()).toContainText('新建案件');
    await flowDialog.getByRole('button', { name: '关闭' }).click();
    await expect(flowDialog).toHaveCount(0);

    await page
      .locator('.help-section-head', { hasText: '常见问题' })
      .getByRole('button', { name: '更多' })
      .click();
    const faqDialog = page.getByRole('dialog', { name: '全部常见问题' });
    await expect(faqDialog).toBeVisible();
    await expect(faqDialog.locator('.help-info-item')).toHaveCount(4);
    await expect(faqDialog.locator('.help-info-index')).toHaveCount(4);
    await faqDialog.locator('.help-info-item summary').first().click();
    await expect(faqDialog.locator('.help-info-content').first()).toContainText('LM Studio');
    await faqDialog.getByRole('button', { name: '关闭' }).click();
  });

  test('近期咨询显示三条，更多窗口展示全部并可展开', async ({ page }) => {
    await page.addInitScript(() => {
      const now = Date.now();
      const items = Array.from({ length: 5 }, (_, index) => ({
        id: `h${index}`,
        question: `历史问题${index + 1}`,
        answer: `历史答复${index + 1}`,
        mode: 'local',
        model: 'qwen4-35b-a3b',
        createdAt: new Date(now - index * 60_000).toISOString(),
      }));
      localStorage.setItem('slp-help-history', JSON.stringify(items));
    });

    await page.goto('/');
    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="帮助"]').click();
    await expect(page.locator('.help-recent-item')).toHaveCount(3);
    await expect(page.locator('.help-recent-index')).toHaveText(['1', '2', '3']);
    await expect(page.locator('.help-recent-question').nth(0)).toHaveText('历史问题1');
    await expect(page.locator('.help-recent-question').first()).toHaveCSS('white-space', 'nowrap');
    await expect(page.locator('.help-recent-question').first()).toHaveCSS('text-overflow', 'ellipsis');
    await expect(page.locator('.help-recent-title')).toHaveCSS('font-size', '15px');
    await expect(page.locator('.help-recent-title svg')).toHaveCount(1);
    await expect(page.locator('.help-recent-item').first()).toHaveCSS('font-size', '14px');
    await expect(page.locator('.help-recent-question').first()).toHaveCSS('font-size', '14px');

    await page.locator('.help-recent-head').getByRole('button', { name: '更多' }).click();
    const dialog = page.getByRole('dialog', { name: '全部咨询记录' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.help-history-item')).toHaveCount(5);
    await expect(dialog.locator('.help-history-answer').first()).toContainText('历史答复1');
    await expect(dialog.locator('.help-history-stamp').first()).toContainText('提问时间');

    await dialog.locator('.help-history-summary').nth(1).click();
    await expect(dialog.locator('.help-history-answer')).toContainText('历史答复2');
    await dialog.getByRole('button', { name: '关闭' }).click();
  });

  test('使用咨询：模型下拉、独立会话、多轮问答与附件', async ({ page }) => {
    await page.route('**/api/settings/model/models*', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mode: 'cloud',
          models: ['gpt-4o-mini', 'gpt-4o'],
          configured: ['gpt-4o-mini'],
          ok: true,
          message: '连接正常',
        }),
      }),
    );

    const bodies: Array<{
      question: string;
      model?: string;
      history?: unknown[];
      attachments?: Array<{ name: string }>;
    }> = [];
    await page.route('**/api/help/chat', async route => {
      bodies.push(route.request().postDataJSON());
      await new Promise(resolve => setTimeout(resolve, 150));
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          answer: `第 ${bodies.length} 次回答`,
          mode: '云端模型',
          model: 'gpt-4o-mini',
        }),
      });
    });

    let uploadCount = 0;
    await page.route('**/api/help/attachments', route => {
      uploadCount += 1;
      const name = uploadCount === 1 ? 'note.txt' : 'extra.md';
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ name, size: 12, text: '附件正文' }),
      });
    });

    await page.goto('/');
    await page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="帮助"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);

    // 点击模型选项卡 → 下拉当前可用模型；页面不再显示模型名说明
    await page.locator('.help-mode', { hasText: '云端模型' }).click();
    const modelMenu = page.locator('.help-model-menu');
    await expect(modelMenu).toBeVisible();
    await expect(modelMenu.getByRole('option')).toHaveCount(2);
    await modelMenu.getByRole('option', { name: /gpt-4o-mini/ }).click();
    await expect(modelMenu).toHaveCount(0);
    await expect(page.locator('.help-consult-hint')).toHaveCount(0);

    // 页面输入区：回形针在输入框内左下角，发送箭头在右下角
    const composerBox = await page.locator('.help-composer').boundingBox();
    const attachBox = await page.locator('.help-consult-attach').boundingBox();
    const sendBox = await page.locator('.help-consult-send').boundingBox();
    expect(composerBox).not.toBeNull();
    expect(attachBox).not.toBeNull();
    expect(sendBox).not.toBeNull();
    const composerCenterX = composerBox!.x + composerBox!.width / 2;
    const composerCenterY = composerBox!.y + composerBox!.height / 2;
    expect(attachBox!.x).toBeGreaterThanOrEqual(composerBox!.x);
    expect(attachBox!.x + attachBox!.width).toBeLessThan(composerCenterX);
    expect(attachBox!.y).toBeGreaterThan(composerCenterY);
    expect(sendBox!.x).toBeGreaterThan(composerCenterX);
    expect(sendBox!.x + sendBox!.width).toBeLessThanOrEqual(composerBox!.x + composerBox!.width);
    expect(sendBox!.y).toBeGreaterThan(composerCenterY);
    await page.locator('.help-consult input[type="file"]').setInputFiles({
      name: 'note.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('附件正文'),
    });
    await expect(page.locator('.help-consult-file')).toContainText('note.txt');

    // 发送后立即打开独立会话窗口，先显示用户问题与思考中
    await page.locator('.help-consult-input').fill('模型怎么配置？');
    await page.locator('.help-consult-send').click();
    const dialog = page.locator('.help-chat-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.help-chat-message.user .help-chat-bubble')).toContainText('模型怎么配置？');
    await expect(dialog.locator('.help-chat-typing')).toBeVisible();
    await expect(dialog.locator('.help-chat-message.assistant .help-chat-bubble')).toContainText('第 1 次回答');
    await expect(dialog.locator('.help-chat-meta')).toContainText('云端模型');
    await expect(dialog.locator('.help-chat-file')).toContainText('note.txt');
    await expect(dialog.locator('.help-chat-hint')).toHaveCount(0);

    // 会话窗口内：回形针左下角，发送箭头右下角
    const chatComposer = await dialog.locator('.help-chat-composer-box').boundingBox();
    const chatAttach = await dialog.locator('.help-chat-icon-btn').boundingBox();
    const chatSend = await dialog.locator('.help-chat-send').boundingBox();
    expect(chatComposer).not.toBeNull();
    expect(chatAttach).not.toBeNull();
    expect(chatSend).not.toBeNull();
    const chatCenterX = chatComposer!.x + chatComposer!.width / 2;
    const chatCenterY = chatComposer!.y + chatComposer!.height / 2;
    expect(chatAttach!.x).toBeGreaterThanOrEqual(chatComposer!.x);
    expect(chatAttach!.x + chatAttach!.width).toBeLessThan(chatCenterX);
    expect(chatAttach!.y).toBeGreaterThan(chatCenterY);
    expect(chatSend!.x).toBeGreaterThan(chatCenterX);
    expect(chatSend!.x + chatSend!.width).toBeLessThanOrEqual(chatComposer!.x + chatComposer!.width);
    expect(chatSend!.y).toBeGreaterThan(chatCenterY);

    // 在会话内继续添加附件
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'extra.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# extra'),
    });
    await expect(dialog.locator('.help-chat-file').last()).toContainText('extra.md');

    // 连续追问，历史与附件随请求发送
    await dialog.locator('.help-chat-textarea').fill('再补充一个问题');
    await dialog.locator('.help-chat-send').click();
    await expect(
      dialog.locator('.help-chat-message.assistant .help-chat-bubble').last(),
    ).toContainText('第 2 次回答');
    await expect(dialog.locator('.help-chat-message.user')).toHaveCount(2);

    expect(bodies).toHaveLength(2);
    expect(bodies[0].model).toBe('gpt-4o-mini');
    expect(bodies[0].attachments?.[0]?.name).toBe('note.txt');
    expect(bodies[1].history?.length).toBeGreaterThanOrEqual(2);
    expect(bodies[1].attachments?.map(item => item.name)).toEqual(['note.txt', 'extra.md']);

    const stored = await page.evaluate(() =>
      JSON.parse(localStorage.getItem('slp-help-history') || '[]'),
    );
    expect(stored).toHaveLength(2);
    expect(stored[0].question).toBe('再补充一个问题');
    expect(stored[0].answer).toBe('第 2 次回答');

    await dialog.locator('.help-chat-head .icon-button').click();
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.help-recent-item')).toHaveCount(2);
  });
});
