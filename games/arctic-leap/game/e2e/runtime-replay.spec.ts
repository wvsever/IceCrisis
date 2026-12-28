import { expect, test, type Page } from '@playwright/test';
import type { DebugView } from '../src/game';
import { DT, SCORE } from '../src/simulation/constants';
import type { Course } from '../src/simulation/course';
import { buildCatchWitness } from './catch-witness';
import { createGame, idleControls, stepGame, type Controls, type GameState } from '../src/simulation/simulation';
import { writeRuntimeEvidence } from './runtime-evidence.mjs';
import { buildCourseWitness } from '../src/world/course-witness';

type Harness = Window & { arcticLeap: DebugView; gpu10Frame: (delta: number) => void };
const seed = 20261227;
const tickMs = DT * 1000 + 0.0001; // One tick per frame; accumulated epsilon stays well below one tick.
const read = (page: Page) => page.evaluate(() => structuredClone((window as unknown as Harness).arcticLeap.state()));

/** Test-only frame scheduler for the ordinary game, installed before Start.
 * Controls still enter via the game's DOM input handlers. No production replay hook or state mutation.
 * Artificial frame time makes these captures unsuitable for performance measurement.
 */
async function installFrameDriver(page: Page) {
  await page.evaluate(() => {
    let next = 0, now = performance.now();
    const pending = new Map<number, FrameRequestCallback>();
    window.requestAnimationFrame = callback => { pending.set(++next, callback); return next; };
    window.cancelAnimationFrame = id => { pending.delete(id); };
    (window as unknown as Harness).gpu10Frame = delta => {
      now += delta;
      const batch = [...pending];
      for (const [id, callback] of batch) {
        if (pending.delete(id)) callback(now);
      }
    };
  });
}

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
  await page.goto('/?debug&quality=' + quality + '&seed=' + seed);
  await page.check('#drag');
  await installFrameDriver(page);
  await page.click('#start');
  await expect(page.locator('#game canvas')).toHaveCount(1, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => 'arcticLeap' in window), { timeout: 60_000 }).toBe(true);
  const identity = await page.evaluate(() => {
    const view = (window as unknown as Harness).arcticLeap;
    return { course: view.course, graphics: view.graphics(), aim: view.aim() };
  });
  expect(identity.course.seed).toBe(seed);
  expect(identity.graphics.backend).toBe('webgl2');
  expect(identity.graphics.phase).toBe('ready');

  // The scheduler was installed before game startup: its first timestamp precedes the game's
  // initial clock, so the first rendered frame advances no authoritative simulation ticks.
  await page.evaluate(() => (window as unknown as Harness).gpu10Frame(0));
  const initial = await read(page), oracle = createGame(identity.course);
  expect(initial.tick).toBe(0);
  expect(normalized(initial)).toEqual(normalized(oracle));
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
      stepGame(identity.course, oracle, control);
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

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart' }).click();
  const restarted = await read(page);
  expect(restarted).toEqual(initial);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(page.locator('#game > *')).toHaveCount(0);
  return { quality, identity, controls, trace, initial, restarted };
}

test('the playable game consumes identical tick inputs across low and medium quality', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  const low = await replay(page, 'low');
  const medium = await replay(page, 'medium');
  expect(low.identity.course).toEqual(medium.identity.course);
  expect(low.identity.aim).toEqual(medium.identity.aim);
  expect(low.controls).toEqual(medium.controls);
  expect(low.trace).toEqual(medium.trace);
  expect(low.restarted).toEqual(medium.restarted);

  const path = info.outputPath('runtime-tick-replay.json');
  await writeRuntimeEvidence(path, {
    schema: 1, seed, browser: browser.version(), actualBackend: 'webgl2',
    viewport: page.viewportSize(),
    methodology: 'Test-only fixed RAF timestamps, ordinary built game, keyboard and synthetic DOM catch event; exact same-browser state equality at every tick and separately checked against simulation oracle. Not a performance benchmark.',
    limitations: ['WebGPU gameplay backend not yet exercised', 'No guaranteed successful catch or climb in this short tape; full-course and recovery witnesses are separate', 'No hardware or artistic acceptance'],
    low, medium,
  });
  await info.attach('runtime-tick-replay.json', { path, contentType: 'application/json' });
});

/** Absolute tolerance for continuous quantities across JS runtimes; discrete values and
 * object/array structure remain exact. Report the first divergent field, not a hash alone.
 */
