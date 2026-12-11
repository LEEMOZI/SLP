/** 客户与联系人：左侧「客户」菜单 + 第二列分类 + 列表 + 详情 */

import { test, expect } from '@playwright/test';
import { createCase } from './helpers';

async function openClientCategory(page: import('@playwright/test').Page, label: string) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="客户"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: label }).click();
  await expect(page.locator('.clients-view')).toBeVisible();
}

test.describe('客户与联系人页', () => {
  test('从左侧客户菜单进入，按分类展示列表与详情，不是弹窗', async ({ page }) => {
    await openClientCategory(page, '人民法院');

    await expect(page.locator('.clients-panel-head h2')).toContainText('人民法院');
    await expect(page.locator('.dialog-backdrop')).toHaveCount(0);
    await expect(page.locator('.client-detail-panel')).toBeVisible();

    // 能自由切走
    await page.locator('.sidebar-v2-nav-item[data-label="案件"]').click();
    await expect(page.locator('.case-panel')).toBeVisible();
  });

  test('第三列选联系人，第四列显示详情并可添加联系人', async ({ page }) => {
    const name = `朝阳法院-${Date.now()}`;
    const created = await page.request.post('/api/clients', {
      data: {
        name,
        category: 'COURT',
        entity_type: 'ORGANIZATION',
        legal_code: '12110000000012345X',
        registered_address: '北京市朝阳区建国路甲1号',
        contact_person: '王法官',
        phone: '010-12345678',
        notes: '立案庭常用',
      },
    });
    expect(created.ok()).toBeTruthy();

    await openClientCategory(page, '人民法院');
    await page.locator('.clients-list-item', { hasText: name }).click();

    await expect(page.locator('.client-detail-head h1')).toHaveText(name);
    await expect(page.locator('.client-category-badge').filter({ hasText: '机构' })).toBeVisible();
    await expect(
      page.locator('.client-category-badge').filter({ hasText: '人民法院' }),
    ).toBeVisible();
    await expect(page.locator('.client-info-grid')).toContainText('统一社会组织机构代码');
    await expect(page.locator('.client-info-grid')).toContainText('12110000000012345X');
    await expect(page.locator('.client-info-grid')).toContainText('立案庭常用');

    await page.locator('.client-contact-form input').first().fill('李书记员');
    await page.locator('.client-contact-form input').nth(1).fill('书记员');
    await page.locator('.client-contact-form button', { hasText: '添加联系人' }).click();
    await expect(page.locator('.client-contact-card', { hasText: '李书记员' })).toBeVisible();
  });

  test('自然人与机构展示不同信息项', async ({ page }) => {
    const suffix = Date.now();
    const personName = `张律师-${suffix}`;
    const orgName = `示例公司-${suffix}`;
    await page.request.post('/api/clients', {
      data: {
        name: personName,
        category: 'WORK_CLIENT',
        entity_type: 'PERSON',
        id_number: '110101199001011234',
        employer: '示例律师事务所',
        phone: '13800000000',
        email: 'zhang@example.com',
        address: '北京市海淀区',
        notes: '自然人信息',
      },
    });
    await page.request.post('/api/clients', {
      data: {
        name: orgName,
        category: 'COURT',
        entity_type: 'ORGANIZATION',
        legal_code: '91110000MA00000000',
        registered_address: '北京市西城区',
        contact_person: '赵主任',
        phone: '010-88886666',
        email: 'court@example.com',
        address: '北京市西城区',
        notes: '机构信息',
      },
    });

    await openClientCategory(page, '工作客户');
    await page.locator('.clients-list-item', { hasText: personName }).click();
    await expect(page.locator('.client-info-grid')).toContainText('身份证号码');
    await expect(page.locator('.client-info-grid')).toContainText('110101199001011234');
    await expect(page.locator('.client-info-grid')).toContainText('工作单位');
    await expect(page.locator('.client-info-grid')).not.toContainText('统一社会组织机构代码');

    await page.locator('.sidebar-v2-secondary-item', { hasText: '人民法院' }).click();
    await page.locator('.clients-list-item', { hasText: orgName }).click();
    await expect(page.locator('.client-info-grid')).toContainText('统一社会组织机构代码');
    await expect(page.locator('.client-info-grid')).toContainText('91110000MA00000000');
    await expect(page.locator('.client-info-grid')).toContainText('住所地');
    await expect(page.locator('.client-info-grid')).not.toContainText('身份证号码');
  });

  test('关联案件：从案件列表勾选并展示', async ({ page }) => {
    const { name: caseName } = await createCase(page, '客户关联案件');
    const clientName = `关联客户-${Date.now()}`;
    const created = await page.request.post('/api/clients', {
      data: {
        name: clientName,
        category: 'WORK_CLIENT',
        entity_type: 'ORGANIZATION',
      },
    });
    expect(created.ok()).toBeTruthy();

    await openClientCategory(page, '工作客户');
    await page.locator('.clients-list-item', { hasText: clientName }).click();
    await page.locator('.client-related-head button', { hasText: '选择案件' }).click();

    const option = page.locator('.client-case-option', { hasText: caseName });
    await expect(option).toBeVisible();
    await option.locator('input').check();
    await page.locator('.client-case-dialog button', { hasText: '保存关联' }).click();

    await expect(page.locator('.client-case-chip', { hasText: caseName })).toBeVisible();
  });

  test('分类筛选只显示对应类别', async ({ page }) => {
    const suffix = Date.now();
    const workName = `工作客户-${suffix}`;
    const govName = `政府机构-${suffix}`;
    await page.request.post('/api/clients', {
      data: { name: workName, category: 'WORK_CLIENT' },
    });
    await page.request.post('/api/clients', {
      data: { name: govName, category: 'GOVERNMENT' },
    });

    await openClientCategory(page, '工作客户');
    await expect(page.locator('.clients-list-item', { hasText: workName })).toBeVisible();
    await expect(page.locator('.clients-list-item', { hasText: govName })).toHaveCount(0);

    await page.locator('.sidebar-v2-secondary-item', { hasText: '政府机构' }).click();
    await expect(page.locator('.clients-list-item', { hasText: govName })).toBeVisible();
    await expect(page.locator('.clients-list-item', { hasText: workName })).toHaveCount(0);
  });
});
