/** 首页常用功能：概览页直接输入，执行后进入对应功能页 */

import { test, expect, type Page } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

function card(page: Page, label: string) {
  return page.locator('.quick-action', { hasText: label }).first();
}

async function runQuick(page: Page, label: string, text: string) {
  const target = card(page, label);
  await target.locator('.quick-action-input').fill(text);
  await target.locator('.quick-action-run').click();
}

test.describe('常用功能', () => {
  test('概览页：五个入口纵向排列，执行按钮在输入框内', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.quick-action')).toHaveCount(5);
    for (const label of ['法律检索', '案例检索', '文书起草', '文件修改', '法律咨询']) {
      const item = card(page, label);
      await expect(item).toHaveCount(1);
      await expect(item.locator('.quick-action-input')).toBeVisible();
      await expect(item.locator('.quick-action-run')).toBeVisible();
    }
    // 五项从上到下排列，且没有第三行
    const tops = await page
      .locator('.quick-action')
      .evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(5);
    await expect(page.locator('.quick-action-footer')).toHaveCount(0);
    await expect(page.locator('.quick-action-input-row .quick-action-run')).toHaveCount(5);

    await expect(page.locator('.home-count-card')).toHaveCount(3);
    await expect(page.locator('.home-count-card span')).toHaveText([
      '待办事项',
      '进行中任务',
      '待审核成果',
    ]);
    await expect(page.locator('.topbar-quote')).toContainText('——');
    const quoteBox = await page.locator('.topbar-quote').boundingBox();
    const createBox = await page
      .locator('.topbar-action', { hasText: '新建案件' })
      .boundingBox();
    expect(quoteBox).not.toBeNull();
    expect(createBox).not.toBeNull();
    expect(quoteBox!.x + quoteBox!.width).toBeLessThanOrEqual(createBox!.x);
    await expect(page.locator('.home-overview')).not.toContainText('解析失败材料');
    await expect(page.locator('.home-overview')).not.toContainText('进行中咨询');
  });

  test('法律检索：输入后直接进入知识库并带检索词', async ({ page }) => {
    await page.goto('/');
    await runQuick(page, '法律检索', '试用期解除劳动合同');

    await expect(page.locator('.knowledge-main')).toBeVisible();
    await expect(page.locator('.knowledge-search input')).toHaveValue('试用期解除劳动合同');
  });

  test('文书起草：不绑定案件时直接进入选案页', async ({ page }) => {
    await page.goto('/');
    await runQuick(page, '文书起草', '劳动合同纠纷起诉状');
    await expect(page.locator('.module-entry')).toBeVisible();
  });

  test('绑定案件后：进入对应功能并带入标题', async ({ page }) => {
    const { name } = await createCase(page, '快捷入口案件');
    await page.goto('/');

    await page.getByLabel('绑定案件（可选）').selectOption({ label: name });
    await runQuick(page, '文书起草', '劳动合同纠纷起诉状');

    await expect(page.locator('.case-context-bar')).toContainText(name);
    await expect(page.locator('input[placeholder^="标题（默认：文书类型名）"]')).toHaveValue(
      '劳动合同纠纷起诉状',
    );
  });

  test('法律咨询：输入后进入咨询页、预填并可创建', async ({ page }) => {
    const title = `员工拒签劳动合同-${Date.now()}`;
    await page.goto('/');
    await runQuick(page, '法律咨询', title);

    await expect(page.locator('.consultations-main')).toBeVisible();
    await expect(page.locator('.consultation-create input').first()).toHaveValue(title);

    await page.locator('.consultation-create button', { hasText: '创建咨询' }).click();
    await expect(page.locator('.consultation-card', { hasText: title })).toBeVisible();
  });

  test('文件修改：不绑定案件也可进入', async ({ page }) => {
    await page.goto('/');
    await runQuick(page, '文件修改', '违约责任与解除条件');
    await expect(page.locator('.module-entry')).toBeVisible();
  });
});
