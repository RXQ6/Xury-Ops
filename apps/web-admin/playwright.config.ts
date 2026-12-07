import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.COMMERCE_PLAYWRIGHT_PORT ?? 4193);
const baseURL = 'http://127.0.0.1:' + port;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 960 },
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: process.env.COMMERCE_CHROMIUM_PATH },
  },
  webServer: {
    command: 'npm run dev -- --port ' + port + ' --strictPort',
    url: baseURL,
  },
});
