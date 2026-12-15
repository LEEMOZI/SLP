/** 首页统计卡：红绿橙三色、前 3 项预览、查看全部与案件选中后的格言显隐 */

import { test, expect } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

test.describe('首页统计卡', () => {
  test('三张卡片使用红绿橙语义色并可进入事项明细', async ({ page }) => {
    await page.goto('/');
    const cards = page.locator('.home-count-card');
    await expect(cards).toHaveCount(3);
    await expect(cards.nth(0)).toHaveClass(/tone-todo/);
    await expect(cards.nth(1)).toHaveClass(/tone-active/);
    await expect(cards.nth(2)).toHaveClass(/tone-review/);

    await expect(cards.nth(0).locator('.home-count-link')).toContainText('查看全部');
    await cards.nth(0).locator('.home-count-link').click();

    await expect(page.locator('.stat-detail-main')).toBeVisible();
    await expect(page.locator('.page-heading')).toContainText('事项明细');
    await expect(page.locator('.stat-detail-tab')).toHaveCount(3);

    await page.locator('.stat-detail-tab', { hasText: '待审核成果' }).click();
    await expect(page.locator('.stat-detail-tab', { hasText: '待审核成果' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await expect(page.locator('.stat-detail-tip')).toContainText('确认前先核对');
  });
});

test.describe('最近案件', () => {
  test('三列网格、序号与更多入口', async ({ page }) => {
    for (let index = 0; index < 4; index += 1) {
      await createCase(page, `最近案件-${index}`);
    }
    await page.goto('/');

    const cards = page.locator('.home-recent-card');
    await expect(cards.first()).toBeVisible();
    const count = await cards.count();
    expect(count).toBeGreaterThanOrEqual(4);
    expect(count).toBeLessThanOrEqual(9);

    const indices = await page.locator('.home-recent-index').allTextContents();
    expect(indices[0]).toBe('01');
    expect(indices.every(value => /^\d{2}$/.test(value))).toBeTruthy();

    const boxes = await cards.evaluateAll(nodes =>
      nodes.slice(0, 4).map(node => {
        const rect = node.getBoundingClientRect();
        return { top: Math.round(rect.top), left: Math.round(rect.left) };
      }),
    );
    expect(boxes[0].top).toBe(boxes[1].top);
    expect(boxes[1].top).toBe(boxes[2].top);
    expect(boxes[3].top).toBeGreaterThan(boxes[0].top);

    await page.locator('.home-recent-more').click();
    await expect(page.locator('.case-panel')).toBeVisible();
    await expect(
      page.locator('.sidebar-v2-secondary-item.active', { hasText: '案件管理' }),
    ).toBeVisible();
  });

  test('可从首页或案件管理置顶，也可取消置顶', async ({ page }) => {
    const { name } = await createCase(page, '置顶案件验收');
    await page.goto('/');

    const card = page.locator('.home-recent-card', { hasText: name }).first();
    await expect(card).toBeVisible();
    await card.locator('.home-case-pin').click();

    const pinned = page.locator('.home-pinned-chip', { hasText: name });
    await expect(pinned).toBeVisible();
    await expect(pinned.locator('.home-pinned-label')).toHaveCount(0);
    await expect(pinned.locator('.home-pinned-mark svg')).toBeVisible();
    await expect(pinned.locator('.home-case-pin')).toBeVisible();
    await expect(page.locator('.home-recent-card', { hasText: name })).toHaveCount(0);

    await pinned.locator('.home-case-pin').click();
    await expect(page.locator('.home-pinned-chip', { hasText: name })).toHaveCount(0);
    await expect(page.locator('.home-recent-card', { hasText: name })).toBeVisible();

    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    const row = page.locator('.case-list-row', { hasText: name }).first();
    await expect(row).toBeVisible();
    await row.locator('.case-pin-btn').click();
    await expect(row.locator('.case-pin-btn')).toHaveClass(/active/);

    await page.locator('.window-tab', { hasText: '概览' }).click();
    await expect(page.locator('.home-pinned-chip', { hasText: name })).toBeVisible();
  });
});

test.describe('窗口标签栏', () => {
  test('首页显示标签栏，打开案件后激活我的案件标签', async ({ page }) => {
    const name = `标签验收-${Date.now()}`;
    const created = await page.request.post('/api/cases', { data: { name } });
    const body = await created.json();

    await page.goto('/');
    await expect(page.locator('.window-tabs')).toHaveCount(1);
    await expect(page.locator('.window-tab.active')).toContainText('概览');

    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await expect(page.locator('.window-tab.active')).toContainText('我的案件');
    await expect(page.locator('.case-list-item', { hasText: name })).toBeVisible();

    await page.request.post(`/api/cases/${body.id}/archive`);
  });
});
