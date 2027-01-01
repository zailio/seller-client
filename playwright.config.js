// Browser tests of the seller websites and the Website Studio (app/(sites)) against tests/sites/mock-api.mjs.
//   npm run test:e2e
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/sites/e2e',
  timeout: 60_000,
  workers: 1, // the mock API holds one store
  reporter: [['list']],
  use: { baseURL: 'http://127.0.0.1:3100', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node tests/sites/mock-api.mjs', url: 'http://127.0.0.1:4100/__state', reuseExistingServer: true },
    {
      command: 'next dev -p 3100',
      url: 'http://127.0.0.1:3100/s',
      reuseExistingServer: true,
      timeout: 120_000,
      env: { NEXT_PUBLIC_API_ORIGIN: 'http://127.0.0.1:4100', NEXT_PUBLIC_DASHBOARD_URL: 'http://127.0.0.1:3100/' },
    },
  ],
});
