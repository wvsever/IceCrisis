// Playwright plus the Chromium flags that give real software WebGPU (SwiftShader Vulkan) without a GPU.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

export function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try { return require('playwright'); } catch {
    return require(join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright'));
  }
}

const BASE = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
export const FLAGS = {
  webgpu: [...BASE, '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader'],
  webgl2: [...BASE, '--disable-webgpu', '--disable-features=WebGPU,WebGPUService'],
};

/** The full Chromium build needs a display even here; run under xvfb-run. */
export function launch(kind, { hardware = false } = {}) {
  return loadPlaywright().chromium.launch({
    executablePath: process.env.AF_CHROMIUM || undefined, channel: process.env.AF_CHROMIUM ? undefined : 'chromium',
    headless: !hardware, args: hardware ? [] : FLAGS[kind],
  });
}
