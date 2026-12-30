import { defineConfig } from '@playwright/test';
import gpu from './playwright.gpu-ci.config.mjs';

// Explicit opt-in; reuse qualified Chromium software adapter launch settings.
export default defineConfig({
  ...gpu,
  testDir: './e2e',
  testMatch: '**/visual-capture.vpt.ts',
  outputDir: './test-results/visual-capture',
  timeout: 300_000,
  workers: 1,
  retries: 0,
  reporter: 'list',
});
