import { expect, test, type Page } from '@playwright/test';
import type { DebugView } from '../src/game';
import { DT } from '../src/simulation/constants';
import { createGame, idleControls, stepGame, type Controls, type GameState } from '../src/simulation/simulation';
import { writeRuntimeEvidence } from './runtime-evidence.mjs';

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
