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

  test('一级栏 6 个域，通知/用量/帮助/设置固定在底部，二级栏随视图切换', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sidebar-v2-nav .sidebar-v2-nav-item')).toHaveCount(6);
    await expect(page.locator('.sidebar-v2-footer .sidebar-v2-nav-item')).toHaveCount(4);
    await expect(page.locator('.sidebar-v2-footer .sidebar-v2-nav-item').nth(0)).toHaveAttribute('data-label', '通知');
    await expect(page.locator('.sidebar-v2-footer .sidebar-v2-nav-item').nth(1)).toHaveAttribute('data-label', '用量');
    await expect(page.locator('.sidebar-v2-footer .sidebar-v2-nav-item').nth(2)).toHaveAttribute('data-label', '帮助');
    await expect(page.locator('.sidebar-v2-footer .sidebar-v2-nav-item').nth(3)).toHaveAttribute('data-label', '设置');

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
    expect(secondary!.width).toBeLessThanOrEqual(200);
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

  test('去掉左上角 APP 图标，顶栏横跨侧栏上方', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('SLP');
    await expect(page.locator('.sidebar-v2-brand')).toHaveCount(0);
    await expect(page.locator('.sidebar-v2-logo')).toHaveCount(0);

    const tabs = await page.locator('.window-tabs').boundingBox();
    const primary = await page.locator('.sidebar-v2-primary').boundingBox();
    const viewport = page.viewportSize();
    expect(tabs).not.toBeNull();
    expect(primary).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(Math.abs(tabs!.x)).toBeLessThanOrEqual(1);
    expect(Math.round(tabs!.width)).toBe(viewport!.width);
    expect(primary!.y).toBeGreaterThanOrEqual(tabs!.y + tabs!.height - 1);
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
  test('通知/用量/帮助/设置固定在左侧栏底部，用量在帮助上方', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.topbar-action')).toHaveCount(0);
    await expect(page.locator('.topbar-icon-action')).toHaveCount(0);

    const footer = page.locator('.sidebar-v2-footer .sidebar-v2-nav-item');
    await expect(footer).toHaveCount(4);
    await expect(footer.nth(0)).toHaveAttribute('data-label', '通知');
    await expect(footer.nth(1)).toHaveAttribute('data-label', '用量');
    await expect(footer.nth(2)).toHaveAttribute('data-label', '帮助');
    await expect(footer.nth(3)).toHaveAttribute('data-label', '设置');

    const boxes = await footer.evaluateAll(nodes =>
      nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom };
      }),
    );
    expect(boxes[0].top).toBeLessThan(boxes[1].top);
    expect(boxes[1].top).toBeLessThan(boxes[2].top);
    expect(boxes[2].top).toBeLessThan(boxes[3].top);
    const expandBox = await page.locator('.sidebar-v2-expand').boundingBox();
    expect(expandBox).not.toBeNull();
    expect(boxes[3].bottom).toBeLessThanOrEqual(expandBox!.y + 1);
  });

  test('顶部为窗口标签栏，打开页面新增标签并可关闭返回', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.window-tabs')).toHaveCount(1);
    await expect(page.locator('.topbar-quote')).toHaveCount(0);
    await expect(page.locator('.topbar-action')).toHaveCount(0);
    await expect(page.locator('.window-tab')).toHaveCount(1);
    await expect(page.locator('.window-tab.active')).toContainText('概览');

    await page.locator('.sidebar-v2-nav-item[data-label="文件"]').click();
    await expect(page.locator('.files-main')).toBeVisible();
    await expect(page.locator('.window-tab')).toHaveCount(2);
    await expect(page.locator('.window-tab.active')).toContainText('文件');

    await page.locator('.window-tab.active .window-tab-close').click();
    await expect(page.locator('.window-tab')).toHaveCount(1);
    await expect(page.locator('.window-tab.active')).toContainText('概览');
    await expect(page.locator('.home-overview')).toBeVisible();
  });

  test('标签栏 + 按钮紧跟标签页，点击新增概览标签页', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.window-tab')).toHaveCount(1);
    await expect(page.locator('.window-tab-add')).toBeVisible();

    const firstTab = await page.locator('.window-tab').last().boundingBox();
    const addButton = await page.locator('.window-tab-add').boundingBox();
    expect(firstTab).not.toBeNull();
    expect(addButton).not.toBeNull();
    expect(addButton!.x).toBeGreaterThan(firstTab!.x + firstTab!.width - 1);

    await page.locator('.window-tab-add').click();
    await expect(page.locator('.window-tab')).toHaveCount(2);
    await expect(page.locator('.window-tab.active')).toContainText('概览');
    await expect(page.locator('.home-overview')).toBeVisible();

    await page.locator('.window-tab.active .window-tab-close').click();
    await expect(page.locator('.window-tab')).toHaveCount(1);
    await expect(page.locator('.window-tab.active')).toContainText('概览');
    await expect(page.locator('.home-overview')).toBeVisible();
  });

  test('顶栏旧日期时间与服务指示灯已移除', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.topbar')).toHaveCount(0);
    await expect(page.locator('.topbar-clock')).toHaveCount(0);
    await expect(page.locator('.topbar-service-dot')).toHaveCount(0);
  });

  test('底部状态栏：左侧连接状态、中间四个服务灯、右侧主题按钮', async ({ page }) => {
    await page.goto('/');
    const bar = page.locator('.statusbar');
    await expect(bar).toBeVisible();
    await expect(bar.locator('.statusbar-conn')).toBeVisible();
    await expect(bar.locator('.statusbar-theme')).toBeVisible();
    await expect(bar.locator('.statusbar-update')).toHaveCount(0);
    await expect(bar.locator('.statusbar-service')).toHaveCount(4);

    // 状态栏位于主界面最下方：底边与窗口底边重合
    const box = await bar.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(Math.round(box!.y + box!.height)).toBe(viewport!.height);
  });

  test('主题按钮支持亮色、暗色和跟随系统切换', async ({ page }) => {
    await page.goto('/');
    const button = page.locator('.statusbar-theme');
    await button.click();
    await expect(page.locator('.statusbar-theme-menu')).toBeVisible();
    await expect(page.locator('.statusbar-theme-option')).toHaveCount(3);
    await expect(page.locator('.statusbar-theme-option', { hasText: '亮色' })).toBeVisible();
    await expect(page.locator('.statusbar-theme-option', { hasText: '暗色' })).toBeVisible();
    await expect(page.locator('.statusbar-theme-option', { hasText: '系统' })).toBeVisible();

    await page.locator('.statusbar-theme-option', { hasText: '暗色' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme-mode', 'dark');
    await expect(page.locator('.statusbar-theme-menu')).toHaveCount(0);

    await button.click();
    await page.locator('.statusbar-theme-option', { hasText: '亮色' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    await button.click();
    await page.locator('.statusbar-theme-option', { hasText: '系统' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme-mode', 'system');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
});

test.describe('窗口标签页', () => {
  test('打开案件后新增「我的案件」标签并可关闭返回概览', async ({ page }) => {
    const name = `标签页验收-${Date.now()}`;
    const created = await page.request.post('/api/cases', {
      data: { name, case_no: '2026-TAB-001' },
    });
    expect(created.ok()).toBeTruthy();
    const body = await created.json();

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();

    await expect(page.locator('.window-tab.active')).toContainText('我的案件');
    await expect(page.locator('.case-list-item', { hasText: name })).toBeVisible();

    await page.locator('.window-tab.active .window-tab-close').click();
    await expect(page.locator('.window-tab.active')).toContainText('概览');
    await expect(page.locator('.home-overview')).toBeVisible();

    await page.request.post(`/api/cases/${body.id}/archive`);
  });

  test('标签标题前显示对应图标', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="文件"]').click();
    await expect(page.locator('.window-tab.active .window-tab-icon svg')).toHaveCount(1);
  });
});
