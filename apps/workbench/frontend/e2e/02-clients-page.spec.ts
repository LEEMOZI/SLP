/** 客户与联系人：左侧「联系人」菜单 + 第二列分类 + 列表 + 详情 */

import { test, expect } from '@playwright/test';
import { createCase } from './helpers';

async function openClientCategory(page: import('@playwright/test').Page, label: string) {
  await page.goto('/');
  await page.locator('.sidebar-v2-nav-item[data-label="联系人"]').click();
  await page.locator('.sidebar-v2-secondary-item', { hasText: label }).click();
  await expect(page.locator('.clients-view')).toBeVisible();
}

test.describe('客户与联系人页', () => {
  test('从左侧联系人菜单进入，按分类展示列表与详情，不是弹窗', async ({ page }) => {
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
    await expect(page.locator('.client-info-grid')).toContainText('统一社会组织信用代码');
    await expect(page.locator('.client-info-grid')).toContainText('12110000000012345X');
    await expect(page.locator('.client-info-grid')).toContainText('立案庭常用');
    const editInfo = page.locator('.client-name-row button', { hasText: '编辑信息' });
    await expect(editInfo).toBeVisible();
    await expect(editInfo).toHaveCSS('font-size', '11px');
    const nameBox = await page.locator('.client-name-row h1').boundingBox();
    const editBox = await editInfo.boundingBox();
    expect(nameBox).not.toBeNull();
    expect(editBox).not.toBeNull();
    expect(editBox!.x).toBeGreaterThan(nameBox!.x + nameBox!.width - 1);
    expect(
      Math.abs(nameBox!.y + nameBox!.height / 2 - (editBox!.y + editBox!.height / 2)),
    ).toBeLessThanOrEqual(2);
    await expect(page.locator('.client-section-divider')).toBeVisible();
    await expect(
      page.locator('.client-related-head h3', { hasText: '关联案件' }),
    ).toHaveCSS('font-size', '14px');
    await expect(
      page.locator('.client-related-head h3', { hasText: '附加联系人' }),
    ).toHaveCSS('font-size', '14px');

    await page.locator('.client-contact-form input').first().fill('李书记员');
    await page.locator('.client-contact-form input').nth(1).fill('书记员');
    const contactHead = page.locator('.client-related-head', { hasText: '附加联系人' });
    const addContact = contactHead.locator('button', { hasText: '添加联系人' });
    await expect(addContact).toBeVisible();
    await expect(addContact).toHaveClass(/btn-secondary/);
    await expect(addContact).toHaveCSS('font-size', '11px');
    const contactTitleBox = await contactHead.locator('h3').boundingBox();
    const addBox = await addContact.boundingBox();
    expect(contactTitleBox).not.toBeNull();
    expect(addBox).not.toBeNull();
    expect(addBox!.x).toBeGreaterThan(contactTitleBox!.x + contactTitleBox!.width - 1);
    expect(
      Math.abs(
        contactTitleBox!.y + contactTitleBox!.height / 2 - (addBox!.y + addBox!.height / 2),
      ),
    ).toBeLessThanOrEqual(2);
    await addContact.click();
    const contactCard = page.locator('.client-contact-card', { hasText: '李书记员' });
    await expect(contactCard).toBeVisible();

    await contactCard.getByRole('button', { name: '编辑' }).click();
    await page.locator('.client-contact-form input').nth(1).fill('法官助理');
    await contactHead.locator('button', { hasText: '保存修改' }).click();
    await expect(page.locator('.client-contact-card', { hasText: '李书记员' })).toContainText(
      '法官助理',
    );

    page.on('dialog', dialog => dialog.accept());
    await page
      .locator('.client-contact-card', { hasText: '李书记员' })
      .getByRole('button', { name: '删除' })
      .click();
    await expect(page.locator('.client-contact-card', { hasText: '李书记员' })).toHaveCount(0);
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
    await expect(page.locator('.client-info-grid')).not.toContainText('统一社会组织信用代码');

    await page.locator('.sidebar-v2-secondary-item', { hasText: '人民法院' }).click();
    await page.locator('.clients-list-item', { hasText: orgName }).click();
    await expect(page.locator('.client-info-grid')).toContainText('统一社会组织信用代码');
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
    const pickCase = page.locator('.client-related-head button', { hasText: '选择案件' });
    await expect(pickCase).toHaveCSS('font-size', '11px');
    await pickCase.click();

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

  test('通讯录导入：vCard 联系人自动同步到全部联系人', async ({ page }) => {
    const suffix = Date.now();
    const first = `导入甲-${suffix}`;
    const second = `导入乙-${suffix}`;

    await page.goto('/');
    await page.locator('.sidebar-v2-nav-item[data-label="联系人"]').click();
    await page.locator('.sidebar-v2-secondary-item', { hasText: '全部联系人' }).click();
    await expect(page.locator('.clients-import-btn')).toBeVisible();
    await expect(page.locator('.clients-import-btn')).toHaveCSS('border-top-width', '0px');

    const titleBox = await page.locator('.clients-title-row h2').boundingBox();
    const countBox = await page.locator('.clients-title-row .clients-count').boundingBox();
    const importBox = await page.locator('.clients-import-btn').boundingBox();
    expect(titleBox).not.toBeNull();
    expect(countBox).not.toBeNull();
    expect(importBox).not.toBeNull();
    expect(countBox!.x).toBeGreaterThan(titleBox!.x + titleBox!.width - 1);
    expect(importBox!.x).toBeGreaterThan(countBox!.x);

    const titleCenter = titleBox!.y + titleBox!.height / 2;
    const countCenter = countBox!.y + countBox!.height / 2;
    const importCenter = importBox!.y + importBox!.height / 2;
    expect(Math.abs(titleCenter - countCenter)).toBeLessThanOrEqual(2);
    expect(Math.abs(titleCenter - importCenter)).toBeLessThanOrEqual(2);

    const vcf = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${first}`,
      'N:甲;导入;;;',
      'TEL;TYPE=CELL:13800000001',
      'EMAIL:jia@example.com',
      'ADR;TYPE=HOME:;;测试路1号;北京;;100000;中国',
      'END:VCARD',
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${second}`,
      'N:乙;导入;;;',
      'TEL;TYPE=CELL:13800000002',
      'END:VCARD',
    ].join('\n');

    const fileChooserPromise = page.waitForEvent('filechooser');
    await page.locator('.clients-import-btn').click();
    const fileChooser = await fileChooserPromise;
    await fileChooser.setFiles({
      name: 'contacts.vcf',
      mimeType: 'text/vcard',
      buffer: Buffer.from(vcf),
    });

    await expect(page.locator('.clients-notice')).toContainText('已导入 2 位联系人');
    await expect(page.locator('.clients-list-item', { hasText: first })).toBeVisible();
    await expect(page.locator('.clients-list-item', { hasText: second })).toBeVisible();

    await page.locator('.clients-list-item', { hasText: first }).click();
    await expect(page.locator('.client-detail-head h1')).toHaveText(first);
    await expect(page.locator('.client-info-grid')).toContainText('13800000001');
  });
});
