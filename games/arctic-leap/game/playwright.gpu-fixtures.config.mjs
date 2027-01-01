import { defineConfig } from '@playwright/test';
import capability from './playwright.gpu-ci.config.mjs';

if (process.env.GPU_CI_BACKEND !== 'webgpu') throw new Error('TSL fixtures require the SwiftShader WebGPU lane');
// Domain fixtures manage isolated Vite servers themselves. Both actual
// renderer backends are exercised under the same software browser flags.
const { webServer: _preview, ...common } = capability;
export default defineConfig({
  ...common,
  testDir: './e2e',
  testMatch: ['**/shader-foundation.spec.ts', '**/fur-node-skin.spec.ts', '**/fur-node-lock.spec.ts', '**/ar09-temporal-reprojection.spec.ts', '**/ar09-rigid-depth.spec.ts', '**/ar09-history-resolve.spec.ts', '**/ar09-raster-motion.spec.ts'],
  outputDir: './gpu-ci-results/tsl-fixtures',
  timeout: 180_000,
  reporter: [['list'], ['./gpu-ci/coverage-reporter.mjs', { suite: 'tsl-fixtures' }]],
});
