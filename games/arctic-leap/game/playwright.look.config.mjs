import { defineConfig } from '@playwright/test';
import gpu from './playwright.gpu-ci.config.mjs';

// Review pictures at full size, on the software adapter or, with LOOK_HARDWARE=1, on the real graphics card.
export default defineConfig({
  ...gpu,
  testDir: './e2e',
  testMatch: '**/look.vpt.ts',
  outputDir: './test-results/look',
  timeout: 1_200_000,
  reporter: 'list',
  use: { ...gpu.use, trace: 'off', ...(process.env.LOOK_HARDWARE === '1' ? { launchOptions: { args: ['--enable-unsafe-webgpu'] } } : {}) },
  webServer: { command: `npm run preview -- --port ${process.env.LOOK_PORT ?? 4173}`, url: `http://localhost:${process.env.LOOK_PORT ?? 4173}`, reuseExistingServer: false },
});
