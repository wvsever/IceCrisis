import { chromium, expect, test } from '@playwright/test';
import { idleControls } from '../src/simulation/simulation';
import { startReplay, driveTape, restartAndExit } from '../e2e/replay-harness';
import { compareReplays, REPLAY_CONTRACT_VERSION } from '../e2e/replay-contract';
import { writeRuntimeEvidence, sha256 } from '../e2e/runtime-evidence.mjs';
import { MODEL_IDS } from '../src/assets/ids';
import { expectedReplayModelPaths } from './playable-parity-contract.mjs';

// Both real gameplay renderers in the existing SwiftShader lane, same browser
// executable/flags and exact static build. Separate processes isolate devices;
// no additional test on the intentionally WebGL-only capability lane.
if (process.env.GPU_CI_BACKEND === 'webgpu') test('GPU-10 actual playable backends consume identical short gameplay tape', async ({}, info) => {
  test.setTimeout(300_000);
  const seed = 20261227, quality = 'low';
  const idle = idleControls();
  const tape = [
    ...Array.from({ length: 6 }, () => ({ ...idle, walk: true, moveZ: 1 })),
    ...Array.from({ length: 12 }, () => ({ ...idle, charge: true })),
    { ...idle }, { ...idle, catch: true },
    ...Array.from({ length: 60 }, () => ({ ...idle })),
  ];
  const { channel, launchOptions, viewport, baseURL } = info.project.use;
  const expectedPaths = MODEL_IDS.flatMap(id => ['models/' + id + '.glb', 'models/' + id + '.levels']);
  expect([...expectedPaths].sort()).toEqual([...expectedReplayModelPaths].sort());
  const run = async backend => {
    const browser = await chromium.launch({ ...launchOptions, channel });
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
        const { identity, initial } = await startReplay(page, { seed, quality, expectedBackend: backend,
          light: 'daylight', ...(backend === 'webgpu' ? { backendParameters: { backend: 'webgpu' } } : {}) });
        expect(identity.graphics.backend).toBe(backend);
        expect(identity.canvasContext).toBe(backend);
        const assetReadsAtStartup = assetReads.length;
        const assets = await Promise.all(assetReads);
        expect(assets.map(a => a.path).sort()).toEqual([...expectedPaths].sort());
        const shots = [];
        const { actualControls, trace } = await driveTape(page, identity.course, tape, {
          ticks: [0, 18, 19, tape.length],
          async at(tick) {
            // WebGL only queues its frames. On a software adapter the queue takes seconds to draw,
            // and that must not count as time for the screenshot. Reading a pixel waits for it.
            if (backend === 'webgl2') await page.evaluate(() => {
              const gl = document.querySelector('#game canvas').getContext('webgl2');
              gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
            });
            const before = await page.evaluate(() => ({ state: structuredClone(window.arcticLeap.state()),
              graphics: window.arcticLeap.graphics(), drawn: window.arcticLeap.drawn(), aim: window.arcticLeap.aim() }));
            expect(before.state.tick).toBe(tick);
            expect(before.drawn.passes.main.calls).toBeGreaterThan(0);
            expect(before.drawn.passes.main.triangles).toBeGreaterThan(0);
            if (backend === 'webgpu') {
              expect(before.graphics.gpuFailure).toBeNull();
              expect(before.graphics.gpuFramesCompleted).toBe(tick + 1);
              expect(before.graphics.nodePresentedFrames).toBeGreaterThanOrEqual(tick + 1);
            }
            const name = backend + '-tick-' + tick + '.png', path = info.outputPath(name);
            const png = await page.screenshot({ path, scale: 'css', timeout: 15_000, style: '#stats { visibility: hidden !important; }' });
            expect(await page.evaluate(() => window.arcticLeap.state())).toEqual(before.state);
            await info.attach(name, { path, contentType: 'image/png' });
            shots.push({ tick, file: name, bytes: png.byteLength, sha256: sha256(png), aim: before.aim,
              graphics: before.graphics, passes: before.drawn.passes });
          },
        });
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
        const restarted = await restartAndExit(page, initial);
        expect(await page.evaluate(() => window.arcticLeap.graphics().phase)).toBe('disposed');
        expect(errors).toEqual([]);
        expect(external).toEqual([]);
        expect(assetReads.length).toBe(assetReadsAtStartup);
        return { browser: browser.version(), identity, initial, controls: actualControls, trace, shots, final, restarted, errors, external, assets };
      } finally { await context.close(); }
    } finally { await browser.close(); }
  };
  const webgl = await run('webgl2');
  const webgpu = await run('webgpu');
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
