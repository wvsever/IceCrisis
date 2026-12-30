import { chromium, expect, test } from '@playwright/test';
import { buildCatchWitness } from '../e2e/catch-witness';
import { continueFrom, driveTape, startReplay } from '../e2e/replay-harness';
import { createGame, stepGame } from '../src/simulation/simulation';
import { count, recoveryTape, SEEDS, VIEWPORT, watch } from './runs.mjs';

const backend = process.env.ON ?? 'webgpu', native = backend === 'webgpu';

async function open(info, run) {
  const { channel, launchOptions, baseURL } = info.project.use;
  const browser = await chromium.launch({ ...launchOptions, channel, args: [...launchOptions.args, '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, baseURL }), seen = watch(page, baseURL);
    await count(page);
    await run(page, browser);
    expect(seen).toEqual({ errors: [], external: [] });
  } finally { await browser.close(); }
}

const until = (page, check, value) => page.waitForFunction(check, value, { timeout: 120_000, polling: 50 });
const snapshot = (page) => page.evaluate(() => {
  const view = window.arcticLeap, { phase, recovery, gpuFailure, lastDeviceLoss, recoveryCleanupFailure } = view.graphics();
  return { state: structuredClone(view.state()), aim: view.aim(), phase, recovery, gpuFailure, lastDeviceLoss, recoveryCleanupFailure,
    panel: document.querySelector('[role=dialog]')?.getAttribute('aria-label') ?? null, buttons: [...document.querySelectorAll('[role=dialog] button')].map((b) => b.textContent) };
});
// The clock of a replay stands still, and a click by Playwright could wait for it.
const press = (page, name) => page.evaluate((text) => [...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent === text).click(), name);
async function play(page, tick = 5) {
  await page.click('#start');
  await until(page, (least) => {
    const problem = document.querySelector('#problem');
    if (!problem.hidden) throw Error(problem.textContent);
    return window.arcticLeap?.graphics().phase === 'ready' && window.arcticLeap.state().tick > least;
  }, tick);
}
async function enter(page) {
  await page.goto('/?debug&quality=low&light=daylight&seed=2&backend=' + backend);
  await page.check('#drag');
}
const lose = (page) => page.evaluate(async () => {
  const device = window.gameDevice();
  if (device) { device.destroy(); await device.lost; return; }
  (window.extension = document.querySelector('#game canvas').getContext('webgl2').getExtension('WEBGL_lose_context')).loseContext();
});
const recovered = (page) => until(page, () => !['idle', 'recovering'].includes(window.arcticLeap.graphics().recovery.phase));

/** Loses the graphics in the middle of a replay and lets them come back. Nothing of the game may have changed. */
async function loseInReplay(page, resume) {
  const before = await snapshot(page);
  await lose(page);
  if (native) await recovered(page);
  else {
    await until(page, () => window.arcticLeap.graphics().phase === 'lost');
    await page.evaluate(() => { window.gpu10Frame(16); window.extension.restoreContext(); });
    await until(page, () => window.arcticLeap.graphics().phase === 'ready');
  }
  const after = await snapshot(page);
  expect(after).toMatchObject({ state: before.state, aim: before.aim, phase: 'ready', panel: 'Paused' });
  if (native) expect(after).toMatchObject({ recovery: { phase: 'recovered', generation: before.recovery.generation + 1 }, gpuFailure: null, recoveryCleanupFailure: null });
  console.log('lost and back', JSON.stringify({ tick: after.state.tick, mode: after.state.bear.mode, recovery: after.recovery }));
  if (!resume) return;
  await press(page, 'Resume');
  await page.evaluate(() => window.gpu10Frame(0));
  if (native) await until(page, () => window.arcticLeap.graphics().gpuFramesCompleted > 0);
}
const start = (page, scenario) => startReplay(page, { seed: SEEDS[scenario], quality: 'low', expectedBackend: backend, backendParameters: { backend } });
/** The number of ticks after which `reached` is true for the first time. */
function ticksUntil(course, tape, reached) {
  const state = createGame(course);
  return tape.findIndex((control) => { stepGame(course, state, control); return reached(state); }) + 1;
}

// Goes on with a game that is under way. The first tick after a pause drops any charge.
const goOn = (page, course, state, [first, ...rest], afterPause) => {
  continueFrom(page, state);
  return driveTape(page, course, [afterPause ? { ...first, cancel: true } : first, ...rest]);
};

test('lost while swimming: twice in a row, once more, and the game ends as if nothing happened', async ({}, info) => {
  test.setTimeout(1_200_000);
  await open(info, async (page) => {
    const { course } = (await start(page, 'recovery')).identity, tape = recoveryTape(course), state = createGame(course);
    const wet = ticksUntil(course, tape, (s) => s.bear.mode === 'swim') + 8, events = [];
    const drive = async (from, to, afterPause) => { events.push(...(await goOn(page, course, state, tape.slice(from, to), afterPause)).trace.flatMap((s) => s.events.map((e) => e.type))); };
    await drive(0, wet, false);
    expect(state.bear.mode).toBe('swim');
    await loseInReplay(page, false);
    await loseInReplay(page, true);
    await drive(wet, wet + 8, true);
    await loseInReplay(page, true);
    await drive(wet + 8, undefined, true);
    expect(events).toEqual(['launch', 'splash', 'climb']);
    expect([state.bear.mode, state.bear.floe, state.tick]).toEqual(['ice', 0, tape.length]);
  });
});

test('lost in the air right after a catch: the fish counts once and the bear lands', async ({}, info) => {
  test.setTimeout(1_200_000);
  await open(info, async (page) => {
    const { course } = (await start(page, 'catch')).identity, tape = buildCatchWitness(course), state = createGame(course);
    const caught = ticksUntil(course, tape, (s) => s.score.fish === 1);
    await goOn(page, course, state, tape.slice(0, caught), false);
    expect([state.bear.mode, state.score.fish]).toEqual(['air', 1]);
    await loseInReplay(page, true);
    const { trace } = await goOn(page, course, state, tape.slice(caught), true);
    expect(trace.flatMap((s) => s.events.map((e) => e.type))).toEqual(['land']);
    expect([state.bear.mode, state.bear.floe, state.score.fish]).toEqual(['ice', 1, 1]);
  });
});

test('eight sessions one after another leave nothing behind', async ({}, info) => {
  test.setTimeout(900_000);
  await open(info, async (page) => {
    await enter(page);
    const rows = [];
    for (let i = 0; i < 8; i++) {
      await play(page, 1);
      if (i % 2) { await page.keyboard.press('Escape'); await press(page, 'Restart'); await until(page, () => window.arcticLeap.state().tick > 1); }
      await page.keyboard.press('Escape');
      await press(page, 'Exit');
      await page.evaluate(() => { delete window.arcticLeap; });
      // A device goes as soon as its last measurements have arrived.
      await until(page, () => window.seen.devices.every((d) => d.lost));
      rows.push(await page.evaluate(() => window.leftBehind()));
      console.log(JSON.stringify(rows.at(-1)));
      expect(rows[i]).toMatchObject({ canvases: 0, inGame: 0, contextsAlive: 0, devicesAlive: 0, audioOpen: 0, listeners: rows[0].listeners });
      expect(rows[i].contextsKept).toBeLessThanOrEqual(1);
      expect(rows[i].heapMB).toBeLessThan(rows[0].heapMB + 10);
    }
  });
});

if (native) {
  test('exit during recovery cancels it, and a new session works', async ({}, info) => {
    test.setTimeout(400_000);
    await open(info, async (page) => {
      await enter(page);
      await play(page);
      await lose(page);
      await until(page, () => window.arcticLeap.graphics().recovery.phase === 'recovering');
      expect(await snapshot(page)).toMatchObject({ panel: 'Graphics recovery', buttons: ['Exit'] });
      await press(page, 'Exit');
      expect((await snapshot(page)).recovery.phase).toBe('cancelled');
      // Time for a replacement that comes too late.
      await page.waitForTimeout(8000);
      expect(await page.evaluate(() => window.leftBehind())).toMatchObject({ canvases: 0, inGame: 0, devicesAlive: 0, audioOpen: 0 });
      await expect(page.locator('#title')).toBeVisible();
      await page.evaluate(() => { delete window.arcticLeap; });
      await play(page);
      expect((await snapshot(page)).recovery).toMatchObject({ phase: 'idle', generation: 0 });
    });
  });

  for (const wait of [0, 1500]) test('a replacement that is lost after ' + wait + ' ms ends in a panel with only the way out', async ({}, info) => {
    test.setTimeout(400_000);
    await open(info, async (page) => {
      await enter(page);
      await play(page);
      await page.evaluate((ms) => { window.seen.onDevice = (device) => { setTimeout(() => device.destroy(), ms); }; }, wait);
      await lose(page);
      await recovered(page);
      const failed = await snapshot(page);
      console.log(JSON.stringify(failed.recovery));
      expect(failed).toMatchObject({ panel: 'Graphics recovery failed', buttons: ['Exit'], recovery: { phase: 'failed', attempts: 1 } });
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(400);
      await page.keyboard.up('KeyW');
      expect((await snapshot(page)).state).toEqual(failed.state);
      await press(page, 'Exit');
      expect(await page.evaluate(() => window.leftBehind())).toMatchObject({ canvases: 0, inGame: 0, devicesAlive: 0, audioOpen: 0 });
    });
  });

  test('a crash of the GPU process, which the page does not cause itself, is survived', async ({}, info) => {
    test.setTimeout(400_000);
    await open(info, async (page, browser) => {
      await enter(page);
      await play(page);
      await (await browser.newBrowserCDPSession()).send('Browser.crashGpuProcess');
      await recovered(page);
      const after = await snapshot(page);
      console.log(JSON.stringify({ loss: after.lastDeviceLoss, recovery: after.recovery }));
      expect(after).toMatchObject({ panel: 'Paused', lastDeviceLoss: { reason: 'unknown' }, recovery: { phase: 'recovered', generation: 1 } });
      await press(page, 'Resume');
      await until(page, (tick) => window.arcticLeap.state().tick > tick + 5, after.state.tick);
    });
  });
}
