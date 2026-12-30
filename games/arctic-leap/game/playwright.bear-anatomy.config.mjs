import { defineConfig } from '@playwright/test';
import capture from './playwright.visual-capture.config.mjs';

// Separate opt-in profile; never expands ordinary PR or shared engine checks.
export default defineConfig({
  ...capture,
  testMatch: '**/bear-anatomy-catalogue.vpt.ts',
  outputDir: './test-results/bear-anatomy',
  timeout: 900_000,
});
