import { defineConfig } from '@playwright/test';
import capture from './playwright.visual-capture.config.mjs';

// Explicit opt-in; VPT-01A may route this config on manual animation captures.
// Do not expand the existing mandatory or targeted smoke test selection.
export default defineConfig({
  ...capture,
  testMatch: '**/visual-capture-animation.vpt.ts',
  outputDir: './test-results/visual-animation',
  timeout: 900_000,
});
