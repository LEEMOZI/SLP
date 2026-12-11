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

    await page.locator('.sidebar-v2-nav-item[data-label="管理"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(1);
  });

  test('旧版深色侧栏已不再出现', async ({ page }) => {
    await page.goto('/');
    // 旧 Sidebar 组件根节点是 .sidebar（非 .sidebar-v2）
    await expect(page.locator('aside.sidebar')).toHaveCount(0);
  });

  test('一级栏 9 个域（含文件/消息中心/帮助/设置）、二级栏随视图切换', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sidebar-v2-nav-item')).toHaveCount(9);

    // 概览、文件为单入口页面：不渲染第二列
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);

    // 切到「管理」域：二级栏应有 5 个条目（法律咨询已移至案件域）
    await page.locator('.sidebar-v2-nav-item[data-label="管理"]').click();
    await expect(page.locator('.sidebar-v2-secondary-item')).toHaveCount(5);
  });

  test('二级菜单每个功能项标题前都有图标', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="案件工具"]').click();
    await expect(page.locator('.sidebar-v2-secondary-item')).toHaveCount(8);
    await expect(page.locator('.sidebar-v2-secondary-icon')).toHaveCount(8);
    await expect(page.locator('.sidebar-v2-secondary-icon svg')).toHaveCount(8);

    await page.locator('.sidebar-v2-nav-item[data-label="管理"]').click();
    await expect(page.locator('.sidebar-v2-secondary-item')).toHaveCount(5);
    await expect(page.locator('.sidebar-v2-secondary-icon')).toHaveCount(5);
  });

  test('左上角应用图标点击回到概览', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="管理"]').click();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(1);

    await page.getByRole('button', { name: '返回概览' }).click();
    await expect(page.locator('.home-overview')).toBeVisible();
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(0);
  });

  test('未选案件时案件工具仍可进入，并给出选案引导', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="案件工具"]').click(); // 案件工具域
    await page.locator('.sidebar-v2-secondary-item', { hasText: '材料管理' }).click();
    // 不再禁用入口，而是渲染该模块自己的入口面板
    await expect(page.locator('.module-entry')).toBeVisible();
    await expect(page.locator('.module-entry-title')).toHaveText('材料管理');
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
  test('设置固定在左侧最底部', async ({ page }) => {
    await page.goto('/');
    const settings = page.locator('.sidebar-v2-nav-item[data-label="设置"]');
    await expect(settings).toHaveClass(/pinned/);

    const other = page.locator('.sidebar-v2-nav-item[data-label="概览"]');
    const settingsBox = await settings.boundingBox();
    const otherBox = await other.boundingBox();
    expect(settingsBox!.y).toBeGreaterThan(otherBox!.y);

    // 必须贴近图标栏底部（而不是仅仅排在最后）
    const railBox = await page.locator('.sidebar-v2-primary').boundingBox();
    expect(settingsBox!.y + settingsBox!.height).toBeGreaterThan(railBox!.y + railBox!.height - 30);
  });

  test('右上角显示日期、星期、时间，服务指示灯已移除', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.topbar-service-dot')).toHaveCount(0);

    const clock = page.locator('.topbar-clock');
    await expect(clock).toBeVisible();
    await expect(clock).toContainText(/\d{4}年\d{1,2}月\d{1,2}日/);
    await expect(clock).toContainText(/周[日一二三四五六]/);
    await expect(clock).toContainText(/\d{2}:\d{2}/);

    // 右上角不再有设置按钮
    await expect(page.locator('.topbar-action[title="设置"]')).toHaveCount(0);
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
    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await page.locator('.case-list-item', { hasText: name }).first().click();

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
    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await page.locator('.case-list-item', { hasText: name }).first().click();

    await expect(page.locator('.topbar-title')).toContainText(name);
    await expect(page.locator('.topbar-title')).toContainText('案号：2026-EMPTY-01');

    await page.request.post(`/api/cases/${body.id}/archive`);
  });
});
