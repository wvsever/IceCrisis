import { expect, test, type Page } from '@playwright/test';
import type { DebugView } from '../src/game';
import { SCORE } from '../src/simulation/constants';
import { buildCatchWitness } from './catch-witness';
import { createGame, idleControls, stepGame, type Controls, type GameState } from '../src/simulation/simulation';
import { writeRuntimeEvidence } from './runtime-evidence.mjs';
import { buildCourseWitness } from '../src/world/course-witness';
import { compareReplays, REPLAY_CONTRACT_VERSION } from './replay-contract';
import { driveTape, restartAndExit, startReplay, tickMs } from './replay-harness';
import { captureVisualCheckpoint, planVisualCheckpoints } from './replay-visuals';
import { summarizeBearLighting } from './bear-lighting-witness';

type Harness = Window & { arcticLeap: DebugView; gpu10Frame: (delta: number) => void };
const seed = 20261227;

// Preserve discrete state exactly, allowing only sub-nanometre-scale floating point differences
// between the Node simulation oracle and the Chromium implementation.
function normalized(value: unknown): unknown {
  if (typeof value === 'number') return Number(value.toFixed(9));
  if (Array.isArray(value)) return value.map(normalized);
  if (value !== null && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalized(item)]));
  return value;
}

async function replay(page: Page, quality: 'low' | 'medium') {
  const { identity, initial, expectedCourse } = await startReplay(page, { seed, quality, expectedBackend: 'webgl2', backendParameters: { backend: 'webgl2' } });
  const oracle = createGame(expectedCourse);
  const trace: GameState[] = [], controls: Controls[] = [];
  const advance = async (count: number, overrides: Partial<Controls> = {}) => {
    for (let i = 0; i < count; i++) {
      const control = { ...idleControls(), ...overrides };
      const state = await page.evaluate(delta => {
        const harness = window as unknown as Harness;
        harness.gpu10Frame(delta);
        return structuredClone(harness.arcticLeap.state());
      }, tickMs);
      controls.push(control);
      stepGame(expectedCourse, oracle, control);
      expect(state.tick, quality + ' tick ' + controls.length).toBe(controls.length);
      expect(normalized(state), quality + ' authoritative tick ' + state.tick).toEqual(normalized(oracle));
      trace.push(state);
    }
  };

  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await advance(6, { walk: true, moveZ: 1 });
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  expect(trace.at(-1)!.bear.local).not.toEqual(initial.bear.local);

  await page.keyboard.down('Space');
  await advance(12, { charge: true });
  expect(trace.at(-1)!.bear.charge).toBeGreaterThan(0);
  await page.keyboard.up('Space');
  await advance(1);
  expect(trace.at(-1)!.events.some(event => event.type === 'launch')).toBe(true);

  // A synthetic DOM mouse press follows the same input handler as a physical click.
  // This is a catch attempt, not a guarantee of a successful fish interception.
  await page.locator('#game canvas').dispatchEvent('mousedown', { button: 0, buttons: 1 });
  await page.evaluate(() => window.dispatchEvent(new MouseEvent('mouseup', { buttons: 0 })));
  await advance(1, { catch: true });
  expect(trace.at(-1)!.bear.catchCooldown).toBeGreaterThan(0);
  await advance(60);
  expect(trace.some(state => state.events.some(event => event.type === 'land' || event.type === 'splash'))).toBe(true);

  const drawn = await page.evaluate(() => (window as unknown as Harness).arcticLeap.drawn());
  expect(drawn.quality).toBe(quality);
  expect(drawn.passes.main.calls).toBeGreaterThan(0);

  const restarted = await restartAndExit(page, initial);
  return { quality, identity, controls, trace, initial, restarted };
}

test('the playable game consumes identical tick inputs across low and medium quality', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const low = await replay(page, 'low');
  const medium = await replay(page, 'medium');
  expect(low.identity.course).toEqual(medium.identity.course);
  expect(low.identity.aim).toEqual(medium.identity.aim);
  expect(compareReplays(low, medium)).toBeNull();
  expect(low.restarted).toEqual(medium.restarted);

  const path = info.outputPath('runtime-tick-replay.json');
  await writeRuntimeEvidence(path, {
    schema: 1, replayContractVersion: REPLAY_CONTRACT_VERSION, seed, browser: browser.version(), actualBackend: 'webgl2',
    viewport: page.viewportSize(),
    methodology: 'Test-only fixed RAF timestamps, ordinary built game, keyboard and synthetic DOM catch event; exact same-browser state equality at every tick and separately checked against simulation oracle. Not a performance benchmark.',
    limitations: ['WebGPU gameplay backend not yet exercised', 'No guaranteed successful catch or climb in this short tape; full-course and recovery witnesses are separate', 'No hardware or artistic acceptance'],
    low, medium,
  });
  await info.attach('runtime-tick-replay.json', { path, contentType: 'application/json' });
});

