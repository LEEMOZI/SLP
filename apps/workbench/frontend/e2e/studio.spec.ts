import { expect, test } from '@playwright/test';
import { archiveCreatedCases, createCase, openCaseDetail } from './helpers';

test.afterEach(async ({ page }, info) => { await archiveCreatedCases(page, info); });

test('任务状态仅完成时允许提示成功', async ({ page }) => {
  await page.goto('/');
  await page.route('**/api/tasks/check-*', route => {
    const status = route.request().url().split('check-').pop();
    return status === 'offline' ? route.abort() : route.fulfill({ json: { status } });
  });
  const outcomes = await page.evaluate(async () => {
    const path = '/src/api.ts';
    const { api } = await import(path);
    return Promise.all(['completed', 'partial', 'failed', 'cancelled', 'recovery_pending', 'offline']
      .map(status => api.waitForGeneration('check-' + status).then(() => true, () => false)));
  });
  expect(outcomes).toEqual([true, false, false, false, false, false]);
});

test('审查模板可以填表、筛选、重新打开', async ({ page }) => {
  const matter = await createCase(page, '审查模板');
  await openCaseDetail(page, matter.name);
  await page.getByText('打开审查表', { exact:true }).click();
  await page.getByLabel('套用字段模板').selectOption({ label: '诉讼证据目录' });
  await page.getByPlaceholder('表名，如：合同关键条款').fill('证据表');
  await page.getByText('新建审查表', { exact:true }).click();
  await page.getByPlaceholder('新增一行：材料或文档名称').fill('收据');
  await page.getByText('添加行',{exact:true}).click();
  const field = page.getByLabel('收据 · 原文摘录');
  await field.fill('款项已收');
  await field.blur();
  await expect(page.getByText(/全表 4 格待补/)).toBeVisible();
  await page.getByPlaceholder('搜索材料或字段内容').fill('发票');
  await expect(page.getByText('没有符合条件的材料')).toBeVisible();
  await page.getByPlaceholder('搜索材料或字段内容').clear();
  await page.getByLabel('仅看缺项').check();
  await expect(field).toHaveValue('款项已收');
  await openCaseDetail(page, matter.name);
  await page.getByText('打开审查表', { exact:true }).click();
  await expect(field).toHaveValue('款项已收');
});

test('工作台隔离：切换前绑定旧地址，重载后只看新服务', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const path = '/src/connection.ts?isolation';
    Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
    const a = await import(path);
    a.saveConnection({ mode:'remote', remoteBase:'http://a.local:8780', token:'one' });
    const first = a.apiBase();
    a.saveConnection({ mode:'remote', remoteBase:'http://b.local:8780', token:'two' });
    const b = await import(path + '2');
    const persisted = b.loadConnection();
    // 桌面端重载后，凭据由原生连接文件重新注入。
    b.saveConnection({ ...persisted, token:'two' });
    return [first, a.apiBase(), a.apiToken(), b.apiBase(), b.apiToken(), persisted.token];
  });
  expect(result).toEqual(['http://a.local:8780','http://a.local:8780','one','http://b.local:8780','two','']);
});

test('本案工具保留当前案件，跳转材料与合同审查', async ({ page }) => {
  const matter = await createCase(page, '采购合同履行争议');
  await openCaseDetail(page, matter.name);
  const nav = page.getByRole('navigation', { name: '本案工具' });
  await nav.getByText('本案材料').click();
  await expect(page.locator('.materials-panel')).toBeInViewport();
  await nav.getByText('合同审查').click();
  await expect(page.locator('.case-context-name')).toHaveText(matter.name);
  await expect(page.locator('.contract-module')).toBeVisible();
});
