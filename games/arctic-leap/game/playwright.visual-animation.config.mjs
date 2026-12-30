import { defineConfig } from '@playwright/test';
import capture from './playwright.visual-capture.config.mjs';

// A full trace captures additional screenshots and DOM snapshots for every
// traced action. Original review PNGs are independent of Playwright tracing.
// Keep action/network traces on failure; opt back into full diagnostics for
// an explicitly matched performance experiment or failure investigation.
const traceProfile = process.env.VPT_ANIMATION_TRACE ?? 'lean';
if (!['lean', 'full'].includes(traceProfile)) throw Error('Unsupported animation trace profile');

// Explicit opt-in; VPT-01A may route this config on manual animation captures.
// Do not expand the existing mandatory or targeted smoke test selection.
export default defineConfig({
  ...capture,
  testMatch: '**/visual-capture-animation.vpt.ts',
  outputDir: './test-results/visual-animation',
  timeout: 900_000,
  use: { ...capture.use, trace: traceProfile === 'full' ? capture.use.trace : {
    mode: 'retain-on-failure', screenshots: false, snapshots: false, sources: false,
  } },
  reporter: [['list'], ['./e2e/visual-animation-timing-reporter.mjs', {
    outputDir: './test-results/visual-animation', traceProfile,
  }]],
});
