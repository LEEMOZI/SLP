import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright 配置
 *
 * 端口隔离：E2E 固定使用 8791（后端）/ 5174（前端），
 * 与开发预览（8780 / 5173）完全分开，跑测试不会杀掉用户正在看的服务。
 *
 * E2E 会真实调用后端接口，因此必须由 Playwright 自行拉起后端。
 * 数据目录指向临时位置，不污染开发库。
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const backendDataDir = path.join(os.tmpdir(), 'slp-playwright-data');
const backendStorageConfig = path.join(backendDataDir, `storage-${Date.now()}.json`);
const backendMaterialRoot = path.join(backendDataDir, 'files', 'cases');
fs.mkdirSync(backendMaterialRoot, { recursive: true });

const BACKEND_PORT = process.env.SLP_E2E_BACKEND_PORT || '8791';
const ADAPTER_PORT = process.env.SLP_E2E_ADAPTER_PORT || '8792';
const FRONTEND_PORT = process.env.SLP_E2E_FRONTEND_PORT || '5174';
const BACKEND_URL = `http://127.0.0.1:${BACKEND_PORT}`;
const ADAPTER_URL = `http://127.0.0.1:${ADAPTER_PORT}`;
const FRONTEND_URL = `http://127.0.0.1:${FRONTEND_PORT}`;

/** 本机是 venv/，CI 是 .venv/：取存在的那个，直接调用其 python，避免依赖 shell activate */
const pythonBin = ['.venv', 'venv']
  .map(dir => path.join(repoRoot, dir, 'bin', 'python'))
  .find(candidate => fs.existsSync(candidate));

const backendCommand = pythonBin
  ? `"${pythonBin}" -m uvicorn apps.workbench.backend.app:app --host 127.0.0.1 --port ${BACKEND_PORT}`
  : `python3 -m uvicorn apps.workbench.backend.app:app --host 127.0.0.1 --port ${BACKEND_PORT}`;
const adapterCommand = pythonBin
  ? `"${pythonBin}" -m uvicorn apps.capability_adapter.app:app --host 127.0.0.1 --port ${ADAPTER_PORT}`
  : `python3 -m uvicorn apps.capability_adapter.app:app --host 127.0.0.1 --port ${ADAPTER_PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // 所有用例共享同一个后端/SQLite；并行会触发写锁等待甚至超时，固定串行
  workers: 1,
  reporter: [
    ['html', { outputFolder: './playwright-report' }],
    ['junit', { outputFile: './playwright-report/results.xml' }],
  ],
  use: {
    baseURL: FRONTEND_URL,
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
      // 隔离测试 sidecar：材料解析走真实 adapter，不依赖 8790 开发服务
      command: adapterCommand,
      cwd: repoRoot,
      env: {
        SLP_CAPABILITY_ADAPTER_TOKEN: '',
        SLP_WORKBENCH_MATERIAL_ROOT: backendMaterialRoot,
        SLP_WORKBENCH_DATA_DIR: backendDataDir,
        SLP_WORKBENCH_DISABLE_AUTO_BACKUP: '1',
      },
      url: `${ADAPTER_URL}/v1/capabilities`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: backendCommand,
      cwd: repoRoot,
      env: {
        SLP_WORKBENCH_TOKEN: '',
        SLP_WORKBENCH_DATA_DIR: backendDataDir,
        SLP_STORAGE_CONFIG_FILE: backendStorageConfig,
        SLP_WORKBENCH_DISABLE_AUTO_BACKUP: '1',
        SLP_CAPABILITY_ADAPTER_URL: ADAPTER_URL,
        SLP_CAPABILITY_ADAPTER_TOKEN: '',
        // 安全网关默认只放行 8780；E2E 用独立端口必须显式加入白名单
        SLP_WORKBENCH_ALLOWED_HOSTS: `127.0.0.1:${BACKEND_PORT},localhost:${BACKEND_PORT},127.0.0.1,localhost`,
      },
      url: `${BACKEND_URL}/api/readiness`,
      reuseExistingServer: false,
      timeout: 180_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      // strictPort：端口占用直接失败，避免 vite 漂移导致测试连不上
      command: `npm run dev -- --port ${FRONTEND_PORT} --strictPort`,
      env: { SLP_API_TARGET: BACKEND_URL },
      url: FRONTEND_URL,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
