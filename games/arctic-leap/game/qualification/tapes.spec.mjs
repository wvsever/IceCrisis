import { chromium, expect, test } from '@playwright/test';
import { buildCatchWitness } from '../e2e/catch-witness';
import { compareReplays, REPLAY_CONTRACT_VERSION } from '../e2e/replay-contract';
import { compareBackendEvidence } from '../e2e/replay-evidence.mjs';
import { driveTape, restartAndExit, startReplay } from '../e2e/replay-harness';
import { captureVisualCheckpoint, planVisualCheckpoints } from '../e2e/replay-visuals';
import { writeRuntimeEvidence } from '../e2e/runtime-evidence.mjs';
import { readFile } from 'node:fs/promises';
import { recoveryTape, SEEDS, VIEWPORT, watch } from './runs.mjs';

/** One tape on one backend, from the title page to the exit. Returns the receipt. */
async function record(info, scenario, quality, backend, light = 'daylight', untimed = false) {
  const { channel, launchOptions, baseURL } = info.project.use;
  const browser = await chromium.launch({ ...launchOptions, channel });
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, baseURL }), { errors, external } = watch(page, baseURL), seed = SEEDS[scenario];
    if (untimed) await page.addInitScript(() => {
      const { has } = GPUSupportedFeatures.prototype;
      GPUSupportedFeatures.prototype.has = function (name) { return name !== 'timestamp-query' && has.call(this, name); };
    });
    const { identity, initial } = await startReplay(page, { seed, quality, light, expectedBackend: backend, backendParameters: { backend } });
    const tape = scenario === 'catch' ? buildCatchWitness(identity.course) : recoveryTape(identity.course);
    const points = planVisualCheckpoints(identity.course, tape, scenario), visuals = [];
    // Both backends take the same pictures in one test.
    const files = { outputPath: (name) => info.outputPath(backend + '-' + name), attach: (name, options) => info.attach(backend + '-' + name, options) };
    const { actualControls, trace } = await driveTape(page, identity.course, tape, { ticks: points.map((p) => p.tick), async at(tick) {
      // WebGL only queues its pictures; reading a pixel waits for them.
      if (backend === 'webgl2') await page.evaluate(() => {
        const gl = document.querySelector('#game canvas').getContext('webgl2');
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      });
      visuals.push(await captureVisualCheckpoint(page, files, scenario, points.find((p) => p.tick === tick)));
    } });
    const events = trace.flatMap((s) => s.events.map((event) => ({ tick: s.tick, event })));
    const final = await page.evaluate(() => ({ graphics: window.arcticLeap.graphics(), drawn: window.arcticLeap.drawn() }));
    expect(final.drawn.quality).toBe(quality);
    if (backend === 'webgpu') expect(final.graphics.gpuFramesCompleted).toBe(tape.length + 1);
    // Without times nothing is known about the graphics card, so the picture keeps its full sharpness.
    if (untimed && backend === 'webgpu') expect(final.drawn).toMatchObject({ share: 1, webgpuTiming: { timestamp: { status: 'unsupported' } } });
    const restarted = await restartAndExit(page, initial, true);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    const path = info.outputPath([scenario, quality, backend, light].join('-') + '.json');
    await writeRuntimeEvidence(path, { schema: 2, replayContractVersion: REPLAY_CONTRACT_VERSION, seed, browser: browser.version(), actualBackend: identity.canvasContext,
      quality, light, identity, initial, plannedTape: tape, actualControls, trace, events, restarted, visuals, final, errors, external });
    await info.attach(scenario + '-' + backend, { path, contentType: 'application/json' });
    return JSON.parse(await readFile(path, 'utf8'));
  } finally { await browser.close(); }
}

const asked = (process.env.TAPES ?? 'catch:low,catch:low:daylight:untimed,catch:medium:aurora,catch:high,recovery:low,recovery:high').split(','), first = {};
test.describe.configure({ mode: 'serial' });
for (const name of asked) test('the whole tape on both backends: ' + name, async ({}, info) => {
  test.setTimeout(2_400_000);
  const [scenario, quality, light, untimed] = name.split(':');
  const webgl = await record(info, scenario, quality, 'webgl2', light), webgpu = await record(info, scenario, quality, 'webgpu', light, untimed === 'untimed');
  const result = compareBackendEvidence(webgl, webgpu, scenario);
  // Another quality, light or sharpness of the picture may not change a single tick.
  const other = first[scenario] ??= webgl;
  for (const run of [webgl, webgpu]) expect(compareReplays({ controls: other.actualControls, trace: other.trace }, { controls: run.actualControls, trace: run.trace })).toBeNull();
  console.log(JSON.stringify({ ...result, share: webgpu.final.drawn.share, comparedWith: other.quality }));
});
