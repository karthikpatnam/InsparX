import { defineConfig } from '@playwright/test';
import os from 'os';
import path from 'path';

const e2eDataDir = path.join(os.tmpdir(), `insparx-e2e-${process.pid}`);

export default defineConfig({
  testDir: './e2e',
  timeout: 60000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npx tsx server.ts',
    url: 'http://127.0.0.1:3100/api/health',
    reuseExistingServer: false,
    timeout: 60000,
    env: {
      PORT: '3100',
      NODE_ENV: 'test',
      LIVE_WEATHER: 'false',
      RATE_LIMIT_DISABLED: 'true',
      DISABLE_HMR: 'true',
      INSPARX_DATA_DIR: e2eDataDir,
    },
  },
});
