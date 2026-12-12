/** 全菜单可用性审计：每个入口都必须能打开且不报错 */

import { test, expect, type Page } from '@playwright/test';

/** 域名索引 → 条目文案（与 App.tsx 的 NAV_DOMAINS 对应） */
const DOMAINS: Array<{ name: string; entries: string[] }> = [
  // 概览、文件为单入口页面，不显示二级栏，点击一级图标即进入
  { name: '概览', entries: [''] },
  { name: '案件', entries: ['案件管理'] },
  {
    name: '联系人',
    entries: [
      '全部联系人',
      '工作客户',
      '人民法院',
      '仲裁机构',
      '政府机构',
      '社会组织',
      '对方当事人',
      '其他主体',
    ],
  },
  { name: '文件', entries: [''] },
  {
    name: '助手',
    entries: ['智能检索', '法规检索', '案例检索', '文件起草', '文件修改', '材料分析', '法律咨询'],
  },
  {
    name: '工具',
    entries: ['模型', 'MCP', 'SKILL', '模板库', '知识库', '期限中心', '任务中心', '审计日志'],
  },
];

/** 忽略与业务无关的噪声：浏览器里没有 Tauri 运行时、favicon */
const IGNORED = [
  'transformCallback',
  'favicon.ico',
  'Download the React DevTools',
];

async function collectErrors(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (IGNORED.some(token => text.includes(token))) return;
    errors.push(text);
  });
  page.on('response', response => {
    const url = response.url();
    if (url.includes('/api/') && response.status() >= 400) {
      errors.push(`${response.status()} ${url}`);
    }
  });
  return errors;
}

test.describe('全菜单可用性', () => {
  for (const domain of DOMAINS) {
    for (const entry of domain.entries) {
      const title = entry ? `${domain.name} / ${entry}` : domain.name;
      test(`${title} 可打开且无错误`, async ({ page }) => {
        const errors = await collectErrors(page);
        await page.goto('/');

        await page.locator(`.sidebar-v2-nav-item[data-label="${domain.name}"]`).click();
        if (entry) {
          await page
            .locator('.sidebar-v2-secondary-item', { hasText: entry })
            .first()
            .click();
        }

        // 1) 页面有可见主内容（不是白屏）
        await expect(page.locator('.app-shell-content')).toBeVisible();

        // 2) 没有"数据加载失败"横幅
        await expect(page.locator('.view-error')).toHaveCount(0);

        // 3) 没有未预期的控制台错误 / API 4xx-5xx
        expect(errors, `控制台或接口错误:\n${errors.join('\n')}`).toEqual([]);
      });
    }
  }
});
