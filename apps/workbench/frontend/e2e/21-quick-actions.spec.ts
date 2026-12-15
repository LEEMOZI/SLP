/** 首页常用功能：堆叠文件夹头 + 右侧参数配置卡片，执行后进入 Agent 问答页 */

import { test, expect, type Page } from '@playwright/test';
import { archiveCreatedCases, createCase } from './helpers';

test.afterEach(async ({ page }, testInfo) => {
  await archiveCreatedCases(page, testInfo);
});

function tab(page: Page, label: string) {
  return page.locator('.quick-folder-tab', { hasText: label }).first();
}

async function selectQuick(page: Page, label: string) {
  await tab(page, label).click();
  await expect(page.locator('.quick-folder-body h4')).toHaveText(label);
}

async function mockAgentChat(page: Page, resultOverrides: Record<string, unknown> = {}) {
  let sequence = 0;
  await page.route('**/api/agent-workspace/run', async route => {
    sequence += 1;
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({ run_id: `e2e-run-${sequence}` }),
    });
  });
  await page.route('**/api/agent-runs/*', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        run: {
          id: 'e2e-run-1',
          status: 'completed',
          error: null,
          result: {
            title: '模拟结果',
            summary: '模拟 Agent 回复',
            sections: [{ heading: '结论', content: '模拟 Agent 回复', points: [] }],
            sources: [],
            next_actions: [],
            unresolved_questions: [],
            confidence: 'medium',
            actual_model: 'test-model',
            structured_mode: 'prompt',
            ...resultOverrides,
          },
        },
        events: [{ id: 1, sequence: 1, type: 'run_completed', message: '任务完成', payload: {} }],
      }),
    }),
  );
}

async function runQuick(page: Page, label: string, text: string) {
  await selectQuick(page, label);
  await page.locator('.quick-action-input').fill(text);
  await page.locator('.quick-action-send').click();
  await expect(page.locator('.agent-chat-page')).toBeVisible();
  await expect(page.locator('.agent-chat-message.assistant').last()).toContainText('模拟 Agent 回复');
}

