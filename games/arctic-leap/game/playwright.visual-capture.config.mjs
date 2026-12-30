import { defineConfig } from '@playwright/test';
import gpu from './playwright.gpu-ci.config.mjs';

const stage = process.env.VPT_MODEL_STAGE ?? 'legacy';
if (!['legacy', 'legacy-approved', 'DEV', 'TST'].includes(stage)) throw Error('Unsupported capture stage');
const staged = stage === 'DEV' || stage === 'TST';
if (staged && !/^[a-f0-9]{40}$/.test(process.env.VPT_MODEL_SELECTION_COMMIT ?? '')) throw Error('Explicit stage selection commit required');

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
  webServer: { ...gpu.webServer, command: staged ? 'npm run preview -- --outDir dist-staged/' + stage.toLowerCase() : 'npm run preview' },
});
