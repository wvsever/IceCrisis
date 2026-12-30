import { test } from '@playwright/test';
import { mkdir, writeFile, join, environment } from './visual-capture-io.mjs';
import { runVisualCapture } from './visual-capture';
import type { CaptureSettings } from './visual-capture-contract';
import { ANATOMY_CATALOGUE_VERSION, ANATOMY_SEED, ANATOMY_VIEWPORT,
  selectAnatomyCases, requireAnatomyCamera, anatomyBlocker, requireAnatomyPresentation, requireAnatomyPose, requireAnatomyIsolation, planAnatomyBatch, requireAnatomyBatch } from './bear-anatomy-catalogue';

test('explicit adult bear anatomical catalogue', async ({ browser, baseURL }, info) => {
  const backend = environment.GPU_CI_BACKEND, stage = environment.VPT_MODEL_STAGE;
  if (backend !== 'webgpu' && backend !== 'webgl2') throw Error('Explicit backend required');
  if (stage !== 'legacy-approved' && stage !== 'DEV' && stage !== 'TST') throw Error('Explicit model stage required');
  const model: CaptureSettings['model'] = {
    stage, revision: environment.VPT_ANATOMY_MODEL_REVISION ?? '', sha256: environment.VPT_MODEL_SHA256 ?? '',
    ...(stage === 'legacy-approved' ? {} : { selectionCommit: environment.VPT_MODEL_SELECTION_COMMIT }),
  };
  if (![model.revision, model.sha256].every(x => /^[0-9a-f]{64}$/.test(x)) ||
      (stage !== 'legacy-approved' && !/^[0-9a-f]{40}$/.test(model.selectionCommit ?? '')))
    throw Error('Explicit immutable model identity required');
  const profile = environment.VPT_ANATOMY_PROFILE ?? 'slice';
  const selection = selectAnatomyCases(profile, environment.VPT_ANATOMY_CASE);
  const batch = planAnatomyBatch(profile, selection, environment.VPT_ANATOMY_CAMERA_BATCH);
  const cases = batch?.items ?? selection;
  const viewport = environment.VPT_SMOKE === '1' ? { width: 640, height: 360 } : ANATOMY_VIEWPORT;
  const out = info.outputPath('anatomy');
  await mkdir(out, { recursive: true });
  const results: { id: string; status: 'captured' | 'unsupported' | 'failed'; reason?: string;
    receipt?: string; png?: string; sha256?: string; checkout?: string }[] = [];
  let batchLedger: ReturnType<typeof requireAnatomyBatch> | undefined;
  if (batch) {
    const settings: CaptureSettings = { seed: ANATOMY_SEED, backend, quality: 'low', light: 'daylight',
      camera: 'steady', viewport, dpr: 1, model, diagnosticView: batch.firstView,
      diagnosticLight: 'neutral', diagnosticSurface: batch.surface, diagnosticEnvironment: 'isolated', diagnosticCameraBatch: true };
    try {
      const result = await runVisualCapture(browser, { settings, baseURL: baseURL!,
        outputDir: join(out, batch.directory), cases: batch.cases, tape: () => [] });
      batchLedger = requireAnatomyBatch(batch, result);
      for (const frame of result.captures) results.push({ id: frame.id, status: 'captured', checkout: result.checkout,
        receipt: batch.directory + '/capture-run.json', png: batch.directory + '/' + frame.file, sha256: frame.sha256 });
    } catch (error) {
      // Preserve engine failure and original partial files, but accept no partial batch.
      for (const item of cases) results.push({ id: item.id, status: 'failed', reason: String(error) });
    }
  } else for (const item of cases) {
    const blocker = anatomyBlocker(item, backend);
    if (blocker) {
      results.push({ id: item.id, status: 'unsupported', reason: blocker });
      continue;
    }
    const settings: CaptureSettings = {
      seed: ANATOMY_SEED, backend, quality: 'low', light: 'daylight',
      camera: item.profile, viewport, dpr: 1, model,
      ...(item.view ? { diagnosticView: item.view } : {}),
      ...(item.diagnosticLight ? { diagnosticLight: item.diagnosticLight } : {}),
      ...(item.diagnosticSurface ? { diagnosticSurface: item.diagnosticSurface } : {}),
      ...(item.diagnosticPose ? { diagnosticPose: item.diagnosticPose } : {}),
      ...(item.diagnosticEnvironment ? { diagnosticEnvironment: item.diagnosticEnvironment } : {}),
    };
    try {
      const result = await runVisualCapture(browser, { settings, baseURL: baseURL!,
        outputDir: join(out, item.id), cases: [{ id: item.id, tick: item.tick, hud: item.hud }], tape: () => [] });
      const frame = result.captures[0];
      if (!frame || result.captures.length !== 1 || frame.id !== item.id) throw Error('Missing exact case receipt');
      requireAnatomyCamera(item, frame.frame.camera);
      requireAnatomyPresentation(item, frame.frame.camera);
      requireAnatomyPose(item, frame.frame.camera);
      requireAnatomyIsolation(item, frame.frame.camera);
      results.push({ id: item.id, status: 'captured', checkout: result.checkout,
        receipt: item.id + '/capture-run.json', png: item.id + '/' + frame.file, sha256: frame.sha256 });
    } catch (error) {
      results.push({ id: item.id, status: 'failed', reason: String(error) });
    }
  }
  const index = { catalogueVersion: ANATOMY_CATALOGUE_VERSION, profile, model, backend,
    seed: ANATOMY_SEED, viewport, dpr: 1, baseLight: 'daylight', quality: 'low',
    ...(batch ? { execution: { mode: 'experimental-camera-batch', surface: batch.surface, directory: batch.directory,
      receipt: batch.directory + '/capture-run.json', ...(batchLedger ? { ledger: batchLedger } : {}) } } : {}),
    complete: results.length === cases.length && results.every(r => r.status === 'captured'),
    limitations: ['Preview is perspective/daylight; reference cases use vpt-neutral-v1 perspective, not neutral orthographic evidence',
      'Isolated cases suppress scenery with a fixed linear background, not calibrated studio color',
      'Spawn checkpoint is not a verified neutral anatomical pose; pose contacts are CPU shading/sole proxies', 'Frustum inclusion is not mesh visibility',
      'No artistic or production acceptance'], cases, results };
  await writeFile(join(out, 'anatomy-index.json'), JSON.stringify(index, null, 2), { flag: 'wx' });
  await info.attach('anatomy-index.json', { path: join(out, 'anatomy-index.json'), contentType: 'application/json' });
  if (!index.complete) throw Error('Incomplete anatomy profile; see anatomy-index.json');
});
