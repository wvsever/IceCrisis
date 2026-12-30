import { defineConfig } from '@playwright/test';
import gpu from './playwright.gpu-ci.config.mjs';

// Explicit opt-in; never included in ordinary gameplay or visual capture runs.
export default defineConfig({
  ...gpu,
  testDir: './e2e',
  testMatch: '**/visual-capture-negative.vpt.ts',
  outputDir: './test-results/visual-capture-negative-' + process.env.GPU_CI_BACKEND,
  timeout: 240_000,
  workers: 1,
  retries: 0,
  reporter: 'list',
});
