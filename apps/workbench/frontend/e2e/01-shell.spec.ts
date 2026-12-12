/** 外壳回归：双层侧栏唯一、无嵌套、无旧侧栏 */

import { test, expect } from '@playwright/test';

test.describe('应用外壳', () => {
  test('只存在一套 AppShell；二级栏按页面需要显示', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-shell')).toHaveCount(1);
    await expect(page.locator('.sidebar-v2')).toHaveCount(1);
    await expect(page.locator('.sidebar-v2-primary')).toHaveCount(1);
    // 概览为单入口页面，不显示第二列
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);

    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(1);
  });

  test('旧版深色侧栏已不再出现', async ({ page }) => {
    await page.goto('/');
    // 旧 Sidebar 组件根节点是 .sidebar（非 .sidebar-v2）
    await expect(page.locator('aside.sidebar')).toHaveCount(0);
  });

  test('一级栏 6 个域，帮助/设置固定在底部，二级栏随视图切换', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sidebar-v2-nav .sidebar-v2-nav-item')).toHaveCount(6);
    await expect(page.locator('.sidebar-v2-footer .sidebar-v2-nav-item')).toHaveCount(2);
    await expect(page.locator('.sidebar-v2-footer .sidebar-v2-nav-item').nth(0)).toHaveAttribute('data-label', '帮助');
    await expect(page.locator('.sidebar-v2-footer .sidebar-v2-nav-item').nth(1)).toHaveAttribute('data-label', '设置');

    // 概览、文件为单入口页面：不渲染第二列
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);

    // 切到「工具」域：模型 / MCP / SKILL 排在模板库等功能之前
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await expect(page.locator('.sidebar-v2-secondary-item')).toHaveCount(8);
    await expect(page.locator('.sidebar-v2-secondary-item').nth(0)).toHaveText('模型');
    await expect(page.locator('.sidebar-v2-secondary-item').nth(1)).toHaveText('MCP');
    await expect(page.locator('.sidebar-v2-secondary-item').nth(2)).toHaveText('SKILL');
  });

  test('展开后两列宽度贴合图标与标题，不过宽', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-expand').click();
    await expect(page.locator('.sidebar-v2-primary')).toHaveClass(/expanded/);
    await expect(page.locator('.sidebar-v2-nav-label').first()).toBeVisible();

    const primary = await page.locator('.sidebar-v2-primary').boundingBox();
    expect(primary).not.toBeNull();
    expect(primary!.width).toBeLessThanOrEqual(140);

    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    const secondary = await page.locator('.sidebar-v2-secondary').boundingBox();
    expect(secondary).not.toBeNull();
    expect(secondary!.width).toBeLessThanOrEqual(180);
    await expect(
      page.locator('.sidebar-v2-secondary-item', { hasText: '法律咨询' }),
    ).toBeVisible();
  });

  test('二级菜单每个功能项标题前都有图标', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click();
    await expect(page.locator('.sidebar-v2-secondary-item')).toHaveCount(8);
    await expect(page.locator('.sidebar-v2-secondary-icon')).toHaveCount(8);
    await expect(page.locator('.sidebar-v2-secondary-icon svg')).toHaveCount(8);

    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await expect(page.locator('.sidebar-v2-secondary-item')).toHaveCount(8);
    await expect(page.locator('.sidebar-v2-secondary-icon')).toHaveCount(8);
  });

  test('左上角应用图标点击回到概览', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="工具"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(1);

    await page.getByRole('button', { name: '返回概览' }).click();
    await expect(page.locator('.home-overview')).toBeVisible();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);
  });

  test('未选案件时仍可进入 Agent 工作区', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="助手"]').click(); // 案件工具域
    await page.locator('.sidebar-v2-secondary-item', { hasText: '智能检索' }).click();
    await expect(page.locator('.agent-workspace')).toBeVisible();
    await expect(page.locator('.agent-workspace-head h2')).toHaveText('智能检索');
  });
});

test.describe('布局不重叠', () => {
  test('主内容区没有被侧栏覆盖', async ({ page }) => {
    await page.goto('/');
    const sidebar = await page.locator('.sidebar-v2').boundingBox();
    const main = await page.locator('.app-shell-main').boundingBox();
    expect(sidebar).not.toBeNull();
    expect(main).not.toBeNull();
    // 主内容左边界必须 >= 侧栏右边界（允许 1px 取整误差）
    expect(main!.x).toBeGreaterThanOrEqual(sidebar!.x + sidebar!.width - 1);
  });
});

