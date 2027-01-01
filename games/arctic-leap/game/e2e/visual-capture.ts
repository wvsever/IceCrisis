/** Browser-only test orchestration. Never imported by the game bundle. */
import type { Browser, Page } from '@playwright/test';
import { mkdir, readFile, writeFile, join, checkoutHead, environment, resolveCaptureStage, captureWorkerResources } from './visual-capture-io.mjs';
import type { DebugView } from '../src/game';
import { MODEL_IDS, modelsFor } from '../src/assets/ids';
import { generateCourse } from '../src/world/generate';
import { decorate } from '../src/world/decoration';
import type { Course } from '../src/simulation/course';
import type { Controls } from '../src/simulation/simulation';
import { courseProfile } from '../src/world/generate';
import { canonicalTape, divergence, requireGameplayBackend } from './replay-contract';
import { driveTape, startReplay } from './replay-harness';
import { buildCaptureReplayWitness } from './capture-replay-witness';
import { analyzeCapturedMotion } from './visual-capture-motion';
import { poseMeasurements } from '../src/rendering/diagnostic-bear-pose';
import { ISOLATED_BACKGROUND } from '../src/rendering/diagnostic-isolation';
import { sha256, verifyAssetReceipts, requireExactHead, writeRuntimeEvidence, captureBuildInventory, type AssetReceipt } from './runtime-evidence.mjs';
import { packagedAssets } from './packaged-assets.mjs';
import { CAPTURE_PROTOCOL, validateCapturePlan, verifyPng, requireStagedCaptureManifest, type CaptureSettings, type CaptureCase } from './visual-capture-contract';

import { servedPath, verifyServedFile, type ServedResponse } from './served-build.mjs';
import { UnsupportedCaptureError } from './capture-eligibility';

type CaptureWindow = Window & { arcticLeap: DebugView; gpu10Context(): string; gpu10Presentation(): Promise<void> };
const bearPath = 'models/polar-bear-cub.glb';

async function snapshot(page: Page) {
  return page.evaluate(async () => {
    const h = window as unknown as CaptureWindow, view = h.arcticLeap;
    const canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
    if (!canvas) throw new Error('Missing actual gameplay canvas');
    const bearProvenance = await view.bearProvenance();
    const graphics = view.graphics(), drawn = view.drawn();
    return {
      state: structuredClone(view.state()), camera: view.renderedCamera()?.latest ?? null,
      animation: view.bearAnimation?.() ?? null,
      aim: view.aim(), desiredCamera: view.desiredCamera(), graphics, bearProvenance,
      context: h.gpu10Context(),
      viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      drawn: { quality: drawn.quality, renderer: drawn.renderer, hair: null,
        width: canvas.width, height: canvas.height, main: drawn.passes.main, mirror: drawn.passes.mirror },
    };
  });
}
type Snapshot = Awaited<ReturnType<typeof snapshot>>;

