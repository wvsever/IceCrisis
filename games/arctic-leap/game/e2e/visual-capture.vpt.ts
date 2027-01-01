import { test, expect } from '@playwright/test';
import { mkdir, writeFile, join, environment } from './visual-capture-io.mjs';
import { runVisualCapture } from './visual-capture';
import type { Controls } from '../src/simulation/simulation';
import type { CaptureCase, CaptureSettings } from './visual-capture-contract';
import { isDiagnosticView } from '../src/camera/diagnostic-view';
import { diagnosticPresentation } from '../src/camera/diagnostic-presentation';

/** Explicit opt-in; default Playwright testMatch does not include .vpt.ts. */
test('repeat actual playable screenshot in fresh isolated browser contexts', async ({ browser, baseURL }, info) => {
  const backend = environment.GPU_CI_BACKEND;
  if (backend !== 'webgpu' && backend !== 'webgl2') throw new Error('Explicit backend required');
  const stage = environment.VPT_MODEL_STAGE ?? 'legacy';
  if (!['legacy', 'legacy-approved', 'DEV', 'TST'].includes(stage)) throw Error('Unsupported capture stage');
  const staged = stage === 'DEV' || stage === 'TST';
  const model: CaptureSettings['model'] = staged ? {
    stage, selectionCommit: environment.VPT_MODEL_SELECTION_COMMIT,
    revision: environment.VPT_MODEL_REVISION ?? '', sha256: environment.VPT_MODEL_SHA256 ?? '',
  } : { stage: 'legacy-approved', revision: '9459e9e3329bdb04b0bacd0de84122f9ca0b723aba0388b3ecad1d9329cba4ad',
    sha256: 'd86e532d5623f518baa8fa63ea48d09b697bbaf15d3e9cad491f658377c7512a' };
  if (!staged && environment.VPT_MODEL_REVISION && environment.VPT_MODEL_REVISION !== model.sha256)
    throw Error('Requested legacy workflow digest does not match engine model');
  const diagnostic = environment.VPT_DIAGNOSTIC_VIEW;
  if (diagnostic !== undefined && !isDiagnosticView(diagnostic)) throw Error('Unknown diagnostic camera view');
  const presentation = diagnosticPresentation(diagnostic, environment.VPT_DIAGNOSTIC_LIGHT, environment.VPT_DIAGNOSTIC_SURFACE, backend, environment.VPT_DIAGNOSTIC_POSE, environment.VPT_DIAGNOSTIC_ENVIRONMENT);
  const settings: CaptureSettings = { seed: 20261227, backend, quality: 'low', light: 'daylight',
    camera: 'steady', viewport: environment.VPT_SMOKE === '1' ? { width: 640, height: 360 } : { width: 1920, height: 1080 }, dpr: 1,
    model, ...(diagnostic ? { diagnosticView: diagnostic } : {}),
    ...(presentation.light ? { diagnosticLight: presentation.light } : {}),
    ...(presentation.surface ? { diagnosticSurface: presentation.surface } : {}),
    ...(presentation.pose ? { diagnosticPose: presentation.pose } : {}),
    ...(presentation.environment ? { diagnosticEnvironment: presentation.environment } : {}) };
  const out = info.outputPath('vpt');
  if (environment.VPT_PREVIEW_BATCH === '1') {
    if (diagnostic || presentation.light || presentation.surface || presentation.pose || presentation.environment ||
        environment.VPT_CAMERA_BATCH === '1' || environment.VPT_SMOKE === '1')
      throw Error('Daylight preview experiment requires the unchanged full-resolution ordinary views');
    const views = ['left', 'face', 'left'] as const;
    const cases: CaptureCase[] = views.map((view, i) => ({ id: 'preview-' + i, tick: 0, hud: false, diagnosticView: view }));
    await mkdir(out, { recursive: true });
    const run = (directory: string, config: CaptureSettings, selection: CaptureCase[]) =>
      runVisualCapture(browser, {settings:config, baseURL:baseURL!, outputDir:join(out,directory), cases:selection, tape:()=>[]});
    const freshStart = performance.now();
    const fresh: Awaited<ReturnType<typeof run>>[] = [];
    for (const item of cases) fresh.push(await run('fresh-' + item.id, {...settings, diagnosticView:item.diagnosticView},
      [{id:item.id,tick:0,hud:false}]));
    const freshMs = performance.now() - freshStart;
    const reusedStart = performance.now();
    const reused = await run('reused', {...settings, diagnosticView:'left', diagnosticPreviewBatch:true}, cases);
    const reusedMs = performance.now() - reusedStart;
    const matches = reused.captures.map((item, i) => {
      const baseline = fresh[i]!, other = baseline.captures[0]!;
      const binding = (frame: typeof item.frame) => frame.bearProvenance && {...frame.bearProvenance, readiness:null};
      return {id:item.id, samePixels:item.sha256===other.sha256, sameState:item.stateSha256===other.stateSha256,
        sameCamera:JSON.stringify(item.frame.camera)===JSON.stringify(other.frame.camera),
        sameModel:reused.assets.digest===baseline.assets.digest && !!binding(item.frame) && !!binding(other.frame) &&
          JSON.stringify(binding(item.frame))===JSON.stringify(binding(other.frame)),
        sameAnimation:JSON.stringify(item.frame.animation)===JSON.stringify(other.frame.animation),
        reusedSha256:item.sha256, freshSha256:other.sha256};
    });
    const report = {schema:1, freshMs, reusedMs, freshContexts:3, reusedContexts:1, matches};
    await writeFile(join(out,'preview-batch-comparison.json'),JSON.stringify(report,null,2),{flag:'wx'});
    await info.attach('preview-batch-comparison.json',{path:join(out,'preview-batch-comparison.json'),contentType:'application/json'});
    expect(reused.previewBatch?.cameraRedraws).toBe(2);
    expect(matches).toHaveLength(3);
    expect(reused.captures[0]!.sha256).toBe(reused.captures[2]!.sha256);
    for(const match of matches) expect(match).toMatchObject({samePixels:true,sameState:true,sameCamera:true,sameModel:true,sameAnimation:true});
    return;
  }
  if (environment.VPT_CAMERA_BATCH_SEQUENCE === '1' && environment.VPT_CAMERA_BATCH !== '1')
    throw Error('Sequence witness requires VPT_CAMERA_BATCH=1');
  if (environment.VPT_CAMERA_BATCH === '1') {
    // Separate opt-in qualification; each fresh baseline uses the identical
    // fixed-detail batch configuration, but only one view and one context.
    const surface = environment.VPT_CAMERA_BATCH_SURFACE ?? 'geometry';
    if (surface !== 'geometry' && surface !== 'coat') throw Error('Unsupported camera batch witness surface');
    const views = surface === 'coat' ? ['front', 'face', 'front-left-paw', 'left', 'front'] as const : ['front', 'left', 'rear'] as const;
    const sequence = environment.VPT_CAMERA_BATCH_SEQUENCE === '1';
    const pose = environment.VPT_CAMERA_BATCH_POSE;
    if (pose !== undefined && pose !== 'metrics' && pose !== 'skeleton') throw Error('Unsupported batch pose witness');
    if (pose === 'skeleton' && backend !== 'webgl2') throw Error('Skeleton overlay requires explicit WebGL 2');
    const cases: CaptureCase[] = sequence ? [
      { id: 'batch-0', tick: 0, hud: false, diagnosticView: 'front' },
      { id: 'batch-1', tick: 1, hud: false, diagnosticView: 'front' },
      { id: 'batch-2', tick: 1, hud: false, diagnosticView: 'face' },
      { id: 'batch-3', tick: 1, hud: false, diagnosticView: 'front' },
      { id: 'batch-4', tick: 2, hud: false, diagnosticView: 'front' },
      { id: 'batch-5', tick: 2, hud: false, diagnosticView: 'front-left-paw' },
    ] : views.map((view,i) => ({ id: 'batch-' + i, tick: 0, hud: false, diagnosticView: view }));
    const fixed: CaptureSettings = { ...settings, diagnosticView: views[0], diagnosticLight: 'neutral',
      diagnosticSurface: surface, diagnosticEnvironment: 'isolated', diagnosticPose: pose, diagnosticCameraBatch: true, ...(sequence ? { diagnosticCameraSequence: true } : {}) };
    await mkdir(out, { recursive: true });
    const run = (directory: string, selection: typeof cases, config: CaptureSettings) => {
      const last = Math.max(...selection.map(item => item.tick));
      const tape: Controls[] = Array.from({length:last}, () => ({moveX:0,moveZ:1,aimYaw:0,aimPitch:Math.PI/4,
        walk:true,charge:false,cancel:false,catch:false,climb:false}));
      return runVisualCapture(browser, {settings:config, baseURL:baseURL!, outputDir:join(out,directory), cases:selection, tape:()=>tape});
    };
    const reusedStart = performance.now();
    const reused = await run('reused', cases, fixed);
    const reusedMs = performance.now() - reusedStart;
    const freshStart = performance.now();
    const fresh: Awaited<ReturnType<typeof run>>[] = [];
    for (const item of cases) fresh.push(await run('fresh-' + item.id, [item], {...fixed, diagnosticView:item.diagnosticView}));
    const freshMs = performance.now() - freshStart;
    const matches = reused.captures.map((item,i) => {
      const other = fresh[i]!.captures[0]!;
      return {id:item.id, samePixels:item.sha256===other.sha256, sameState:item.stateSha256===other.stateSha256,
        sameCamera:JSON.stringify(item.frame.camera)===JSON.stringify(other.frame.camera),
        sameModel:!!item.frame.bearProvenance && !!other.frame.bearProvenance &&
          reused.assets.digest===fresh[i]!.assets.digest &&
          JSON.stringify({...item.frame.bearProvenance,readiness:null})===JSON.stringify({...other.frame.bearProvenance,readiness:null}),
        sameAnimation:JSON.stringify(item.frame.animation)===JSON.stringify(other.frame.animation),
        reusedSha256:item.sha256,freshSha256:other.sha256};
    });
    const report = {schema:1,surface,sequence,pose:pose ?? null,reusedMs,freshMs,reusedContexts:1,freshContexts:fresh.length,matches};
    await writeFile(join(out,'camera-batch-comparison.json'),JSON.stringify(report,null,2),{flag:'wx'});
    await info.attach('camera-batch-comparison.json',{path:join(out,'camera-batch-comparison.json'),contentType:'application/json'});
    expect(reused.cameraBatch?.cameraRedraws).toBe(cases.length);
    for (const baseline of fresh) expect(baseline.cameraBatch?.cameraRedraws).toBe(1);
    if (pose) {
      expect(reused.captures.every(item=>item.frame.camera?.diagnostic?.pose?.mode===pose)).toBe(true);
      expect(reused.motionAnalysis?.distinctTicks).toBe(sequence ? 3 : 1);
      expect(reused.motionAnalysis?.duplicateTicks).toHaveLength(sequence ? 3 : cases.length-1);
      if (sequence) expect(reused.motionAnalysis?.pairs.length).toBeGreaterThan(0);
    }
    if (sequence) {
      expect(reused.captures.map(item=>item.tick)).toEqual([0,1,1,1,2,2]);
      expect(reused.captures[1]!.sha256).toBe(reused.captures[3]!.sha256);
      expect(reused.captures[0]!.stateSha256).not.toBe(reused.captures[1]!.stateSha256);
      expect(reused.captures[1]!.stateSha256).not.toBe(reused.captures[4]!.stateSha256);
    }
    if (surface === 'coat' && !sequence) {
      expect(reused.captures[0]!.sha256).toBe(reused.captures.at(-1)!.sha256);
      expect(reused.captures[0]!.frame.camera?.diagnostic?.presentation?.coatInputs).toBeDefined();
    }
    for(const match of matches) expect(match).toMatchObject({samePixels:true,sameState:true,sameCamera:true,sameModel:true,sameAnimation:true});
    return;
  }
  await mkdir(out, { recursive: true });
  // Keep the existing default smoke unchanged. Explicit pose review adds
  // consecutive checkpoints without expanding any mandatory workflow.
  const cases = [{ id: 'engine-spawn', tick: 0, hud: !diagnostic }, { id: 'engine-tick-2', tick: 2, hud: false },
    ...(presentation.pose ? [{ id: 'engine-tick-1', tick: 1, hud: false }, { id: 'engine-tick-3', tick: 3, hud: false }] : [])];
  const run = (directory: string) => runVisualCapture(browser, { settings, baseURL: baseURL!,
    outputDir: join(out, directory), cases,
    tape: () => Array.from({ length: presentation.pose ? 3 : 2 }, () => ({ moveX: 0, moveZ: 0, aimYaw: 0, aimPitch: Math.PI / 4,
      walk: false, charge: false, cancel: false, catch: false, climb: false })) });
  const a = await run('first'), b = await run('second');
  const checkpoints = a.captures.map((left, i) => {
    const right = b.captures[i]!;
    return { id: left.id, sameCase: left.id === right.id && left.tick === right.tick && left.hud === right.hud,
      sameState: left.stateSha256 === right.stateSha256,
      sameCamera: JSON.stringify(left.frame.camera) === JSON.stringify(right.frame.camera),
      samePixels: left.sha256 === right.sha256, firstSha256: left.sha256, secondSha256: right.sha256 };
  });
  const comparison = { sameCheckout: a.checkout === b.checkout, sameModel: a.assets.digest === b.assets.digest,
    sameCourse: a.courseSha256 === b.courseSha256, sameTape: a.tapeSha256 === b.tapeSha256, checkpoints };
  const report = join(out, 'repeatability.json');
  await writeFile(report, JSON.stringify(comparison, null, 2));
  await info.attach('repeatability.json', { path: report, contentType: 'application/json' });
  // Playwright copies file attachments. CI already publishes and verifies the
  // canonical originals below each capture-run.json; duplicating them in the
  // attachment directory costs disk I/O, hashing and cleanup. Keep local
  // reporter convenience and both independent CI witness directories.
  if (!environment.CI) {
    for (const name of ['first', 'second']) {
      for (const item of a.captures) await info.attach(name + '-' + item.file, { path: join(out, name, item.file), contentType: 'image/png' });
    }
  }
  expect(comparison).toMatchObject({ sameCheckout: true, sameModel: true, sameCourse: true,
    sameTape: true });
  expect(checkpoints).toHaveLength(cases.length);
  if (presentation.pose) {
    expect(a.motionAnalysis?.pairs.length).toBeGreaterThan(0);
    expect(a.motionAnalysis).toEqual(b.motionAnalysis);
  }
  for (const checkpoint of checkpoints) expect(checkpoint).toMatchObject({ sameCase: true, sameState: true, sameCamera: true, samePixels: true });
});
