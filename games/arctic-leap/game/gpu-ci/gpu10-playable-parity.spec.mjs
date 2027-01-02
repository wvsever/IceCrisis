import { chromium, expect, test } from '@playwright/test';
import { idleControls } from '../src/simulation/simulation';
import { startReplay, driveTape, restartAndExit } from '../e2e/replay-harness';
import { compareReplays, REPLAY_CONTRACT_VERSION } from '../e2e/replay-contract';
import { writeRuntimeEvidence, sha256 } from '../e2e/runtime-evidence.mjs';
import { cleanScreenshot } from '../e2e/clean-screenshot';
import { modelsFor } from '../src/assets/ids';
import { generateCourse } from '../src/world/generate';
import { writeFile } from 'node:fs/promises';
import { expectedReplayModelPaths } from './playable-parity-contract.mjs';
import { summarizeBearLighting } from '../e2e/bear-lighting-witness';

// Both real gameplay renderers in the existing SwiftShader lane, same browser
// executable/flags and exact static build. Separate processes isolate devices;
// no additional test on the intentionally WebGL-only capability lane.
if (process.env.GPU_CI_BACKEND === 'webgpu') test('GPU-10 actual playable backends consume identical short gameplay tape', async ({}, info) => {
  test.setTimeout(600_000);
  const seed = 20261227, quality = 'low';
  const idle = idleControls();
  const tape = [
    ...Array.from({ length: 6 }, () => ({ ...idle, walk: true, moveZ: 1 })),
    ...Array.from({ length: 12 }, () => ({ ...idle, charge: true })),
    { ...idle }, { ...idle, catch: true },
    ...Array.from({ length: 60 }, () => ({ ...idle })),
  ];
  const { channel, launchOptions, viewport, baseURL } = info.project.use;
  const expectedPaths = modelsFor(generateCourse(seed)).flatMap(id => ['models/' + id + '.glb', 'models/' + id + '.levels']);
  expect([...expectedPaths].sort()).toEqual([...expectedReplayModelPaths].sort());
  const phases = {};
  const run = async backend => {
    const timing = phases[backend] = { checkpoints: [] };
    const started = performance.now();
    const browser = await chromium.launch({ ...launchOptions, channel });
    timing.browserLaunchMs = performance.now() - started;
    try {
      const context = await browser.newContext({ viewport, baseURL });
      try {
        const page = await context.newPage();
        const errors = [], external = [];
        const assetReads = [];
        // Observe actual startup response bodies; do not make replacement requests.
        // Routing disables the HTTP cache for this functional witness only.
        await page.route('**/models/**', route => route.continue());
        page.on('response', response => {
          const url = new URL(response.url());
          if (!/\.(glb|levels)$/i.test(url.pathname)) return;
          const path = url.pathname.slice(1) + url.search, status = response.status();
          assetReads.push(response.body().then(body => ({ path, status, bytes: body.byteLength, sha256: sha256(body) }))
            .catch(error => ({ path, status, bytes: -1, sha256: '', error: String(error) })));
        });
        page.on('pageerror', error => errors.push(error.message));
        page.on('request', request => {
          const url = new URL(request.url());
          if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== new URL(baseURL).origin) external.push(request.url());
        });
        const startupAt = performance.now();
        const { identity, initial } = await startReplay(page, { seed, quality, expectedBackend: backend,
          light: 'daylight', backendParameters: { backend } });
        expect(identity.graphics.backend).toBe(backend);
        expect(identity.canvasContext).toBe(backend);
        timing.startupMs = performance.now() - startupAt;
        const assetReadsAtStartup = assetReads.length;
        const assetWaitAt = performance.now();
        const assets = await Promise.all(assetReads);
        timing.pendingAssetReceiptsMs = performance.now() - assetWaitAt;
        expect(assets.map(a => a.path).sort()).toEqual([...expectedPaths].sort());
        const shots = [];
        const replayAt = performance.now();
        const { actualControls, trace, lightingFrames } = await driveTape(page, identity.course, tape, {
          ticks: [0, 18, 19, tape.length], lighting: 'daylight',
          async at(tick) {
            const checkpointAt = performance.now();
            // WebGL only queues its frames. On a software adapter the queue takes seconds to draw,
            // and that must not count as time for the screenshot. Reading a pixel waits for it.
            if (backend === 'webgl2') await page.evaluate(() => {
              const gl = document.querySelector('#game canvas').getContext('webgl2');
              gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
            });
            const before = await page.evaluate(() => ({ state: structuredClone(window.arcticLeap.state()),
              graphics: window.arcticLeap.graphics(), drawn: window.arcticLeap.drawn(), aim: window.arcticLeap.aim(), bearLighting: window.arcticLeap.bearLighting() }));
            expect(before.state.tick).toBe(tick);
            expect(before.drawn.passes.main.calls).toBeGreaterThan(0);
            expect(before.drawn.passes.main.triangles).toBeGreaterThan(0);
            if (backend === 'webgpu') {
              expect(before.graphics.gpuFailure).toBeNull();
              expect(before.graphics.gpuFramesCompleted).toBe(tick + 1);
              expect(before.graphics.nodePresentedFrames).toBeGreaterThanOrEqual(tick + 1);
            }
            const name = backend + '-tick-' + tick + '.png', path = info.outputPath(name);
            const png = await cleanScreenshot(page, 'css');
            await writeFile(path, png);
            expect(await page.evaluate(() => window.arcticLeap.state())).toEqual(before.state);
            await info.attach(name, { path, contentType: 'image/png' });
            shots.push({ tick, file: name, bytes: png.byteLength, sha256: sha256(png), aim: before.aim,
              graphics: before.graphics, passes: before.drawn.passes, bearLighting: before.bearLighting });
            timing.checkpoints.push({ tick, durationMs: performance.now() - checkpointAt });
          },
        });
        expect(lightingFrames.length).toBe(tape.length+1);
        for (const shot of shots) expect(shot.bearLighting).toEqual(lightingFrames[shot.tick]);
        const lightingSummary = summarizeBearLighting(lightingFrames);
        expect(lightingSummary.map(s=>s.mode)).toContain('air');
        expect(lightingFrames[0].applied.strength).toBeGreaterThan(1);
        timing.replayIncludingCheckpointsMs = performance.now() - replayAt;
        timing.replayExcludingCheckpointsMs = Math.max(0, timing.replayIncludingCheckpointsMs -
          timing.checkpoints.reduce((sum, item) => sum + item.durationMs, 0));
        expect(trace[5].bear.local).not.toEqual(initial.bear.local);
        expect(trace[17].bear.charge).toBeGreaterThan(0);
        expect(trace[18].events.some(e => e.type === 'launch')).toBe(true);
        expect(trace[19].bear.catchCooldown).toBeGreaterThan(0);
        expect(trace.some(s => s.events.some(e => e.type === 'land' || e.type === 'splash'))).toBe(true);
        const final = await page.evaluate(() => ({ graphics: window.arcticLeap.graphics(), drawn: window.arcticLeap.drawn() }));
        if (backend === 'webgpu') {
          expect(final.graphics.gpuFailure).toBeNull();
          expect(final.graphics.gpuFramesCompleted).toBe(tape.length + 1);
          expect(final.graphics.nodePresentedFrames).toBeGreaterThanOrEqual(final.graphics.gpuFramesCompleted);
        }
        const restartAt = performance.now();
        const restarted = await restartAndExit(page, initial, true);
        timing.restartAndExitMs = performance.now() - restartAt;
        expect(await page.evaluate(() => window.arcticLeap.graphics().phase)).toBe('disposed');
        expect(errors).toEqual([]);
        expect(external).toEqual([]);
        expect(assetReads.length).toBe(assetReadsAtStartup);
        return { browser: browser.version(), identity, initial, controls: actualControls, trace, shots, final, restarted, errors, external, assets, lightingFrames, lightingSummary };
      } finally { await context.close(); }
    } finally {
      await browser.close();
      timing.totalMs = performance.now() - started;
    }
  };
  // Do not change execution order, frame completion waits, inputs, checks or screenshots.
  // Retain partial diagnostics even if either backend fails.
  let webgl, webgpu;
  try {
    webgl = await run('webgl2');
    webgpu = await run('webgpu');
  } finally {
    const timingPath = info.outputPath('gpu10-replay-timing.json');
    await writeFile(timingPath, JSON.stringify({
      schema: 1, head: process.env.HEAD_SHA ?? null, environment: 'software CPU runner',
      runId: process.env.GITHUB_RUN_ID ?? null, runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
      plannedTicks: tape.length, phases,
      note: 'Elapsed harness times; checkpoint time includes synchronization and screenshots; not physical GPU timing.',
    }, null, 2) + '\n');
  }
  expect(webgpu.browser).toBe(webgl.browser);
  for (const field of ['course', 'aim', 'viewport', 'userAgent', 'light'])
    expect(webgpu.identity[field]).toEqual(webgl.identity[field]);
  expect(webgpu.initial).toEqual(webgl.initial);
  expect(compareReplays(webgl, webgpu)).toBeNull();
  expect(webgpu.restarted).toEqual(webgl.restarted);
  expect(webgpu.shots.map(s => s.tick)).toEqual(webgl.shots.map(s => s.tick));
  const path = info.outputPath('gpu10-playable-parity.json');
  await writeRuntimeEvidence(path, { schema: 1, replayContractVersion: REPLAY_CONTRACT_VERSION,
    seed, quality, environment: 'software CPU runner', plannedTape: tape, webgl, webgpu,
    methodology: 'Actual playable WebGL 2 and experimental WebGPU, isolated browser processes under identical software lane flags; wait for native frame completion before each fixed tick. Exact state and input equality and independently checked simulation oracle.',
    limitations: ['Short tape with catch attempt, not guaranteed fish capture or complete swim/climb', 'Matched visual checkpoints for review, not pixel or artistic acceptance', 'Synthetic frame timing; not physical GPU performance', 'Model response bytes only; not per-mesh GPU use or Factory acceptance'] },
    { expectedPaths, sessions: [webgl.assets, webgpu.assets] });
  await info.attach('gpu10-playable-parity', { path, contentType: 'application/json' });
});