test.describe('常用功能', () => {
  test('概览页：六个功能以堆叠文件夹展示，右侧切换参数卡片', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    const labels = ['法律咨询', '法规检索', '案例检索', '文件起草', '文件修改', '材料分析'];
    await expect(page.locator('.quick-folder-tab')).toHaveCount(6);
    await expect(page.locator('.quick-folder-label')).toHaveText(labels);
    await expect(page.locator('.quick-folder-label').first()).toHaveCSS('font-size', '15px');
    await expect(page.locator('.quick-folder-tab.active .quick-folder-label')).toHaveText('法律咨询');

    // 六个文件夹头纵向堆叠，右侧卡片与文件夹头同高起点
    const tops = await page
      .locator('.quick-folder-tab')
      .evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(6);
    const firstTab = await tab(page, '法律咨询').boundingBox();
    const body = await page.locator('.quick-folder-body').boundingBox();
    const tabsBox = await page.locator('.quick-folder-tabs').boundingBox();
    expect(firstTab).not.toBeNull();
    expect(body).not.toBeNull();
    expect(tabsBox).not.toBeNull();
    expect(body!.x).toBeGreaterThanOrEqual(firstTab!.x + firstTab!.width - 1);
    expect(body!.width).toBeGreaterThan(320);
    expect(Math.abs(body!.y - firstTab!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(body!.height - tabsBox!.height)).toBeLessThanOrEqual(2);
    await expect(page.locator('.quick-folder-tab.active')).toHaveCSS(
      'border-right-color',
      'rgb(255, 255, 255)',
    );

    // 默认选中法律咨询，展示咨询参数与问题输入
    await expect(page.locator('.quick-folder-body h4')).toHaveText('法律咨询');
    await expect(page.locator('.quick-folder-body-head .eyebrow')).toHaveCount(0);
    await expect(page.locator('.quick-param', { hasText: '业务领域' }).locator('select')).toHaveValue(
      '合同纠纷',
    );
    await expect(page.locator('.quick-param', { hasText: '咨询类型' }).locator('select')).toHaveValue(
      '口头咨询',
    );
    await expect(page.locator('.quick-folder-case')).toBeVisible();
    await expect(page.locator('.quick-param-label')).toHaveText('咨询问题');
    await expect(page.locator('.quick-action-input')).toBeVisible();
    await expect(page.locator('.quick-action-send')).toBeVisible();
    await expect(page.locator('.quick-action-attach')).toBeVisible();

    const nameIcon = await page.locator('.quick-folder-name-icon').boundingBox();
    const nameBox = await page.locator('.quick-folder-name-row h4').boundingBox();
    const descBox = await page.locator('.quick-folder-description').boundingBox();
    const caseBox = await page.locator('.quick-folder-case').boundingBox();
    expect(nameIcon).not.toBeNull();
    expect(nameBox).not.toBeNull();
    expect(descBox).not.toBeNull();
    expect(caseBox).not.toBeNull();
    expect(nameBox!.x).toBeGreaterThan(nameIcon!.x + nameIcon!.width - 1);
    expect(descBox!.x).toBeGreaterThan(nameBox!.x + nameBox!.width - 1);
    expect(Math.abs(descBox!.y - nameBox!.y)).toBeLessThanOrEqual(8);
    expect(caseBox!.x + caseBox!.width).toBeGreaterThan(body!.x + body!.width - 24);
    await expect(page.locator('.quick-folder-case svg')).toBeVisible();
    await expect(page.locator('.quick-folder-case span')).toHaveCSS('font-size', '13px');
    await expect(page.locator('.quick-folder-case select')).toHaveCount(0);
    await expect(page.locator('.quick-folder-description')).toHaveCSS('text-align', 'left');

    const composerBox = await page.locator('.quick-folder-composer').boundingBox();
    const inputBox = await page.locator('.quick-action-input').boundingBox();
    const sendBox = await page.locator('.quick-action-send').boundingBox();
    const attachBox = await page.locator('.quick-action-attach').boundingBox();
    expect(composerBox).not.toBeNull();
    expect(inputBox).not.toBeNull();
    expect(sendBox).not.toBeNull();
    expect(attachBox).not.toBeNull();
    expect(inputBox!.width).toBeGreaterThan(composerBox!.width - 4);
    expect(inputBox!.height).toBeLessThan(composerBox!.height);
    expect(attachBox!.y).toBeGreaterThan(composerBox!.y + composerBox!.height / 2);
    expect(Math.abs(attachBox!.x - composerBox!.x)).toBeLessThanOrEqual(9);
    expect(sendBox!.x).toBeGreaterThan(composerBox!.x + composerBox!.width / 2);
    expect(sendBox!.y).toBeGreaterThan(composerBox!.y + composerBox!.height / 2);
    expect(sendBox!.x).toBeGreaterThan(attachBox!.x);

    // 切换文件夹头后，右侧卡片变为对应功能参数
    await selectQuick(page, '材料分析');
    await expect(page.locator('.quick-param', { hasText: '分析维度' }).locator('select')).toHaveValue(
      '全面分析',
    );
    await expect(page.locator('.quick-param', { hasText: '分析深度' }).locator('select')).toHaveValue(
      '标准',
    );
    await expect(page.locator('.quick-param-label')).toHaveText('分析要求');

    await expect(page.locator('.home-count-card')).toHaveCount(3);
    await expect(page.locator('.window-tabs')).toBeVisible();
    await expect(page.locator('.topbar-quote')).toHaveCount(0);
    await expect(page.locator('.home-overview')).not.toContainText('解析失败材料');
    await expect(page.locator('.home-overview')).not.toContainText('进行中咨询');
  });

  test('功能参数包含新增选项与年份区间', async ({ page }) => {
    await page.goto('/');

    await selectQuick(page, '法规检索');
    const lawScope = page.locator('.quick-param', { hasText: '检索范围' }).locator('select');
    for (const option of ['部门规章', '地方性法规', '行业规范性文件', '其他法规']) {
      await expect(lawScope.locator('option', { hasText: option })).toHaveCount(1);
    }
    const publishTime = page.locator('.publish-time-select');
    await expect(publishTime.locator('option')).toHaveText([
      '不限年份',
      '2026',
      '2025',
      '2024',
      '2023',
      '2022',
      '2021',
      '2020',
      '2020年以前',
    ]);
    const timeRange = page.locator('.quick-param-range');
    await expect(timeRange.locator('.publish-time-span-title')).toHaveCount(0);
    await expect(timeRange.locator('.publish-time-divider')).toHaveCount(0);
    const startYear = timeRange.locator('select[aria-label="起始年份"]');
    const endYear = timeRange.locator('select[aria-label="截止年份"]');
    await expect(startYear.locator('option')).toHaveCount(28);
    await expect(endYear.locator('option')).toHaveCount(28);
    await expect(startYear.locator('option').nth(1)).toHaveText('2026');
    await expect(startYear.locator('option').last()).toHaveText('2000');
    await expect(endYear.locator('option').nth(1)).toHaveText('2026');
    await expect(endYear.locator('option').last()).toHaveText('2000');
    const publishSelectBox = await publishTime.boundingBox();
    const startBox = await startYear.boundingBox();
    const endBox = await endYear.boundingBox();
    const rangeBox = await timeRange.boundingBox();
    expect(publishSelectBox).not.toBeNull();
    expect(startBox).not.toBeNull();
    expect(endBox).not.toBeNull();
    expect(rangeBox).not.toBeNull();
    expect(Math.abs(publishSelectBox!.width - startBox!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(startBox!.width - endBox!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(publishSelectBox!.height - startBox!.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(startBox!.height - endBox!.height)).toBeLessThanOrEqual(1);
    expect(
      Math.abs(endBox!.x + endBox!.width - (rangeBox!.x + rangeBox!.width)),
    ).toBeLessThanOrEqual(2);
    expect(publishSelectBox!.width).toBeGreaterThan(60);
    expect(publishSelectBox!.height).toBeGreaterThanOrEqual(29);
    expect(publishSelectBox!.height).toBeLessThanOrEqual(31);

    // 具体年份与年份区间互斥
    await expect(startYear).toBeEnabled();
    await publishTime.selectOption('2025');
    await expect(startYear).toBeDisabled();
    await expect(endYear).toBeDisabled();
    await publishTime.selectOption('不限年份');
    await expect(startYear).toBeEnabled();
    await startYear.selectOption('2020');
    await expect(publishTime).toBeDisabled();
    await startYear.selectOption('');
    await expect(publishTime).toBeEnabled();
    const publisher = page.locator('.quick-param', { hasText: '发布主体' }).locator('select');
    for (const option of ['中共中央', '国务院部委', '行业协会', '其他主体']) {
      await expect(publisher.locator('option', { hasText: option })).toHaveCount(1);
    }
    const scopeBox = await page
      .locator('.quick-param', { hasText: '检索范围' })
      .locator('select')
      .boundingBox();
    const publisherField = await page
      .locator('.quick-param', { hasText: '发布主体' })
      .boundingBox();
    const publisherBox = await page
      .locator('.quick-param', { hasText: '发布主体' })
      .locator('select')
      .boundingBox();
    const rangeCellBox = await page.locator('.quick-param-range').boundingBox();
    expect(scopeBox).not.toBeNull();
    expect(publisherField).not.toBeNull();
    expect(publisherBox).not.toBeNull();
    expect(rangeCellBox).not.toBeNull();
    expect(Math.abs(scopeBox!.x - publisherBox!.x)).toBeLessThanOrEqual(2);
    expect(publisherBox!.y).toBeGreaterThan(scopeBox!.y);
    expect(rangeCellBox!.x).toBeGreaterThan(publisherBox!.x);
    expect(Math.abs(rangeCellBox!.width - publisherField!.width)).toBeLessThanOrEqual(3);

    await selectQuick(page, '案例检索');
    const region = page.locator('.quick-param', { hasText: '所在区域' }).locator('select');
    for (const option of ['北京市', '内蒙古自治区', '新疆维吾尔自治区']) {
      await expect(region.locator('option', { hasText: option })).toHaveCount(1);
    }
    for (const removed of ['香港特别行政区', '澳门特别行政区', '台湾省']) {
      await expect(region.locator('option', { hasText: removed })).toHaveCount(0);
    }
    const caseRange = page.locator('.quick-param-range');
    await expect(caseRange.locator('.publish-time-label')).toHaveText('裁判年份');
    const caseYear = caseRange.locator('.publish-time-select');
    await expect(caseYear.locator('option')).toHaveText([
      '不限年份',
      '2026',
      '2025',
      '2024',
      '2023',
      '2022',
      '2021',
      '2020',
      '2020年以前',
    ]);
    await expect(caseRange.locator('.publish-time-span-title')).toHaveCount(0);
    await expect(caseRange.locator('select[aria-label="起始年份"] option')).toHaveCount(28);
    await expect(caseRange.locator('select[aria-label="截止年份"] option')).toHaveCount(28);

    await selectQuick(page, '文件起草');
    const fileType = page.locator('.quick-param', { hasText: '文件类型' }).locator('select');
    for (const option of ['质证意见', '律师函', '法律建议书', '合同文件', '工作报告', '其他文件']) {
      await expect(fileType.locator('option', { hasText: option })).toHaveCount(1);
    }
    const fileFormat = page.locator('.quick-param', { hasText: '文件格式' }).locator('select');
    for (const option of ['Word', 'PDF', 'TXT', 'MD', 'PNG', 'HTML']) {
      await expect(fileFormat.locator('option', { hasText: option })).toHaveCount(1);
    }
    await expect(
      page.locator('.quick-param', { hasText: '文件模板' }).locator('select'),
    ).toContainText('不使用模板');

    await selectQuick(page, '文件修改');
    const revisionType = page.locator('.quick-param', { hasText: '文件类型' }).locator('select');
    await expect(revisionType.locator('option', { hasText: '律师工作报告' })).toHaveCount(1);
    await expect(revisionType.locator('option', { hasText: '其他类型文件' })).toHaveCount(1);
    const output = page.locator('.quick-param', { hasText: '输出方式' }).locator('select');
    await expect(output.locator('option')).toHaveText([
      '清洁稿',
      '修订稿',
      '修订意见',
      '清洁稿+修订稿',
      '修订稿+修订意见',
    ]);
  });

  test('回形针可选择附件并显示文件名', async ({ page }) => {
    await page.goto('/');
    const chooserPromise = page.waitForEvent('filechooser');
    await page.locator('.quick-action-attach').click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: '咨询材料.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('附件内容'),
    });
    await expect(page.locator('.quick-attachment-name')).toContainText('咨询材料.txt');
    const attachBox = await page.locator('.quick-action-attach').boundingBox();
    const chipBox = await page.locator('.quick-attachment-name').boundingBox();
    const sendBox = await page.locator('.quick-action-send').boundingBox();
    expect(attachBox).not.toBeNull();
    expect(chipBox).not.toBeNull();
    expect(sendBox).not.toBeNull();
    expect(chipBox!.x).toBeGreaterThan(attachBox!.x + attachBox!.width - 1);
    expect(chipBox!.x + chipBox!.width).toBeLessThan(sendBox!.x);

    await page.locator('.quick-attachment-name button').click();
    await expect(page.locator('.quick-attachment-name')).toHaveCount(0);

    await page.evaluate(() => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['拖入内容'], '拖入附件.txt', { type: 'text/plain' }));
      document
        .querySelector('.quick-folder-composer')
        ?.dispatchEvent(
          new DragEvent('drop', {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
          }),
        );
    });
    await expect(page.locator('.quick-attachment-name')).toContainText('拖入附件.txt');
  });

  test('法规检索：执行后进入专属 Agent 问答窗口', async ({ page }) => {
    await mockAgentChat(page);
    await page.goto('/');
    await runQuick(page, '法规检索', '试用期解除劳动合同');

    await expect(page.locator('.agent-chat-title h2')).toHaveText('法规检索');
    const userMessage = page.locator('.agent-chat-message.user .agent-chat-bubble').first();
    await expect(userMessage).toContainText('试用期解除劳动合同');
    await expect(userMessage).not.toContainText('法规范围：');
    await expect(userMessage).not.toContainText('检索问题：');
  });

  test('文件起草：执行后进入文件起草 Agent 会话', async ({ page }) => {
    await mockAgentChat(page);
    await page.goto('/');
    await runQuick(page, '文件起草', '劳动合同纠纷起诉状');

    await expect(page.locator('.agent-chat-title h2')).toHaveText('文件起草');
    const userMessage = page.locator('.agent-chat-message.user .agent-chat-bubble').first();
    await expect(userMessage).toContainText('劳动合同纠纷起诉状');
    await expect(userMessage).not.toContainText('写作要求：');
  });

  test('绑定案件后：Agent 会话带入案件与预设参数', async ({ page }) => {
    const { name } = await createCase(page, 'Agent 快捷入口');
    await mockAgentChat(page);
    await page.goto('/');

    await selectQuick(page, '文件起草');
    await page.locator('.quick-folder-case').click();
    const caseDialog = page.locator('.case-bind-dialog');
    await expect(caseDialog).toBeVisible();
    await caseDialog.locator('.case-bind-option', { hasText: name }).locator('input').check();
    await caseDialog.getByRole('button', { name: '确定关联' }).click();
    await expect(caseDialog).toHaveCount(0);
    await expect(page.locator('.quick-folder-case')).toHaveAttribute('title', `当前：${name}`);
    await page.locator('.quick-param', { hasText: '文件类型' }).locator('select').selectOption('答辩状');
    await page.locator('.quick-action-input').fill('劳动合同纠纷答辩状');
    const runRequest = page.waitForRequest(request => request.url().endsWith('/api/agent-workspace/run'));
    await page.locator('.quick-action-send').click();
    const runBody = (await runRequest).postDataJSON();

    await expect(page.locator('.agent-chat-page')).toBeVisible();
    await expect(page.locator('.agent-chat-badges')).toContainText(name);
    expect(runBody.case_name).toBe(name);
    expect(JSON.stringify(runBody.params)).toContain('答辩状');
    const userMessage = page.locator('.agent-chat-message.user .agent-chat-bubble').first();
    await expect(userMessage).toContainText('劳动合同纠纷答辩状');
    await expect(userMessage).not.toContainText('关联案件：');
    await expect(userMessage).not.toContainText('文件类型：');
  });

  test('法律咨询：参数带入专属问答窗口', async ({ page }) => {
    const title = `员工拒签劳动合同-${Date.now()}`;
    await mockAgentChat(page);
    await page.goto('/');
    await selectQuick(page, '法律咨询');
    await page
      .locator('.quick-param', { hasText: '业务领域' })
      .locator('select')
      .selectOption('劳动争议');
    await page
      .locator('.quick-param', { hasText: '咨询类型' })
      .locator('select')
      .selectOption('书面咨询');
    await page.locator('.quick-action-input').fill(title);
    await page.locator('.quick-action-send').click();

    await expect(page.locator('.agent-chat-title h2')).toHaveText('法律咨询');
    const userMessage = page.locator('.agent-chat-message.user .agent-chat-bubble').first();
    await expect(userMessage).toContainText(title);
    await expect(userMessage).not.toContainText('业务领域：');
    await expect(userMessage).not.toContainText('咨询类型：');
    await expect(userMessage).not.toContainText('咨询问题：');
  });

  test('文件修改：展示核心结论卡与合同审查专用风险表', async ({ page }) => {
    await mockAgentChat(page, {
      conclusions: ['付款条款存在资金风险', '违约责任需要调整'],
      overall_risk: '高危',
      sections: [
        { heading: '结论', content: '模拟 Agent 回复 [S1]', points: ['重点核对付款节点', '统一三方表述'] },
        {
          heading: '付款与结算条款',
          content: '预付款比例过高，建议改为分期支付并绑定验收节点，同时明确发票开具与结算周期。',
          points: ['签约后支付 30%', '验收合格后支付 70%'],
        },
        {
          heading: '违约责任与解除条款',
          content: '违约金比例偏高，建议设置累计上限并明确解除通知程序及异议期限。',
          points: ['违约金累计不超过合同总额的 20%', '解除通知应书面送达'],
        },
        {
          heading: '争议解决与签署建议',
          content: '建议补充管辖法院约定、通知送达地址条款，并统一三方签署主体名称。',
          points: [],
        },
      ],
      sources: [
        {
          handle: 'S1',
          source_type: 'law',
          title: '《民法典》第五百八十五条',
          snippet: '当事人可以约定一方违约时应当根据违约情况向对方支付一定数额的违约金。',
        },
      ],
      contract_risks: [
        {
          clause: '第4.1条 付款',
          original: '签约后支付全部合同款',
          risk_level: '高危',
          risk: '预付款比例过高',
          suggestion: '改为分期支付',
          replacement: '签约后支付30%，验收后支付70%',
          basis: 'S1',
        },
      ],
    });
    await page.goto('/');
    await runQuick(page, '文件修改', '违约责任与解除条件');

    await expect(page.locator('.agent-chat-title h2')).toHaveText('文件修改');
    await expect(page.locator('.agent-chat-title p')).toHaveText(/^\d{8}_.*违约责任与解除条件/);
    const userMessage = page.locator('.agent-chat-message.user .agent-chat-bubble').first();
    await expect(userMessage).toContainText('违约责任与解除条件');
    await expect(userMessage).not.toContainText('审查重点：');
    await expect(page.locator('.structured-conclusions')).toContainText('核心结论');
    await expect(page.locator('.structured-conclusions')).toContainText('总体风险：高危');
    await expect(page.locator('.structured-conclusions')).toContainText('付款条款存在资金风险');
    await expect(page.locator('.structured-contract-risks h4')).toHaveText('合同风险与修订意见表');
    await expect(page.locator('.structured-risk-table')).toContainText('第4.1条 付款');
    await expect(page.locator('.structured-risk-table')).toContainText('修改建议');
    await expect(page.locator('.structured-risk-table')).toContainText('建议条款文本');
    await expect(page.locator('.structured-risk-table .structured-risk-badge')).toHaveText('高危');

    // 左侧目录树：固定在会话左侧居中，默认显示短线，点击展开显示标题并可跳转
    await expect(page.locator('.structured-toc.agent-chat-outline')).toBeVisible();
    await expect(page.locator('.structured-toc.expanded')).toHaveCount(0);
    await expect(page.locator('.structured-toc-line-button').first()).toBeVisible();
    await page.locator('.structured-toc-line-button').first().click();
    await expect(page.locator('.structured-toc.expanded')).toBeVisible();
    await expect(
      page.locator('.structured-toc-item.active', { hasText: '核心结论' }),
    ).toBeVisible();
    await expect(page.locator('.structured-toc-tree')).toContainText('合同风险与修订意见表');
    await expect(page.locator('.structured-toc-tree')).toContainText('详细分析');
    await expect(page.locator('.structured-toc-tree')).toContainText('结论');
    await expect(page.locator('.structured-toc-tree')).toContainText('引用来源（1）');

    // 滚动右侧内容时目录树自动高亮对应条目
    await page
      .locator('.agent-chat-scroll')
      .evaluate(element => {
        element.scrollTop = element.scrollHeight;
      });
    await expect(
      page.locator('.structured-toc-item.active', { hasText: '引用来源（1）' }),
    ).toBeVisible();
    await page
      .locator('.agent-chat-scroll')
      .evaluate(element => {
        element.scrollTop = 0;
      });
    await expect(
      page.locator('.structured-toc-item.active', { hasText: '核心结论' }),
    ).toBeVisible();

    await page.locator('.structured-toc-item', { hasText: '合同风险与修订意见表' }).click();
    await expect(
      page.locator('.structured-toc-item.active', { hasText: '合同风险与修订意见表' }),
    ).toBeVisible();
    await page.locator('.structured-toc-collapse').click();
    await expect(page.locator('.structured-toc.expanded')).toHaveCount(0);

    // 结构化输出标题：圆点 + 右侧展开/收起，折叠后从目录点击可自动展开并跳转
    await page.locator('.structured-result-toggle').click();
    await expect(page.locator('.structured-result-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.structured-result-content')).toHaveCount(0);
    await page.locator('.structured-toc-line-button').first().click();
    await page.locator('.structured-toc-item', { hasText: '合同风险与修订意见表' }).click();
    await expect(page.locator('.structured-result-content')).toBeVisible();
    await expect(page.locator('.structured-toc-item.active')).toContainText('合同风险与修订意见表');

    // 引用来源以紧凑链接展示，点击后在弹窗查看原文
    await expect(page.locator('.structured-source-links .structured-source-link')).toHaveCount(1);
    await expect(page.locator('.structured-source-link')).toContainText('S1');
    await expect(page.locator('.structured-source-link')).toContainText('《民法典》第五百八十五条');
    await page.locator('.structured-source-link').click();
    await expect(page.locator('.structured-source-dialog')).toBeVisible();
    await expect(page.locator('.structured-source-dialog')).toContainText('《民法典》第五百八十五条');
    await expect(page.locator('.structured-source-dialog')).toContainText('当事人可以约定');
    await page.locator('.structured-source-dialog-close').click();
    await expect(page.locator('.structured-source-dialog')).toHaveCount(0);

    // 正文中的 [S1] 也可点击溯源
    await page.locator('.structured-citation-link').first().click();
    await expect(page.locator('.structured-source-dialog')).toContainText('当事人可以约定');
    await page.keyboard.press('Escape');
    await expect(page.locator('.structured-source-dialog')).toHaveCount(0);
  });

  test('多次会话时目录树显示会话标题并可跳转', async ({ page }) => {
    await mockAgentChat(page);
    await page.goto('/');
    await selectQuick(page, '文件修改');
    await page.locator('.quick-action-input').fill('第一轮：审查付款条款');
    await page.locator('.quick-action-send').click();
    await expect(page.locator('.agent-chat-message.assistant').last()).toContainText('模拟 Agent 回复');
    await page.locator('.agent-chat-composer textarea').fill('第二轮：补充违约责任建议');
    await page.locator('.agent-chat-send').click();
    await expect(page.locator('.agent-chat-message.user')).toHaveCount(2);
    await expect(page.locator('.agent-chat-message.assistant').last()).toContainText('模拟 Agent 回复');

    await expect(page.locator('.structured-toc-line-button')).toHaveCount(2);
    await page.locator('.structured-toc-line-button').first().click();
    await expect(page.locator('.structured-toc-tree')).toContainText('第一轮：审查付款条款');
    await expect(page.locator('.structured-toc-tree')).toContainText('第二轮：补充违约责任建议');
    await expect(page.locator('.structured-toc-tree')).not.toContainText('核心结论');
    await page.locator('.structured-toc-item', { hasText: '第二轮：补充违约责任建议' }).click();
    await expect(
      page.locator('.structured-toc-item.active', { hasText: '第二轮：补充违约责任建议' }),
    ).toBeVisible();
  });

  test('材料分析：执行后进入材料分析 Agent 会话', async ({ page }) => {
    await mockAgentChat(page);
    await page.goto('/');
    await selectQuick(page, '材料分析');
    await page
      .locator('.quick-param', { hasText: '分析维度' })
      .locator('select')
      .selectOption('争议焦点');
    await page.locator('.quick-action-input').fill('违约金是否过高');
    await page.locator('.quick-action-send').click();

    await expect(page.locator('.agent-chat-title h2')).toHaveText('材料分析');
    const userMessage = page.locator('.agent-chat-message.user .agent-chat-bubble').first();
    await expect(userMessage).toContainText('违约金是否过高');
    await expect(userMessage).not.toContainText('分析维度：');
    await expect(userMessage).not.toContainText('分析要求：');
  });
});
