import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { alike, apart, LIGHT_ORDER as lights, lightPictures, nightPictures } from './live-scene-contract.mjs';

const requested = process.env.GPU_CI_BACKEND;

/** The scene of the game itself, drawn at one moment on the requested backend. */
async function live(browser, info, name, pictures, check) {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0, strictPort: true } });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } }), errors = [], external = [], frames = [];
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('No fixture TCP address');
    const origin = 'http://127.0.0.1:' + address.port;
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (!['data:', 'blob:'].includes(url.protocol) && url.origin !== origin) external.push(request.url());
    });
    await page.goto(origin + '/gpu-ci/fixtures/live-scene.html?backend=' + requested);
    await page.waitForFunction(() => window.liveScene === 'ready', undefined, { timeout: 60_000 });
    expect(await page.evaluate(() => window.verdict)).toBe('safe');
    for (const [light, quality] of pictures) {
      const report = await page.evaluate((asked) => window.showScene(...asked), [light, quality]);
      expect(report).toMatchObject({ api: requested, phase: 'ready', errors: [] });
      expect(report.pictures).toBe(2);
      await expect(page.locator('canvas')).toHaveCount(1);
      const png = await page.screenshot({ path: info.outputPath(`${frames.length}-${light}-${quality}.png`), clip: { x: 0, y: 0, width: 480, height: 270 } });
      const measured = await page.evaluate(([data, fish]) => window.measure('data:image/png;base64,' + data, fish), [png.toString('base64'), report.fish]);
      frames.push({ ...report, ...measured });
    }
    check(frames);
    await page.evaluate(() => window.closeScene());
    await expect(page.locator('canvas')).toHaveCount(0);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
  } finally {
    await info.attach(name, { body: JSON.stringify({ head: process.env.HEAD_SHA ?? null, requested, frames, errors, external,
      environment: 'software rendering of the live scene in a fixture; not a playable session, hardware or artistic acceptance' }), contentType: 'application/json' });
    await page.close();
    await server.close();
  }
}

test('WG-04 polar night of the live node scene looks the same at every quality', async ({ browser }, info) => {
  test.setTimeout(240_000);
  await live(browser, info, 'wg04-live-night', nightPictures, (frames) => {
    for (const frame of frames) expect(alike(frame, frames[0]), `${frame.quality}: ${JSON.stringify([apart(frame, frames[0]), frame.marks, frame.around, frames[0].around])}`).toBe(true);
  });
});

test('WG-03 live node scene goes through every light in fresh sessions and comes back to the same picture', async ({ browser }, info) => {
  test.setTimeout(240_000);
  await live(browser, info, 'wg03-live-lights', lightPictures, (frames) => {
    expect(apart(frames[0], frames[4]).most, 'nothing of the other lights is left').toBeLessThan(1);
    for (let i = 1; i < 5; i++) expect(apart(frames[i - 1], frames[i]).mean, lights[i - 1] + ' to ' + lights[i]).toBeGreaterThan(4);
  });
});