function divergence(a: unknown, b: unknown, path = 'state'): string | null {
  if (typeof a === 'number' && typeof b === 'number') {
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-8
      ? null : path + ': ' + a + ' != ' + b;
  }
  if (a === b) return null;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object'
    || Array.isArray(a) !== Array.isArray(b)) return path + ': different value or type';
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  if (Object.keys(left).length !== Object.keys(right).length) return path + ': different field count';
  for (const key of Object.keys(left)) {
    if (!Object.hasOwn(right, key)) return path + '.' + key + ': missing field';
    const found = divergence(left[key], right[key], path + '.' + key);
    if (found) return found;
  }
  return null;
}

async function driveTape(page: Page, course: Course, tape: readonly Controls[]) {
  const oracle = createGame(course), actualControls: Controls[] = [], trace: GameState[] = [];
  // The witness supplies world-space swimming directions. Translate them into W plus
  // drag-to-aim DOM input, preserving the fixed tick schedule. Fractional mouse deltas
  // are test-only synthetic inputs; they do not represent physical mouse precision.
  // Read actual aim from the game and use it to independently compute the oracle input.
  for (let offset = 0; offset < tape.length; offset += 8) {
    const frames = await page.evaluate(({ chunk, delta }) => {
      const h = window as unknown as Harness, canvas = document.querySelector<HTMLCanvasElement>('#game canvas')!;
      const key = (code: string, down: boolean) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
      const wrap = (angle: number) => angle - 2 * Math.PI * Math.floor((angle + Math.PI) / (2 * Math.PI));
      return chunk.map(control => {
        const moving = Math.hypot(control.moveX, control.moveZ) > 0;
        const yaw = moving ? Math.atan2(control.moveX, control.moveZ) : control.aimYaw;
        const previous = h.arcticLeap.aim();
        const dx = -wrap(yaw - previous.yaw) / 0.0024, dy = -(control.aimPitch - previous.pitch) / 0.0024;
        if (dx !== 0 || dy !== 0) {
          canvas.dispatchEvent(new MouseEvent('mousedown', { button: 2, buttons: 2 }));
          const drag = new MouseEvent('mousemove', { buttons: 2 });
          Object.defineProperties(drag, { movementX: { value: dx }, movementY: { value: dy } });
          window.dispatchEvent(drag);
          window.dispatchEvent(new MouseEvent('mouseup', { button: 2, buttons: 0 }));
        }
        key('KeyW', moving);
        key('Space', control.charge);
        key('KeyE', control.climb);
        if (control.catch) {
          canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, buttons: 1 }));
          window.dispatchEvent(new MouseEvent('mouseup', { button: 0, buttons: 0 }));
        }
        const aim = h.arcticLeap.aim();
        const input: Controls = { ...control, aimYaw: aim.yaw, aimPitch: aim.pitch,
          moveX: moving ? Math.sin(aim.yaw) : 0, moveZ: moving ? Math.cos(aim.yaw) : 0 };
        h.gpu10Frame(delta);
        return { input, state: structuredClone(h.arcticLeap.state()) };
      });
    }, { chunk: tape.slice(offset, offset + 8), delta: tickMs });
    for (const frame of frames) {
      actualControls.push(frame.input);
      stepGame(course, oracle, frame.input);
      expect(frame.state.tick).toBe(actualControls.length);
      expect(divergence(frame.state, oracle), 'replay tick ' + frame.state.tick).toBeNull();
      trace.push(frame.state);
    }
  }

  return { actualControls, trace };
}