test.describe('布局细节', () => {
  test('通知在顶栏，帮助/设置固定在左侧栏底部展开按钮上方', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.topbar-icon-action[aria-label="通知"]')).toHaveCount(1);
    await expect(page.locator('.topbar-icon-action[aria-label="帮助"]')).toHaveCount(0);
    await expect(page.locator('.topbar-icon-action[aria-label="设置"]')).toHaveCount(0);

    const create = await page.locator('.topbar-action', { hasText: '新建案件' }).boundingBox();
    const inbox = await page.locator('.topbar-icon-action[aria-label="通知"]').boundingBox();
    expect(create).not.toBeNull();
    expect(inbox).not.toBeNull();
    expect(inbox!.x).toBeGreaterThanOrEqual(create!.x + create!.width - 1);
    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    expect(
      Math.abs(inbox!.x + inbox!.width - (viewport!.width - 12)),
    ).toBeLessThanOrEqual(2);

    // 帮助在上、设置在下，都位于展开按钮上方
    const help = page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="帮助"]');
    const settings = page.locator('.sidebar-v2-footer .sidebar-v2-nav-item[data-label="设置"]');
    await expect(help).toHaveCount(1);
    await expect(settings).toHaveCount(1);
    const helpBox = await help.boundingBox();
    const settingsBox = await settings.boundingBox();
    const expandBox = await page.locator('.sidebar-v2-expand').boundingBox();
    expect(helpBox).not.toBeNull();
    expect(settingsBox).not.toBeNull();
    expect(expandBox).not.toBeNull();
    expect(helpBox!.y).toBeLessThan(settingsBox!.y);
    expect(settingsBox!.y + settingsBox!.height).toBeLessThanOrEqual(expandBox!.y + 1);
  });

  test('顶栏只在概览显示，进入其他模块后隐藏', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.topbar')).toHaveCount(1);
    await expect(page.locator('.topbar-quote')).toHaveCount(1);
    await expect(page.locator('.topbar-action', { hasText: '新建案件' })).toHaveCount(1);
    await expect(page.locator('.topbar-icon-action[aria-label="通知"]')).toHaveCount(1);

    await page.locator('.sidebar-v2-nav-item[data-label="文件"]').click();
    await expect(page.locator('.files-main')).toBeVisible();
    await expect(page.locator('.topbar')).toHaveCount(0);
    await expect(page.locator('.topbar-quote')).toHaveCount(0);
    await expect(page.locator('.topbar-action')).toHaveCount(0);
    await expect(page.locator('.topbar-icon-action[aria-label="通知"]')).toHaveCount(0);

    await page.getByRole('button', { name: '返回概览' }).click();
    await expect(page.locator('.home-overview')).toBeVisible();
    await expect(page.locator('.topbar')).toHaveCount(1);
  });

  test('右上角不显示日期时间与服务指示灯', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.topbar-clock')).toHaveCount(0);
    await expect(page.locator('.topbar-service-dot')).toHaveCount(0);
  });

  test('底部状态栏：左侧连接状态、中间四个服务灯、右侧更新按钮', async ({ page }) => {
    await page.goto('/');
    const bar = page.locator('.statusbar');
    await expect(bar).toBeVisible();
    await expect(bar.locator('.statusbar-conn')).toBeVisible();
    await expect(bar.locator('.statusbar-update')).toBeVisible();
    await expect(bar.locator('.statusbar-service')).toHaveCount(4);

    // 状态栏位于主界面最下方：底边与窗口底边重合
    const box = await bar.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(Math.round(box!.y + box!.height)).toBe(viewport!.height);
  });
});

test.describe('顶栏案件信息', () => {
  test('案号跟案件名同一行且不显示编号', async ({ page }) => {
    const name = `顶栏验收-${Date.now()}`;
    const created = await page.request.post('/api/cases', {
      data: { name, case_no: '2026-TOP-001' },
    });
    expect(created.ok()).toBeTruthy();
    const body = await created.json();

    await page.goto('/');
    await page.locator('.home-recent-open', { hasText: name }).first().click();

    const title = page.locator('.topbar-title');
    await expect(title).toContainText(name);
    await expect(title).toContainText('案号：2026-TOP-001');
    // 顶栏不再显示案件编号
    await expect(title).not.toContainText('编号：');

    // 同一行：标题、案号、编号的 y 坐标一致
    const centers = await title.locator('.topbar-title-text, .topbar-meta-item').evaluateAll(nodes =>
      nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return rect.top + rect.height / 2;
      }),
    );
    const spread = Math.max(...centers) - Math.min(...centers);
    expect(spread).toBeLessThanOrEqual(2);

    // 不再有独立的副标题行
    await expect(page.locator('.topbar-subtitle')).toHaveCount(0);

    await page.request.post(`/api/cases/${body.id}/archive`);
  });
});

test.describe('顶栏空状态', () => {
  test('未选案件时顶栏不显示「无案件选中」', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.topbar-title')).toHaveCount(0);
    await expect(page.locator('.topbar')).not.toContainText('无案件选中');
    await expect(page.locator('.topbar')).not.toContainText('案号：');
  });

  test('选中案件后才显示名称与案号', async ({ page }) => {
    const name = `顶栏空态-${Date.now()}`;
    const created = await page.request.post('/api/cases', {
      data: { name, case_no: '2026-EMPTY-01' },
    });
    const body = await created.json();

    await page.goto('/');
    await page.locator('.home-recent-open', { hasText: name }).first().click();

    await expect(page.locator('.topbar-title')).toContainText(name);
    await expect(page.locator('.topbar-title')).toContainText('案号：2026-EMPTY-01');

    await page.request.post(`/api/cases/${body.id}/archive`);
  });
});
