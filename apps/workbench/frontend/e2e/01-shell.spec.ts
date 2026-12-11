/** 外壳回归：双层侧栏唯一、无嵌套、无旧侧栏 */

import { test, expect } from '@playwright/test';

test.describe('应用外壳', () => {
  test('只存在一套 AppShell 与一套双层侧栏', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-shell')).toHaveCount(1);
    await expect(page.locator('.sidebar-v2')).toHaveCount(1);
    await expect(page.locator('.sidebar-v2-primary')).toHaveCount(1);
    await expect(page.locator('.sidebar-v2-secondary')).toHaveCount(1);
  });

  test('旧版深色侧栏已不再出现', async ({ page }) => {
    await page.goto('/');
    // 旧 Sidebar 组件根节点是 .sidebar（非 .sidebar-v2）
    await expect(page.locator('aside.sidebar')).toHaveCount(0);
  });

  test('一级栏 6 个域、二级栏随当前视图切换', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.sidebar-v2-nav-item')).toHaveCount(6);

    // 概览域：二级栏只有「概览」
    await expect(page.locator('.sidebar-v2-secondary-item')).toHaveCount(1);

    // 切到「管理」域：二级栏应有 5 个条目
    await page.locator('.sidebar-v2-nav-item[title="管理"]').click();
    await expect(page.locator('.sidebar-v2-secondary-item')).toHaveCount(5);
  });

  test('未选案件时案件工具仍可进入，并给出选案引导', async ({ page }) => {
    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[title="案件工具"]').click(); // 案件工具域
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
