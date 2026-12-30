import { expect, test, type Page } from '@playwright/test';
import type { DebugView } from '../src/game';
import { modelsFor } from '../src/assets/ids';
import { generateCourse } from '../src/world/generate';
import { sha256, writeRuntimeEvidence, type AssetReceipt } from './runtime-evidence.mjs';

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

  // Disable HTTP caching only in this functional witness so every startup produces
  // observable response bodies. This test is not a cache or performance benchmark.
  await page.route('**/models/**', route => route.continue());
  const expectedPaths = modelsFor(generateCourse(seed)).flatMap(id => ['models/' + id + '.glb', 'models/' + id + '.levels']);
  const assetReads: Promise<AssetReceipt>[] = [], assetSessions: AssetReceipt[][] = [];
  let cursor = 0;
  page.on('response', response => {
    const url = new URL(response.url());
    if (!/\.(glb|levels)$/i.test(url.pathname)) return;
    const path = url.pathname.slice(1) + url.search, status = response.status();
    assetReads.push(response.body().then(body => ({ path, status, bytes: body.byteLength, sha256: sha256(body) }))
      .catch(error => ({ path, status, bytes: -1, sha256: '', error: String(error) })));
  });
  const captureAssets = async () => {
    const end = assetReads.length;
    const receipts = await Promise.all(assetReads.slice(cursor, end));
    cursor = end;
    expect(receipts.map(r => r.path).sort()).toEqual([...expectedPaths].sort());
    assetSessions.push(receipts);
  };

  // Use the ordinary built game, with the owner-approved bundled models, not a fixture or proxy mode.
  await page.goto('/?debug&backend=webgl2&quality=low&seed=' + seed);
  await page.check('#drag');
  await page.click('#start');
  await ready(page);
  await captureAssets();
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
    const oldContext = await page.evaluateHandle(() => document.querySelector<HTMLCanvasElement>('#game canvas')!.getContext('webgl2')!);
    expect(await oldContext.evaluate(gl => gl.isContextLost())).toBe(false);
    await page.getByRole('button', { name: 'Exit' }).click();
    await expect(page.locator('#game > *')).toHaveCount(0);
    expect(await old.evaluate(view => view.graphics().phase)).toBe('disposed');
    await expect.poll(() => oldContext.evaluate(gl => gl.isContextLost())).toBe(true);
    await expect(page.locator('#title')).toBeVisible();
    await page.click('#start');
    await ready(page);
    await captureAssets();
    const fresh = await snapshot(page);
    expect(await oldContext.evaluate(gl => {
      const current = document.querySelector<HTMLCanvasElement>('#game canvas')!.getContext('webgl2');
      return gl.isContextLost() && current !== null && current !== gl && !current.isContextLost();
    })).toBe(true);
    await oldContext.dispose();
    expect(await old.evaluate(view => view.state().tick)).toBe(stopped.state.tick);
    expect(await old.evaluate(view => view === (window as unknown as Harness).arcticLeap)).toBe(false);
    await old.dispose();
    expect(fresh.graphics.backend).toBe('webgl2');
    expect(fresh.state.score.fish).toBe(0);
    expect(fresh.state.bear.floe).toBe(0);
    expect(fresh.drawn.passes.main.calls).toBeGreaterThan(0);
    sessions.push({ stoppedTick: stopped.state.tick, fresh, oldDisposed: true, oldContextLost: true, distinctLiveContext: true });
  }
  await expect(page.locator('#game canvas')).toHaveCount(1);
  const finalView = await page.evaluateHandle(() => (window as unknown as Harness).arcticLeap);
  const finalContext = await page.evaluateHandle(() => document.querySelector<HTMLCanvasElement>('#game canvas')!.getContext('webgl2')!);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Exit' }).click();
  await expect(page.locator('#game > *')).toHaveCount(0);
  expect(await finalView.evaluate(view => view.graphics().phase)).toBe('disposed');
  await expect.poll(() => finalContext.evaluate(gl => gl.isContextLost())).toBe(true);
  await finalContext.dispose();
  await finalView.dispose();
  expect(assetSessions).toHaveLength(3);
  expect(cursor).toBe(assetReads.length);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
  const evidencePath = info.outputPath('runtime-lifecycle.json');
  await writeRuntimeEvidence(evidencePath, {
      schema: 2, seed, quality: 'low',
      browser: browser.version(), actualBackend: 'webgl2',
      lossFixture: 'WEBGL_lose_context on actual gameplay canvas',
      qualification: 'Software CI functional evidence; not physical GPU or WebGPU qualification',
      before, frozen, recovered, sessions, external, errors, finalContextLost: true,
      resourceScope: 'Actual WebGL contexts lost on exit; GPU allocation bytes, individual resource destruction and garbage collection not attested',
      assetCapture: 'HTTP cache disabled for this witness; observed successful startup response bodies, not model rendering or Factory acceptance',
  }, { expectedPaths, sessions: assetSessions });
  await info.attach('runtime-lifecycle.json', { path: evidencePath, contentType: 'application/json' });
});
