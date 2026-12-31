// Isolated opt-in staged lighting review. Reuse the qualified Chromium
// launch flags, not the mandatory full-suite coverage reporter or preview.
import { defineConfig } from '@playwright/test';
import base from './playwright.gpu-ci.config.mjs';

if (process.env.PB10_BEAR_STAGE !== 'DEV') throw Error('Explicit DEV required for Frost lighting review');
const { webServer, ...config } = base;
export default defineConfig({
  ...config,
  testMatch: ['**/pb10-presentation.spec.mjs', '**/fr2-09-material.review.mjs'],
  outputDir: './frost-lighting-results',
  reporter: [['list'], ['json', { outputFile: 'frost-lighting-results/playwright.json' }]],
});
