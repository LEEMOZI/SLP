import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright 配置
 *
 * E2E 会真实调用后端接口，因此 CI 里必须一并拉起 workbench 后端；
 * 本地已有 8780 时直接复用，避免和开发服务抢端口。
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const backendDataDir = path.join(os.tmpdir(), 'slp-playwright-data');

/** 本机是 venv/，CI 是 .venv/：取存在的那个，直接调用其 python，避免依赖 shell activate */
const pythonBin = ['.venv', 'venv']
  .map(dir => path.join(repoRoot, dir, 'bin', 'python'))
  .find(candidate => fs.existsSync(candidate));

const backendCommand = pythonBin
  ? `"${pythonBin}" -m uvicorn apps.workbench.backend.app:app --host 127.0.0.1 --port 8780`
  : 'python3 -m uvicorn apps.workbench.backend.app:app --host 127.0.0.1 --port 8780';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['html', { outputFolder: './playwright-report' }],
    ['junit', { outputFile: './playwright-report/results.xml' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],

  webServer: [
    {
      // 后端：CI 里没有现成服务，必须由 Playwright 拉起；本地复用已运行实例
      command: backendCommand,
      cwd: repoRoot,
      env: {
        SLP_WORKBENCH_TOKEN: '',
        SLP_WORKBENCH_DATA_DIR: backendDataDir,
      },
      url: 'http://127.0.0.1:8780/api/readiness',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      // strictPort：端口占用时直接失败，避免 vite 漂移到 5174 而测试仍连 5173
      command: 'npm run dev -- --port 5173 --strictPort',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