function requireFrame(frame: Snapshot, settings: CaptureSettings, tick: number) {
  requireGameplayBackend(settings.backend, frame.graphics.backend, frame.context, frame.graphics.phase);
  if (!frame.bearProvenance || frame.bearProvenance.tick !== tick || frame.bearProvenance.instance.source.glbSha256 !== settings.model.sha256)
    throw Error('Missing or wrong decoded bear instance at capture checkpoint');
  if (frame.graphics.gpuFailure || frame.graphics.lastDeviceLoss ||
      frame.graphics.gpuStage !== 'ready' || !(Number(frame.graphics.gpuFramesCompleted) > 0) || !(Number(frame.graphics.nodePresentedFrames) > 0))
    throw new Error('GPU frame not completed or device lost');
  if (frame.state.tick !== tick || frame.camera?.tick !== tick || frame.camera.mode !== frame.state.bear.mode ||
      frame.drawn.main.calls <= 0 || frame.drawn.main.triangles <= 0)
    throw new Error('Missing matching rendered frame at tick ' + tick);
  const diagnostic = frame.camera.diagnostic;
  if (settings.diagnosticView !== diagnostic?.view ||
      (diagnostic && (!diagnostic.targetProjection.inFrustum ||
        !diagnostic.targetProjection.ndc || diagnostic.targetProjection.ndc.slice(0, 2).some(v => Math.abs(v) > 1e-6))))
    throw Error('Missing or mismatched presented diagnostic camera');
  if (diagnostic) {
    const presentation = diagnostic.presentation, mode = settings.diagnosticSurface ?? 'coat';
    if (!presentation || presentation.surface !== mode ||
        presentation.light.profile !== (settings.diagnosticLight === 'neutral' ? 'vpt-neutral-v1' : settings.light) ||
        (mode === 'coat' ? presentation.shellLayers <= 0 : presentation.shellLayers !== 0 || presentation.furLocks !== 0) ||
        (mode === 'wireframe' && presentation.meshes.some(mesh => !mesh.wireframe)))
      throw Error('Presented diagnostic surface or lighting does not match requested mode');
    if (settings.diagnosticCameraBatch && mode === 'coat') {
      const inputs = presentation.coatInputs, coat = frame.bearProvenance.coat;
      if (!inputs || !coat || !Number.isSafeInteger(inputs.layers) || inputs.layers <= 0 ||
          inputs.layers !== presentation.shellLayers || inputs.layers !== coat.shellLayers || inputs.layers !== coat.shellBudget ||
          inputs.pipeline !== 'webgpu-tsl' ||
          ![inputs.wet, inputs.wetLine, inputs.snow, inputs.coatSnow, inputs.bounce, inputs.lap,
            ...inputs.ground, ...inputs.sea].every(Number.isFinite))
        throw Error('Missing or inconsistent fixed batch coat inputs');
    }
    const isolation = diagnostic.isolation;
    if (isolation?.mode !== settings.diagnosticEnvironment || (isolation && (!isolation.fogDisabled ||
        !isolation.environmentLightingRetained || !isolation.visibleBearRoot || isolation.hiddenRootCount <= 0 ||
        isolation.visibleOverlay !== (settings.diagnosticPose === 'skeleton') ||
        isolation.backgroundLinearRGB.length !== 3 || isolation.backgroundLinearRGB.some(value => value !== ISOLATED_BACKGROUND) ||
        frame.drawn.mirror.calls !== 0 || frame.drawn.mirror.triangles !== 0)))
      throw Error('Missing or inconsistent isolated bear presentation');
    const pose = diagnostic.pose;
    if (pose?.mode !== settings.diagnosticPose || (pose && (pose.joints.length === 0 || pose.limbs.length !== 4 ||
        pose.pawContacts.length !== 4 || !pose.clips.length || (pose.mode === 'skeleton' ? pose.overlaySegments <= 0 : pose.overlaySegments !== 0))))
      throw Error('Missing or mismatched presented pose diagnostics');
  }
  if (frame.desiredCamera.profile !== settings.camera || frame.drawn.quality !== settings.quality ||
      frame.viewport.width !== settings.viewport.width || frame.viewport.height !== settings.viewport.height ||
      frame.viewport.dpr !== settings.dpr ||
      frame.drawn.width !== settings.viewport.width * settings.dpr ||
      frame.drawn.height !== settings.viewport.height * settings.dpr)
    throw new Error('Observed presentation differs from requested capture settings');
}

/** Keep timing counters out of reproducibility comparisons; the original diagnostic
 * receipt retains them. State and presented camera must not advance during capture. */
function stableFrame(frame: Snapshot) {
  return { state: frame.state, camera: frame.camera, animation: frame.animation, desiredCamera: frame.desiredCamera,
    aim: frame.aim, context: frame.context, viewport: frame.viewport, drawn: frame.drawn, bearProvenance: frame.bearProvenance,
    backend: frame.graphics.backend, completed: frame.graphics.gpuFramesCompleted ?? null };
}

/** Playwright's own style option adds an inline <style>, which the content
 * policy of the built game refuses. A constructed sheet needs no exception. */