test('the playable game replays a deliberate miss, swim and climb from its original spawn', async ({ page, browser }, info) => {
  test.setTimeout(360_000);
  const recoverySeed = 2;
  const { identity, initial, expectedCourse } = await startReplay(page, { seed: recoverySeed, quality: 'low', expectedBackend: 'webgl2', backendParameters: { backend: 'webgl2' } });

  // Reuse the already-tested VP-04 uninterrupted course witness. Select only its first
  // deliberate water entry and complete return to spawn, not the whole ten-floe crossing.
  const witness = buildCourseWitness(expectedCourse, true);
  expect(witness.problem).toBeNull();
  const planned = createGame(expectedCourse), tape: Controls[] = [];
  let climbed = false;
  for (const control of witness.controls) {
    stepGame(expectedCourse, planned, control);
    tape.push(control);
    if (planned.bear.mode === 'climb') climbed = true;
    if (climbed && planned.bear.mode === 'ice') break;
  }
  expect(climbed).toBe(true);
  expect(planned.bear.mode).toBe('ice');
  expect(planned.bear.floe).toBe(0);
  expect(tape.length).toBeLessThan(1200);
  expect(tape.every(c => !c.catch && !c.cancel && !c.walk
    && (Math.hypot(c.moveX, c.moveZ) === 0 || Math.abs(Math.hypot(c.moveX, c.moveZ) - 1) < 1e-8))).toBe(true);

  const checkpoints = planVisualCheckpoints(expectedCourse, tape, 'recovery');
  const visuals: Awaited<ReturnType<typeof captureVisualCheckpoint>>[] = [];
  const { actualControls, trace, lightingFrames } = await driveTape(page, expectedCourse, tape, {
    ticks: checkpoints.map(c => c.tick), lighting: 'daylight',
    async at(tick) { visuals.push(await captureVisualCheckpoint(page, info, 'recovery', checkpoints.find(c => c.tick === tick)!)); },
  });
  expect(lightingFrames.length).toBe(tape.length+1);
  const lightingSummary = summarizeBearLighting(lightingFrames);
  expect(lightingSummary.map(s=>s.mode)).toEqual(['ice','air','swim','climb']);
  expect(lightingFrames[0]!.applied.strength).toBeGreaterThan(1);
  expect(lightingSummary.find(s=>s.mode==='swim')!.applied.min).toBeLessThan(lightingFrames[0]!.applied.strength);
  for (const visual of visuals) expect(visual.bearLighting).toEqual(lightingFrames[visual.tick]);
  expect(visuals.map(v => v.tick)).toEqual(checkpoints.map(c => c.tick));

  const modes = trace.map(s => s.bear.mode).filter((mode, i, all) => i === 0 || mode !== all[i - 1]);
  expect(modes).toEqual(['ice', 'air', 'swim', 'climb', 'ice']);
  const events = trace.flatMap(s => s.events.map(event => ({ tick: s.tick, event })));
  expect(events.map(e => e.event.type)).toEqual(['launch', 'splash', 'climb']);
  const recovered = trace.at(-1)!;
  expect(recovered.bear.floe).toBe(0);
  expect(recovered.outcome).toBeNull();
  expect(recovered.score.fish).toBe(0);
  expect(recovered.energy).toBeGreaterThan(0);
  expect(trace.some(s => s.bear.mode === 'swim' && Math.hypot(s.bear.velocity.x, s.bear.velocity.z) > 0)).toBe(true);
  expect(trace.some(s => s.bear.mode === 'climb' && s.bear.climb.time > 0)).toBe(true);
  const drawn = await page.evaluate(() => (window as unknown as Harness).arcticLeap.drawn());
  expect(drawn.passes.main.calls).toBeGreaterThan(0);

  const restarted = await restartAndExit(page, initial, true);

  const path = info.outputPath('runtime-recovery-replay.json');
  await writeRuntimeEvidence(path, {
    schema: 2, replayContractVersion: REPLAY_CONTRACT_VERSION, seed: recoverySeed, browser: browser.version(), actualBackend: identity.graphics.backend,
    viewport: page.viewportSize(), quality: 'low', identity, initial, plannedTape: tape, actualControls, trace, events, restarted, visuals, lightingFrames, lightingSummary,
    methodology: 'Uninterrupted spawn-to-recovery witness, translated into synthetic DOM input at fixed RAF ticks. Every actual state compared to the simulation oracle with 1e-8 absolute continuous tolerance. No state injection.',
    limitations: ['One WebGL 2 quality preset; not cross-backend equivalence', 'No successful catch in this recovery tape', 'Synthetic frame timing; not a performance measurement or artistic acceptance'],
  });
  await info.attach('runtime-recovery-replay.json', { path, contentType: 'application/json' });
});

