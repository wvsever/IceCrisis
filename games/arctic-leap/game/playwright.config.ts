import { defineConfig } from '@playwright/test';

// Build machines have no graphics card and draw slowly: hence the small window, one game at a time and patient limits.
export default defineConfig({
  testDir: 'e2e',
  timeout: 240_000,
  expect: { timeout: 60_000 },
  fullyParallel: true,
  workers: process.env.CI ? 1 : 2,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173', viewport: { width: 640, height: 360 }, trace: 'off' },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: false },
});
