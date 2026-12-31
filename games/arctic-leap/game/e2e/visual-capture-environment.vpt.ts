import { test, expect } from '@playwright/test';
import { mkdir, writeFile, join, environment } from './visual-capture-io.mjs';
import { sha256 } from './runtime-evidence.mjs';
import { runVisualCapture } from './visual-capture';
import type { CaptureSettings } from './visual-capture-contract';
import { divergence } from './replay-contract';
import { modelsFor } from '../src/assets/ids';
import { ENV_CATALOGUE_VERSION, ENV_UNSUPPORTED, environmentSlice, planEnvironment, observeEnvironmentCase } from './visual-capture-environment';

test('environmental visual capture: explicit bounded slice', async ({ browser, baseURL }, info) => {
  const slice = environmentSlice(environment.VPT_ENV_SLICE ?? 'landscape-daylight-low');
  const backend = environment.GPU_CI_BACKEND;
  if (backend !== 'webgpu' && backend !== 'webgl2') throw Error('Explicit backend required');
  const stage = environment.VPT_MODEL_STAGE ?? 'legacy';
  if (!['legacy', 'legacy-approved', 'DEV', 'TST'].includes(stage)) throw Error('Unsupported capture stage');
  const staged = stage === 'DEV' || stage === 'TST';
  const model: CaptureSettings['model'] = staged ? {
    stage, selectionCommit: environment.VPT_MODEL_SELECTION_COMMIT,
    revision: environment.VPT_MODEL_REVISION ?? '', sha256: environment.VPT_MODEL_SHA256 ?? '',
  } : {
    stage: 'legacy-approved', revision: '9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad',
    sha256: 'd86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a',
  };
  if (!staged && ((environment.VPT_MODEL_REVISION && environment.VPT_MODEL_REVISION !== model.sha256) ||
      (environment.VPT_MODEL_SHA256 && environment.VPT_MODEL_SHA256 !== model.sha256)))
    throw Error('Requested legacy model differs from catalogue model');
  const settings: CaptureSettings = { seed: slice.seed, backend, quality: slice.quality, light: slice.light,
    camera: slice.camera, viewport: environment.VPT_SMOKE === '1' ? { width: 640, height: 360 } :
      { width: 1920, height: 1080 }, dpr: 1, model };
  const out = info.outputPath('environment');
  await mkdir(out, { recursive: true });
  const plan = planEnvironment(slice);
  // Persist the intended case set even if actual startup/capture fails.
  const expectedPaths = modelsFor(plan.course).flatMap(id => ['models/' + id + '.glb', 'models/' + id + '.levels']);
  const planReceipt = { version: ENV_CATALOGUE_VERSION, slice, settings, cases: plan.cases, unsupported: ENV_UNSUPPORTED, expectedPaths };
  await writeFile(join(out, 'environment-plan.json'), JSON.stringify(planReceipt, null, 2), { flag: 'wx' });
  const result = await runVisualCapture(browser, { settings, cases: plan.cases, baseURL: baseURL!,
    outputDir: join(out, 'originals'), tape: course => {
      // Permit only the existing replay numeric tolerance, not materially different geometry.
      expect(divergence(course, plan.course, 'course'), 'browser course matches independent plan').toBeNull();
      return plan.tape;
    } });
  expect(result.captures.map(c => c.id).sort()).toEqual(plan.cases.map(c => c.id).sort());
  const observedCourse = result.replayWitness.observedCourse;
  const observations = new Map(result.captures.map(c => [c.id, observeEnvironmentCase(
    plan.cases.find(item => item.id === c.id)!, observedCourse, c.frame.state)]));
  // Stable comparison identity: backend/quality/light variants are deliberately
  // separate. Never demand cross-backend pixel equality.
  const index = {
    version: ENV_CATALOGUE_VERSION, slice, checkout: result.checkout, settings,
    planSha256: sha256(JSON.stringify(planReceipt)),
    courseSha256: result.courseSha256, tapeSha256: result.tapeSha256,
    assetsDigest: result.assets.digest, engineReceipt: 'originals/capture-run.json',
    cases: result.captures.map(c => ({
      id: c.id, tick: c.tick, hud: c.hud, file: 'originals/' + c.file, sha256: c.sha256,
      bytes: c.bytes, width: c.width, height: c.height, stateSha256: c.stateSha256,
      camera: c.frame.camera, actualBackend: c.frame.graphics.backend,
      intendedTargets: plan.cases.find(item => item.id === c.id)!.targets,
      witness: plan.cases.find(item => item.id === c.id)!.witness ?? null,
      observedWitness: observations.get(c.id) ?? null,
      observationSource: 'captured-browser-course-and-checkpoint-state',
      visualDisposition: 'unreviewed',
    })), unsupported: ENV_UNSUPPORTED,
    limitations: ['Intended features may be occluded or absent; inspect original PNGs.',
      'Observed witnesses derive from actual browser course and captured simulation state, not GPU visibility or effect activation.'],
      'No cross-backend pixel equivalence, artistic acceptance or physical GPU performance claim.'],
  };
  await writeFile(join(out, 'environment-index.json'), JSON.stringify(index, null, 2), { flag: 'wx' });
  const lines = ['# Environmental capture index', '', 'Slice: ' + slice.id + ' / ' + backend,
    'Checkout: ' + result.checkout, '', 'Visual disposition: UNREVIEWED', ''];
  for (const c of index.cases) lines.push('- [' + c.id + '](' + c.file + ') — tick ' + c.tick + ', SHA-256 ' + c.sha256);
  lines.push('', 'See environment-index.json for comparison identity and unsupported cases.');
  await writeFile(join(out, 'index.md'), lines.join('\n') + '\n', { flag: 'wx' });
});