test('the playable game catches one fish, scores once and ignores repeated snaps', async ({ page, browser }, info) => {
  test.setTimeout(360_000);
  const { identity, initial, expectedCourse } = await startReplay(page, { seed: seed, quality: 'low', expectedBackend: 'webgl2', backendParameters: { backend: 'webgl2' } });

  const tape = buildCatchWitness(expectedCourse);
  expect(tape.length).toBeLessThan(1400);
  expect(tape.filter(c => c.catch).length).toBeGreaterThan(1);
  // Negative control: identical locomotion and flight, but no catch button. This
  // independently checks that the generated trajectory cannot score a fish by itself.
  const noSnap = createGame(expectedCourse);
  for (const control of tape) stepGame(expectedCourse, noSnap, { ...control, catch: false });
  expect(noSnap.bear.floe).toBe(1);
  expect(noSnap.score.fish).toBe(0);
  expect(noSnap.caught.some(Boolean)).toBe(false);

  const checkpoints = planVisualCheckpoints(expectedCourse, tape, 'catch');
  const visuals: Awaited<ReturnType<typeof captureVisualCheckpoint>>[] = [];
  const { actualControls, trace } = await driveTape(page, expectedCourse, tape, {
    ticks: checkpoints.map(c => c.tick),
    async at(tick) { visuals.push(await captureVisualCheckpoint(page, info, 'catch', checkpoints.find(c => c.tick === tick)!)); },
  });
  expect(visuals.map(v => v.tick)).toEqual(checkpoints.map(c => c.tick));
  const events = trace.flatMap(s => s.events.map(event => ({ tick: s.tick, event })));
  expect(events.map(e => e.event.type)).toEqual(['launch', 'catch', 'land']);
  const caught = events.find(e => e.event.type === 'catch')!;
  if (caught.event.type !== 'catch') throw new Error('Missing actual catch event');
  expect(caught.event.points).toBe(SCORE.commonFish);
  const fishId = caught.event.fish;
  const gap = identity.course.fish.find(f => f.id === fishId)?.gap;
  expect(gap).toBe(0);
  const last = trace.at(-1)!;
  expect(last.bear.mode).toBe('ice');
  expect(last.bear.floe).toBe(1);
  expect(last.score.fish).toBe(1);
  expect(last.score.streak).toBe(1);
  expect(last.score.points).toBe(noSnap.score.points + SCORE.commonFish);
  expect(last.score.metres).toBe(noSnap.score.metres);
  expect(last.caught).toEqual(identity.course.fish.map(f => f.gap === gap));
  expect(trace.slice(caught.tick - 1).every(s => s.score.fish === 1)).toBe(true);
  await expect(page.locator('.hud .score strong')).toHaveText(String(last.score.points));
  await expect(page.locator('.hud .score span').last()).toContainText('1 /');
  const drawn = await page.evaluate(() => (window as unknown as Harness).arcticLeap.drawn());
  expect(drawn.passes.main.calls).toBeGreaterThan(0);

  const restarted = await restartAndExit(page, initial);

  const path = info.outputPath('runtime-catch-replay.json');
  await writeRuntimeEvidence(path, {
    schema: 2, replayContractVersion: REPLAY_CONTRACT_VERSION, seed, browser: browser.version(), actualBackend: identity.graphics.backend,
    viewport: page.viewportSize(), quality: 'low', identity, initial, plannedTape: tape, actualControls, trace, events, noSnap, restarted, visuals,
    methodology: 'Bounded offline search for a safe first-gap catch, replayed through actual DOM controls at fixed RAF ticks. Every state checked against the simulation oracle; repeated snaps must not rescore a caught gap. Negative control is simulation-only.',
    limitations: ['One WebGL 2 quality preset; not cross-backend equivalence', 'Synthetic frame timing; not a performance benchmark or artistic acceptance'],
  });
  await info.attach('runtime-catch-replay.json', { path, contentType: 'application/json' });
});
