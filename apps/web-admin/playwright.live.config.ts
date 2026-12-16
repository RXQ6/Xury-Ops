import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './live-tests',
  fullyParallel: true,
  timeout: 90000,
  use: {
    baseURL: 'http://127.0.0.1:4293',
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    trace: 'off',
    launchOptions: { executablePath: process.env.COMMERCE_CHROMIUM_PATH },
  },
  webServer: {
    command: 'npm run dev -- --mode live --port 4293 --strictPort',
    url: 'http://127.0.0.1:4293',
  },
});
