import { test, expect } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { runVisualCapture } from './visual-capture';
import type { CaptureSettings } from './visual-capture-contract';

/** Explicit opt-in; default Playwright testMatch does not include .vpt.ts. */
test('repeat actual playable screenshot in fresh isolated browser contexts', async ({ browser, baseURL }, info) => {
  const backend = process.env.GPU_CI_BACKEND;
  if (backend !== 'webgpu' && backend !== 'webgl2') throw new Error('Explicit backend required');
  const settings: CaptureSettings = { seed: 20261227, backend, quality: 'low', light: 'daylight',
    camera: 'steady', viewport: process.env.VPT_SMOKE === '1' ? { width: 640, height: 360 } : { width: 1920, height: 1080 }, dpr: 1,
    model: { stage: 'legacy-approved', revision: '9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad',
      sha256: 'd86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a' } };
  const out = info.outputPath('vpt');
  await mkdir(out, { recursive: true });
  const run = (directory: string) => runVisualCapture(browser, { settings, baseURL: baseURL!,
    outputDir: join(out, directory), cases: [{ id: 'engine-spawn', tick: 0, hud: true }], tape: () => [] });
  const a = await run('first'), b = await run('second');
  const left = a.captures[0]!, right = b.captures[0]!;
  const comparison = { sameCheckout: a.checkout === b.checkout, sameModel: a.assets.digest === b.assets.digest,
    sameCourse: a.courseSha256 === b.courseSha256, sameTape: a.tapeSha256 === b.tapeSha256,
    sameState: left.stateSha256 === right.stateSha256,
    sameCamera: JSON.stringify(left.frame.camera) === JSON.stringify(right.frame.camera),
    samePixels: left.sha256 === right.sha256, firstSha256: left.sha256, secondSha256: right.sha256 };
  const report = join(out, 'repeatability.json');
  await writeFile(report, JSON.stringify(comparison, null, 2));
  await info.attach('repeatability.json', { path: report, contentType: 'application/json' });
  for (const name of ['first', 'second']) {
    await info.attach(name + '-engine-spawn.png', { path: join(out, name, 'engine-spawn.png'), contentType: 'image/png' });
  }
  expect(comparison).toMatchObject({ sameCheckout: true, sameModel: true, sameCourse: true,
    sameTape: true, sameState: true, sameCamera: true, samePixels: true });
});
