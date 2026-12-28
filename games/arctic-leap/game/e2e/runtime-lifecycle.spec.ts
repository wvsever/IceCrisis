import { expect, test, type Page } from '@playwright/test';
import type { DebugView } from '../src/game';
import { writeRuntimeEvidence } from './runtime-evidence.mjs';

type Harness = Window & {
  arcticLeap: DebugView;
  gpu10Restore?: () => void;
};

const seed = 20261227;
const snapshot = (page: Page) => page.evaluate(() => {
  const view = (window as unknown as Harness).arcticLeap;
  return { graphics: view.graphics(), state: view.state(), aim: view.aim(), drawn: view.drawn() };
});

async function ready(page: Page) {
  await expect(page.locator('#game canvas')).toHaveCount(1);
  await page.waitForFunction(() => {
    const view = (window as unknown as Partial<Harness>).arcticLeap;
    return view?.graphics().phase === 'ready' && view.state().tick > 10;
  }, undefined, { timeout: 60_000 });
}

test('playable WebGL 2 context loss freezes simulation, restores drawing and releases sessions', async ({ page, baseURL, browser }, info) => {
  test.setTimeout(180_000);
  const external: string[] = [], errors: string[] = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.protocol !== 'data:' && url.protocol !== 'blob:' && url.origin !== new URL(baseURL!).origin) external.push(request.url());
  });
  page.on('pageerror', error => errors.push(error.message));

  // Use the ordinary built game, with the owner-approved bundled models, not a fixture or proxy mode.
  await page.goto('/?debug&quality=low&seed=' + seed);
  await page.check('#drag');
  await page.click('#start');
  await ready(page);
  const before = await snapshot(page);
  // This is a deliberately WebGL-specific witness. Never count it as a WebGPU test.
  expect(before.graphics.backend).toBe('webgl2');
  expect(before.drawn.passes.main.calls).toBeGreaterThan(0);

  const injected = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#game canvas');
    const gl = canvas?.getContext('webgl2');
    const extension = gl?.getExtension('WEBGL_lose_context');
    if (!extension) return false;
    (window as unknown as Harness).gpu10Restore = () => extension.restoreContext();
    extension.loseContext();
    return true;
  });
  expect(injected, 'actual game canvas must support the WebGL context-loss fixture').toBe(true);
  await expect.poll(async () => (await snapshot(page)).graphics.phase).toBe('lost');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  const frozen = await snapshot(page);

  // The actual lost renderer must not advance authoritative state, including in response to held input.
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyW');
  expect((await snapshot(page)).state).toEqual(frozen.state);
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  expect((await snapshot(page)).state).toEqual(frozen.state);

  await page.evaluate(() => {
    const harness = window as unknown as Harness;
    harness.gpu10Restore!();
    delete harness.gpu10Restore;
  });
  await expect.poll(async () => (await snapshot(page)).graphics.phase, { timeout: 30_000 }).toBe('ready');
  // Restoration must not implicitly resume a paused game.
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  expect((await snapshot(page)).state).toEqual(frozen.state);
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect.poll(async () => (await snapshot(page)).state.tick, { timeout: 30_000 }).toBeGreaterThan(frozen.state.tick + 10);
  const recovered = await snapshot(page);
  expect(recovered.drawn.passes.main.calls).toBeGreaterThan(0);

  // Exit and start twice. The old renderer must be disposed and the old simulation must no longer advance.
  const sessions = [];
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
    const stopped = await snapshot(page);
    const old = await page.evaluateHandle(() => (window as unknown as Harness).arcticLeap);
    await page.getByRole('button', { name: 'Exit' }).click();
    await expect(page.locator('#game > *')).toHaveCount(0);
    expect(await old.evaluate(view => view.graphics().phase)).toBe('disposed');
    await expect(page.locator('#title')).toBeVisible();
    await page.click('#start');
    await ready(page);
    const fresh = await snapshot(page);
    expect(await old.evaluate(view => view.state().tick)).toBe(stopped.state.tick);
    expect(await old.evaluate(view => view === (window as unknown as Harness).arcticLeap)).toBe(false);
    await old.dispose();
    expect(fresh.graphics.backend).toBe('webgl2');
    expect(fresh.state.score.fish).toBe(0);
    expect(fresh.state.bear.floe).toBe(0);
    expect(fresh.drawn.passes.main.calls).toBeGreaterThan(0);
    sessions.push({ stoppedTick: stopped.state.tick, fresh, oldDisposed: true });
  }
  await expect(page.locator('#game canvas')).toHaveCount(1);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
  const evidencePath = info.outputPath('runtime-lifecycle.json');
  await writeRuntimeEvidence(evidencePath, {
      schema: 1, seed, quality: 'low',
      browser: browser.version(), actualBackend: 'webgl2',
      lossFixture: 'WEBGL_lose_context on actual gameplay canvas',
      qualification: 'Software CI functional evidence; not physical GPU or WebGPU qualification',
      before, frozen, recovered, sessions, external, errors,
  });
  await info.attach('runtime-lifecycle.json', { path: evidencePath, contentType: 'application/json' });
});