async function screenshot(page: Page, css: string) {
  const sheet = await page.evaluateHandle(css => {
    const added = new CSSStyleSheet();
    added.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, added];
    return added;
  }, css);
  try {
    // Full-resolution software compositor readback can exceed the normal page
    // operation budget. Keep a finite per-image deadline and the caller's
    // existing test/job deadlines; never retry or skip a failed checkpoint.
    return await page.screenshot({ type: 'png', scale: 'device', timeout: 90_000 });
  } finally {
    await sheet.evaluate(added => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(other => other !== added);
    });
    await sheet.dispose();
  }
}

export interface CaptureRun {
  settings: CaptureSettings;
  cases: readonly CaptureCase[];
  /** Ordinary DOM input tape. No runtime pose/state injection. Empty means spawn only. */
  tape(course: Course): readonly Controls[];
  outputDir: string;
  baseURL: string;
}

/** One isolated browser context per run. Caller owns browser launch and outer
 * deadline; capture files never overwrite an earlier run. */
export async function runVisualCapture(browser: Browser, run: CaptureRun) {
  const settings = structuredClone(run.settings);
  const base = new URL(run.baseURL);
  if (base.protocol !== 'http:' || !['localhost', '127.0.0.1'].includes(base.hostname) || base.pathname !== '/' ||
      base.username || base.password || base.search || base.hash)
    throw new Error('Capture requires a local verified game preview origin');
  const actualHead = checkoutHead();
  requireExactHead(environment.HEAD_SHA ?? '', actualHead);
  await mkdir(run.outputDir, { recursive: false });
  const errors: string[] = [], receipts: Promise<AssetReceipt>[] = [];
  let context: Awaited<ReturnType<Browser['newContext']>> | undefined;
  const started = performance.now();
  const resourcesAtStart = captureWorkerResources();
  let phaseStarted = started;
  const phases: { name: string; elapsedMs: number }[] = [];
  const images: { id: string; screenshotMs: number; verificationAndWriteMs: number; bytes: number }[] = [];
  let stage = 'preflight';
  const enter = (next: string) => {
    const now = performance.now();
    phases.push({ name: stage, elapsedMs: now - phaseStarted });
    stage = next;
    phaseStarted = now;
  };
  let completed = false, unsupported = false;
  let startupProfile: { game: ReturnType<NonNullable<DebugView['startupTiming']>> | null;
    firstPresentation: NonNullable<ReturnType<DebugView['drawn']>['webgpuStartup']> | null } | null = null;
  const assertHealthy = () => { if (errors.length) throw new Error(errors.join('\n')); };
  try {
    const cases = validateCapturePlan(settings, run.cases);
    enter('static-assets');
    const plannedCourse = generateCourse(settings.seed);
    const expectedPaths = modelsFor(plannedCourse).flatMap(id => ['models/' + id + '.glb', 'models/' + id + '.levels']);
    // Independent of the browser and its scene witness. Decoration uses
    // separate random streams, so skipping drift ice cannot change near bergs.
    const expectedSceneIds = ['polar-bear-cub', ...plannedCourse.floes.map(floe => floe.model),
      ...plannedCourse.fish.map(() => 'arctic-fish'), ...decorate(plannedCourse, 0).nearBergs.map(() => 'iceberg')];
    // The requested immutable revision must match the owner register, not
    // merely be a syntactically valid but unrelated digest.
    const staged = settings.model.stage === 'DEV' || settings.model.stage === 'TST' ? settings.model.stage : undefined;
    const directory = staged ? '../dist-staged/' + staged.toLowerCase() + '/' : '../dist/';
    if (!staged) {
      const register = await readFile(new URL('../../docs/owner-approved-models.md', import.meta.url), 'utf8');
      const bearRows = register.split('\n').filter(line => /^\|\s*`polar-bear-cub\.glb`\s*\|/.test(line));
      const row = bearRows[0]?.split('|').slice(1, -1).map(cell => cell.trim().replace(/^`|`$/g, ''));
      if (bearRows.length !== 1 || row?.[1] !== settings.model.sha256 || row?.[2] !== settings.model.revision)
        throw new Error('Requested legacy model identity does not match owner register');
    }
    // The full inventory already hashes every exact static asset. Reuse those
    // observations for the initial asset check; retain the independent final
    // inventory in writeRuntimeEvidence and the actual browser response checks.
    const frozenBuild = await captureBuildInventory(actualHead, staged);
    const frozenFiles = new Map(frozenBuild.files.map(file => [file.path, file]));
    const packagedFiles = MODEL_IDS.flatMap(id => ['models/' + id + '.glb', 'models/' + id + '.levels']).map(path => {
      const file = frozenFiles.get(path);
      if (!file || file.bytes <= 0) throw Error('Missing or empty static asset: ' + path);
      return file;
    });
    const files = packagedFiles.filter(file => expectedPaths.includes(file.path));
    if (files.find(file => file.path === bearPath)?.sha256 !== settings.model.sha256)
      throw new Error('Requested bear SHA-256 differs from static build');
    const stageBytes = await readFile(new URL(directory + 'build-stage.json', import.meta.url));
    const stageDigest = sha256(stageBytes);
    if (frozenFiles.get('build-stage.json')?.sha256 !== stageDigest)
      throw Error('Stage receipt changed after initial inventory');
    const stageManifest: unknown = JSON.parse(new TextDecoder().decode(stageBytes));
    if (staged) {
      enter('stage-resolution');
      const resolved = await resolveCaptureStage(staged, settings.model.selectionCommit!, actualHead);
      enter('stage-manifest-verification');
      requireStagedCaptureManifest(stageManifest, resolved, settings.model, actualHead, packagedAssets(frozenBuild.files));
    } else {
      const legacy = stageManifest as Record<string, unknown>;
      if (legacy?.schemaVersion !== 1 || legacy.stage !== 'LEGACY' || legacy.releaseEligible !== false ||
          legacy.qualification !== 'UNVERIFIED') throw Error('Expected non-release legacy static build receipt');
    }
    const servedResponses: ServedResponse[] = [];
    enter('browser-startup');
    context = await browser.newContext({ baseURL: base.href, viewport: settings.viewport,
      deviceScaleFactor: settings.dpr, reducedMotion: 'no-preference', serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    page.on('pageerror', error => errors.push('pageerror: ' + error.message));
    page.on('crash', () => errors.push('browser page crashed'));
    page.on('console', message => {
      if (message.type() === 'error' || /shader error|validation error|device lost/i.test(message.text()))
        errors.push('console: ' + message.text());
    });
    page.on('requestfailed', request => errors.push('request failed: ' + request.url() + ' ' + request.failure()?.errorText));
    // All HTTP responses, including dynamic modules, pass through this gate
    // before Chromium can parse or decode them. Service workers are blocked.
    await context.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (['data:', 'blob:'].includes(url.protocol)) return route.continue();
      try {
        if (request.method() !== 'GET' || request.redirectedFrom()) throw Error('Unexpected method or redirect');
        const type = request.resourceType(), path = servedPath(url.href, base.origin, type);
        const file = frozenFiles.get(path);
        if (!file) throw Error('Unexpected runtime resource: ' + path);
        if (servedResponses.length >= 512) throw Error('Runtime response ledger limit');
        const response = await route.fetch({ maxRedirects: 0, timeout: 30_000 });
        try {
          const body = await response.body();
          verifyServedFile(file, path, response.status(), body);
          const headers = response.headers();
          delete headers['content-encoding']; delete headers['content-length']; delete headers['transfer-encoding'];
          servedResponses.push({ path, type, status: response.status(), bytes: body.byteLength, sha256: file.sha256 });
          // verifyServedFile has just hashed these actual bytes and required
          // equality with file.sha256. Do not hash the identical buffer again.
          await route.fulfill({ status: response.status(), headers, body });
        } finally { await response.dispose(); }
      } catch (error) {
        errors.push('served build: ' + String(error));
        await route.abort().catch(() => {});
      }
    });
    page.on('response', response => {
      const url = new URL(response.url());
      if (!/\.(glb|levels)$/i.test(url.pathname)) return;
      const path = url.pathname.slice(1) + url.search, status = response.status();
      receipts.push(response.body().then(body => ({ path, status, bytes: body.byteLength, sha256: sha256(body) }))
        .catch(error => ({ path, status, bytes: -1, sha256: '', error: String(error) })));
    });
    await page.addInitScript(() => {
      // Read-only observation of the actual canvas lifecycle, including a loss
      // followed by a rapid restoration between snapshot calls.
      document.addEventListener('webglcontextlost', () => console.error('visual capture: WebGL context lost'), true);
    });
    // Bind the actual preview origin to the verified local stage receipt.
    const servedStage = await context.request.get(new URL('build-stage.json', base).href, { maxRedirects: 0 });
    if (servedStage.status() !== 200 || sha256(await servedStage.body()) !== stageDigest)
      throw Error('Preview stage receipt differs from selected static build');
    enter('game-startup');
    const startupBegan = performance.now();
    const { identity, expectedCourse } = await startReplay(page, { seed: settings.seed, quality: settings.quality,
      light: settings.light, expectedBackend: settings.backend,
      backendParameters: { backend: settings.backend, camera: settings.camera,
        ...(settings.diagnosticView ? { vptCamera: settings.diagnosticView } : {}),
        ...(settings.diagnosticLight ? { vptLight: settings.diagnosticLight } : {}),
        ...(settings.diagnosticSurface ? { vptSurface: settings.diagnosticSurface } : {}),
        ...(settings.diagnosticPose ? { vptPose: settings.diagnosticPose } : {}),
        ...(settings.diagnosticEnvironment ? { vptEnvironment: settings.diagnosticEnvironment } : {}),
        ...(settings.diagnosticCameraBatch ? { vptCameraBatch: '1' } : {}),
        ...(settings.diagnosticCameraSequence ? { vptCameraSequence: '1' } : {}),
        ...(settings.diagnosticPreviewBatch ? { vptPreviewBatch: '1' } : {}) } });
    const startupMs = performance.now() - startupBegan;
    // Keep nondeterministic wall-clock observations outside the replay evidence.
    // The existing first-presentation recorder already observes the GPU fences.
    try {
      startupProfile = await page.evaluate(() => {
        const view = (window as unknown as CaptureWindow).arcticLeap;
        return { game: view.startupTiming?.() ?? null, firstPresentation: view.drawn().webgpuStartup ?? null };
      });
    } catch (error) { console.warn('VPT startup profile unavailable: ' + String(error)); }
    const captureBegan = performance.now();
    let cameraRedraws = 0;
    let sessionModel: ReturnType<typeof modelBinding> | undefined;
    function modelBinding(frame: Snapshot) {
      const proof = frame.bearProvenance;
      return proof ? { instance: proof.instance, coat: proof.coat, surface: proof.surface, sceneAssets: proof.sceneAssets } : null;
    }
    enter('loaded-asset-verification');
    const assetReceipts = await Promise.all(receipts);
    const assets = verifyAssetReceipts(expectedPaths, assetReceipts, files);
    if (assets.files.find(file => file.path === bearPath)?.sha256 !== settings.model.sha256)
      throw new Error('Actual loaded bear differs from requested model');
    assertHealthy();
    const planned = run.tape(identity.course), lastTick = cases.at(-1)!.tick;
    if (settings.diagnosticCameraSequence && planned.length !== lastTick) throw Error('Camera sequence requires exact replay tape length');
    if ((settings.diagnosticPreviewBatch || (settings.diagnosticCameraBatch && !settings.diagnosticCameraSequence)) && planned.length !== 0) throw Error('Camera batch requires empty replay tape');
    if (planned.length < lastTick) throw new Error('Capture checkpoint exceeds tape');
    const tape = lastTick ? canonicalTape(planned.slice(0, lastTick)) : [];
    const tapeSha256 = sha256(JSON.stringify(tape)), courseSha256 = sha256(JSON.stringify(identity.course));
    const captures: { id: string; tick: number; hud: boolean; file: string; bytes: number;
      sha256: string; width: number; height: number; stateSha256: string; frame: Snapshot; diagnosticView?: CaptureCase['diagnosticView'] }[] = [];
    enter('replay-and-capture');
    const at = async (tick: number) => {
      // Freeze the invariant per checkpoint, not per session; ordinary replay
      // legitimately changes pose/weather between checkpoints.
      let frozen: Snapshot | undefined;
      // The replay scheduler is stopped at this tick. Native GPU submission was
      // awaited by the harness. WebGL finish drains actual submitted GPU work.
      await page.evaluate(async () => {
        await document.fonts.ready;
        const h = window as unknown as CaptureWindow;
        if (h.arcticLeap.graphics().backend === 'webgl2') {
          const gl = document.querySelector<HTMLCanvasElement>('#game canvas')?.getContext('webgl2');
          if (!gl || gl.isContextLost()) throw new Error('WebGL context unavailable');
          // gl.finish drains submitted work even in a static or occluded page.
          // Native RAF pacing belongs only to replay ticks, not still captures:
          // the compositor may stop issuing RAF for an unchanged diagnostic view.
          gl.finish();
          if (gl.isContextLost()) throw new Error('WebGL context lost during frame completion');
        }
      });
      for (const item of cases.filter(c => c.tick === tick)) {
        assertHealthy();
        const caseSettings = item.diagnosticView ? { ...settings, diagnosticView: item.diagnosticView } : settings;
        if (settings.diagnosticCameraBatch) {
          enter('camera-prepare:' + item.id);
          const prior = await snapshot(page);
          if (!frozen) {
            requireFrame(prior, settings, tick);
            if (sessionModel === undefined) sessionModel = modelBinding(prior);
            else if (divergence(sessionModel, modelBinding(prior), 'camera-batch-model', 0))
              throw Error('Camera batch model binding changed between checkpoints');
            frozen = prior;
          }
          // Use the identical camera-only submission path for every original,
          // including the first/same-angle frame in a fresh context. This avoids
          // comparing a startup render with a camera-only redraw.
          {
            enter('camera-redraw:' + item.id);
            const completed = prior.graphics.gpuFramesCompleted ?? 0;
            await page.evaluate(({ view, tick }) => {
              const select = (window as unknown as CaptureWindow).arcticLeap.selectDiagnosticView;
              if (!select || !view) throw Error('Missing authorized camera batch command');
              select(view, tick);
            }, { view: item.diagnosticView, tick });
            await page.waitForFunction(({ view, completed, tick }) => {
              const api = (window as unknown as CaptureWindow).arcticLeap, graphics = api.graphics();
              if (graphics.phase !== 'ready' || graphics.gpuFailure || graphics.lastDeviceLoss)
                throw Error('Camera batch graphics failure');
              if (api.state().tick !== tick) throw Error('Replay advanced during camera redraw');
              const presented = api.renderedCamera()?.latest;
              return presented?.tick === tick && presented.diagnostic?.view === view &&
                (graphics.gpuFramesCompleted ?? 0) > completed;
            }, { view: item.diagnosticView, completed, tick }, { polling: 50, timeout: 60_000 });
            cameraRedraws++;
          }
          if (settings.backend === 'webgl2') await page.evaluate(() => {
            const gl = document.querySelector<HTMLCanvasElement>('#game canvas')?.getContext('webgl2');
            if (!gl || gl.isContextLost()) throw Error('Camera batch WebGL context unavailable');
            gl.finish();
          });
        }
        if (settings.diagnosticPreviewBatch && captures.length > 0) {
          enter('preview-redraw:' + item.id);
          const prior = await snapshot(page);
          const completed = prior.graphics.gpuFramesCompleted ?? 0;
          await page.evaluate(view => {
            const select = (window as unknown as CaptureWindow).arcticLeap.selectDiagnosticView;
            if (!select || !view) throw Error('Missing authorized preview command');
            select(view, 0);
          }, item.diagnosticView);
          await page.waitForFunction(({ view, completed }) => {
            const api = (window as unknown as CaptureWindow).arcticLeap, graphics = api.graphics();
            if (graphics.phase !== 'ready' || graphics.gpuFailure || graphics.lastDeviceLoss || api.state().tick !== 0)
              throw Error('Preview batch lost frozen gameplay or renderer');
            return api.renderedCamera()?.latest?.diagnostic?.view === view &&
              (graphics.gpuFramesCompleted ?? 0) === completed + 1;
          }, { view: item.diagnosticView, completed }, { polling: 50, timeout: 60_000 });
          if (settings.backend === 'webgl2') await page.evaluate(() => {
            const gl = document.querySelector<HTMLCanvasElement>('#game canvas')?.getContext('webgl2');
            if (!gl || gl.isContextLost()) throw Error('Preview WebGL context unavailable');
            gl.finish();
          });
          cameraRedraws++;
        }
        enter('capture:' + item.id);
        const before = await snapshot(page);
        requireFrame(before, caseSettings, tick);
        if (settings.diagnosticPreviewBatch && captures.length > 0) {
          const first = captures[0]!.frame;
          if (divergence({state:first.state, aim:first.aim}, {state:before.state, aim:before.aim}, 'preview-frozen-state', 0))
            throw Error('Preview redraw changed authoritative gameplay or input');
        }
        if (frozen) {
          const invariant = (frame: Snapshot) => ({ state: frame.state, animation: frame.animation,
            // Readiness is checked per capture; submission counts advance on each redraw.
            aim: frame.aim, bearProvenance: frame.bearProvenance && { ...frame.bearProvenance, readiness: null }, coatInputs: frame.camera?.diagnostic?.presentation?.coatInputs ?? null,
            pose: frame.camera?.diagnostic?.pose ? poseMeasurements(frame.camera.diagnostic.pose) : null,
            viewport: frame.viewport, context: frame.context,
            backend: frame.graphics.backend, desiredCamera: frame.desiredCamera });
          const changed = divergence(invariant(frozen), invariant(before), 'frozen-camera-batch', 0);
          if (changed) throw Error('Camera batch changed frozen pose or model: ' + changed);
        }
        const screenshotStarted = performance.now();
        const bytes = await screenshot(page, '#stats { visibility: hidden !important; }' +
          (item.hud ? '' : '#game > :not(canvas) { visibility: hidden !important; }'));
        const screenshotMs = performance.now() - screenshotStarted;
        const verificationStarted = performance.now();
        const after = await snapshot(page);
        requireFrame(after, caseSettings, tick);
        const changed = divergence(stableFrame(before), stableFrame(after), 'capture', 0);
        if (changed) throw new Error('Frame changed during capture: ' + changed);
        assertHealthy();
        const { width, height } = before.drawn;
        verifyPng(bytes, width, height);
        const file = item.id + '.png';
        await writeFile(join(run.outputDir, file), bytes, { flag: 'wx' });
        captures.push({ ...item, file, bytes: bytes.byteLength, sha256: sha256(bytes), width, height,
          stateSha256: sha256(JSON.stringify(before.state)), frame: before });
        images.push({ id: item.id, screenshotMs, verificationAndWriteMs: performance.now() - verificationStarted,
          bytes: bytes.byteLength });
        enter('replay-and-capture');
      }
    };
    if (lastTick) await driveTape(page, identity.course, tape, { ticks: [...new Set(cases.map(c => c.tick))], at,
      paceSoftwarePresentation: settings.backend === 'webgl2' });
    else await at(0);
    if (captures.length !== cases.length || receipts.length !== assetReceipts.length)
      throw new Error('Incomplete capture or unexpected late asset request');
    assertHealthy();
    enter('motion-analysis');
    const motionAnalysis = settings.diagnosticPose ? analyzeCapturedMotion(captures, identity.course) : undefined;
    enter('evidence');
    const replayWitness = buildCaptureReplayWitness(settings.seed, expectedCourse, identity.course, tape,
      { courseSha256, tapeSha256, captures });
    const result = { captureProtocol: CAPTURE_PROTOCOL, status: 'captured', checkout: actualHead,
      settings, stageManifest, stageManifestSha256: stageDigest, browser: browser.version(), userAgent: identity.userAgent, courseProfile: courseProfile(settings.seed),
      courseSha256, tapeSha256, assets, captures, replayWitness,
      ...(settings.diagnosticCameraBatch ? { cameraBatch: { schema: 1, contexts: 1, cameraRedraws, startupMs, captureMs: performance.now() - captureBegan,
        ...(settings.diagnosticCameraSequence ? { mode: 'checkpoint-sequence', checkpoints: [...new Set(cases.map(item => item.tick))] } : {}) } } : {}),
      ...(settings.diagnosticPreviewBatch ? { previewBatch: { schema: 1, contexts: 1, cameraRedraws, startupMs, captureMs: performance.now() - captureBegan } } : {}),
      ...(motionAnalysis ? { motionAnalysis } : {}),
      servedBuild: { buildInventorySha256: frozenBuild.digest, responses: servedResponses },
      limitations: ['Synthetic frame clock; not a performance benchmark', 'Diagnostic views use fixed physical framing and posed landmarks; frustum projection and CPU-side presentation receipts do not prove pixel visibility or calibrated illumination',
        'Successful loaded responses and actual gameplay startup do not establish Factory acceptance or per-mesh GPU visibility'] };
    await writeRuntimeEvidence(join(run.outputDir, 'capture-run.json'), result, { expectedPaths, expectedSceneIds, sessions: [assetReceipts] }, staged);
    completed = true;
    return result;
  } catch (error) {
    unsupported = error instanceof UnsupportedCaptureError && stage === 'preflight';
    await writeFile(join(run.outputDir, 'capture-failure.json'), JSON.stringify({ status: unsupported ? 'unsupported' : 'failed',
      ...(error instanceof UnsupportedCaptureError && stage === 'preflight' ? { reasonCode: error.code } : {}),
      captureProtocol: CAPTURE_PROTOCOL, checkout: actualHead, settings, stage, error: String(error), errors }, null, 2), { flag: 'wx' });
    throw error;
  } finally {
    enter('browser-close');
    try { await context?.close(); } catch (error) {
      completed = false;
      throw error;
    } finally {
      enter('finished');
      // Diagnostic timing is deliberately outside deterministic/provenance receipts.
      // Browser startup includes context, routes and stage request; game startup
      // includes decode/compilation/readiness. Screenshot time is not GPU-only.
      try {
        const resourcesAtEnd = captureWorkerResources();
        const worker = { scope: 'node-playwright-worker', startRssBytes: resourcesAtStart.rssBytes,
          endRssBytes: resourcesAtEnd.rssBytes, lifetimePeakRssBytes: resourcesAtEnd.lifetimePeakRssBytes,
          userCpuMicros: resourcesAtEnd.userCpuMicros - resourcesAtStart.userCpuMicros,
          systemCpuMicros: resourcesAtEnd.systemCpuMicros - resourcesAtStart.systemCpuMicros };
        const report = { schemaVersion: 1, checkout: actualHead, settings, status: completed ? 'captured' : unsupported ? 'unsupported' : 'failed',
          elapsedMs: performance.now() - started, phases, images, worker, startupProfile,
          limitations: ['Node monotonic wall time; screenshot includes CSS, compositor readback and PNG encoding',
            'Game startup combines model decoding, pipeline compilation and readiness; not isolated GPU timing',
            'Game checkpoint intervals include overlapping asynchronous work; firstPresentation is nested within the first-frame checkpoint and is not additive',
            'Worker memory and CPU exclude Chromium, preview server and GPU; peak is process-lifetime, not session-specific',
            'No speedup or visual equivalence claim'] };
        await writeFile(join(run.outputDir, 'capture-performance.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
        // Bounded machine-readable summary is visible in Actions logs even when
        // the reviewing agent cannot retrieve binary evidence artifacts.
        const phaseMs: Record<string, number> = Object.create(null);
        for (const phase of phases) {
          const name = phase.name.split(':')[0]!;
          phaseMs[name] = (phaseMs[name] ?? 0) + phase.elapsedMs;
        }
        console.log('[vpt-performance] ' + JSON.stringify({ schemaVersion: 1, checkout: actualHead,
          backend: settings.backend, model: settings.model, status: report.status,
          elapsedMs: report.elapsedMs, phaseMs, images, worker, startupProfile }));
      } catch (error) { console.error('VPT performance report unavailable: ' + String(error)); }
    }
  }
}
