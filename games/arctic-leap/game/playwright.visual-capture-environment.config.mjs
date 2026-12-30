import { defineConfig } from '@playwright/test';
import shared from './playwright.visual-capture.config.mjs';

// Explicit opt-in; VPT-01A owns dispatch, routing, retention and artifact transfer.
export default defineConfig({
  ...shared,
  testMatch: '**/visual-capture-environment.vpt.ts',
  timeout: 600_000,
  outputDir: './test-results/visual-capture/environment-catalogue',
});
