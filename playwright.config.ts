import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.SNUG_E2E_PORT ?? 8095);

export default defineConfig({
  testDir: 'apps/web/e2e',
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `${process.env.SNUG_E2E_BUILT ? '' : 'npm run build --workspace=@snug/web && '}node apps/web/e2e/serve.ts ${PORT}`,
    url: `http://localhost:${PORT}/test`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
