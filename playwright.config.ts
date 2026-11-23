import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke test against a running stack. Needs MongoDB (docker compose up -d mongodb) and the seed (pnpm seed).
 * Starts `pnpm dev` unless web/api are already running. The tutor stream is mocked: no paid AI calls.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: process.env.WEB_URL ?? 'http://localhost:3000', trace: 'retain-on-failure', ...devices['Desktop Chrome'] },
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:4000/api/health',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
