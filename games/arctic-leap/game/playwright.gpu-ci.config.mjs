import { defineConfig } from '@playwright/test';

const backend = process.env.GPU_CI_BACKEND;
if (!['webgpu', 'webgl2'].includes(backend)) throw new Error('Set GPU_CI_BACKEND to webgpu or webgl2');
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
// Match Dawn's Vulkan SwiftShader adapter with the canvas compositor.
// https://github.com/visgl/luma.gl/issues/2874
if (backend === 'webgpu') args.push('--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader',
  '--ignore-gpu-blocklist', '--enable-gpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader');
else args.push('--disable-webgpu');

export default defineConfig({
  testDir: './gpu-ci',
  outputDir: './gpu-ci-results',
  timeout: 240_000,
  expect: { timeout: 30_000 },
  workers: 1,
  retries: 0,
  reporter: [['list'], ['./gpu-ci/coverage-reporter.mjs']],
  use: {
    browserName: 'chromium',
    channel: 'chromium',
    baseURL: 'http://localhost:4173',
    viewport: { width: 640, height: 360 },
    launchOptions: { args },
    trace: 'retain-on-failure',
  },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: false },
});