test('the playable game replays a deliberate miss, swim and climb from its original spawn', async ({ page, browser }, info) => {
  test.setTimeout(360_000);
  const recoverySeed = 2;
  await page.goto('/?debug&quality=low&seed=' + recoverySeed);
  await page.check('#drag');
  await installFrameDriver(page);
  await page.click('#start');
  await expect(page.locator('#game canvas')).toHaveCount(1, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => 'arcticLeap' in window), { timeout: 60_000 }).toBe(true);
  const identity = await page.evaluate(() => {
    const view = (window as unknown as Harness).arcticLeap;
    return { course: view.course, graphics: view.graphics(), aim: view.aim() };
  });
  expect(identity.course.seed).toBe(recoverySeed);
  expect(identity.graphics.backend).toBe('webgl2');
  expect(identity.graphics.phase).toBe('ready');
  await page.evaluate(() => (window as unknown as Harness).gpu10Frame(0));
  const initial = await read(page);
  expect(initial.tick).toBe(0);
  expect(divergence(initial, createGame(identity.course))).toBeNull();

  // Reuse the already-tested VP-04 uninterrupted course witness. Select only its first
  // deliberate water entry and complete return to spawn, not the whole ten-floe crossing.
  const witness = buildCourseWitness(identity.course, true);
  expect(witness.problem).toBeNull();
  const planned = createGame(identity.course), tape: Controls[] = [];
  let climbed = false;
  for (const control of witness.controls) {
    stepGame(identity.course, planned, control);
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

  const { actualControls, trace } = await driveTape(page, identity.course, tape);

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

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart' }).click();
  const restarted = await read(page);
  expect(restarted).toEqual(initial);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(page.locator('#game > *')).toHaveCount(0);

  const path = info.outputPath('runtime-recovery-replay.json');
  await writeRuntimeEvidence(path, {
    schema: 2, seed: recoverySeed, browser: browser.version(), actualBackend: identity.graphics.backend,
    viewport: page.viewportSize(), quality: 'low', identity, initial, plannedTape: tape, actualControls, trace, events, restarted,
    methodology: 'Uninterrupted spawn-to-recovery witness, translated into synthetic DOM input at fixed RAF ticks. Every actual state compared to the simulation oracle with 1e-8 absolute continuous tolerance. No state injection.',
    limitations: ['One WebGL 2 quality preset; not cross-backend equivalence', 'No successful catch in this recovery tape', 'Synthetic frame timing; not a performance measurement or artistic acceptance'],
  });
  await info.attach('runtime-recovery-replay.json', { path, contentType: 'application/json' });
});

test('the playable game catches one fish, scores once and ignores repeated snaps', async ({ page, browser }, info) => {
  test.setTimeout(360_000);
  await page.goto('/?debug&quality=low&seed=' + seed);
  await page.check('#drag');
  await installFrameDriver(page);
  await page.click('#start');
  await expect(page.locator('#game canvas')).toHaveCount(1, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => 'arcticLeap' in window), { timeout: 60_000 }).toBe(true);
  const identity = await page.evaluate(() => {
    const view = (window as unknown as Harness).arcticLeap;
    return { course: view.course, graphics: view.graphics(), aim: view.aim() };
  });
  expect(identity.course.seed).toBe(seed);
  expect(identity.graphics.backend).toBe('webgl2');
  expect(identity.graphics.phase).toBe('ready');
  await page.evaluate(() => (window as unknown as Harness).gpu10Frame(0));
  const initial = await read(page);
  expect(initial.tick).toBe(0);
  expect(divergence(initial, createGame(identity.course))).toBeNull();

  const tape = buildCatchWitness(identity.course);
  expect(tape.length).toBeLessThan(1400);
  expect(tape.filter(c => c.catch).length).toBeGreaterThan(1);
  // Negative control: identical locomotion and flight, but no catch button. This
  // independently checks that the generated trajectory cannot score a fish by itself.
  const noSnap = createGame(identity.course);
  for (const control of tape) stepGame(identity.course, noSnap, { ...control, catch: false });
  expect(noSnap.bear.floe).toBe(1);
  expect(noSnap.score.fish).toBe(0);
  expect(noSnap.caught.some(Boolean)).toBe(false);

  const { actualControls, trace } = await driveTape(page, identity.course, tape);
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

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Restart' }).click();
  const restarted = await read(page);
  expect(restarted).toEqual(initial);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(page.locator('#game > *')).toHaveCount(0);

  const path = info.outputPath('runtime-catch-replay.json');
  await writeRuntimeEvidence(path, {
    schema: 2, seed, browser: browser.version(), actualBackend: identity.graphics.backend,
    viewport: page.viewportSize(), quality: 'low', identity, initial, plannedTape: tape, actualControls, trace, events, noSnap, restarted,
    methodology: 'Bounded offline search for a safe first-gap catch, replayed through actual DOM controls at fixed RAF ticks. Every state checked against the simulation oracle; repeated snaps must not rescore a caught gap. Negative control is simulation-only.',
    limitations: ['One WebGL 2 quality preset; not cross-backend equivalence', 'Synthetic frame timing; not a performance benchmark or artistic acceptance'],
  });
  await info.attach('runtime-catch-replay.json', { path, contentType: 'application/json' });
});
