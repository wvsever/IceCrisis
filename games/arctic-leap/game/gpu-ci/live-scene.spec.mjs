import { expect, test } from '@playwright/test';
import { createServer } from 'vite';

const requested = process.env.GPU_CI_BACKEND;

/** The scene of the game itself, drawn at one moment with the WebGL game and with the node materials on the requested backend.
 * In the WebGL 2 lane those run on Three's own WebGL backend, which players never get: see fixtures/live-scene.html. */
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
    for (const [kind, light, quality] of pictures) {
      const report = await page.evaluate((asked) => window.showScene(...asked), [kind, light, quality]);
      expect(report).toMatchObject({ api: kind === 'nodes' ? requested : 'webgl2', phase: 'ready', errors: [] });
      if (kind === 'nodes') expect(report.pictures).toBe(2);
      await expect(page.locator('canvas')).toHaveCount(1);
      const png = await page.screenshot({ path: info.outputPath(`${frames.length}-${kind}-${light}-${quality}.png`), clip: { x: 0, y: 0, width: 480, height: 270 } });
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

/** How far two pictures lie apart, 0–255: on average and at the worst block. */
function apart(a, b) {
  const far = a.blocks.map((block, i) => Math.max(...block.map((v, c) => Math.abs(v - b.blocks[i][c]))));
  return { mean: far.reduce((sum, v) => sum + v) / far.length, most: Math.max(...far) };
}

test('WG-04 polar night of the live node scene looks like the WebGL game at every quality', async ({ browser }, info) => {
  test.setTimeout(240_000);
  const qualities = ['low', 'medium', 'high'];
  await live(browser, info, 'wg04-live-night', qualities.flatMap((q) => [['webgl', 'aurora', q], ['nodes', 'aurora', q]]), (frames) => {
    qualities.forEach((quality, i) => {
      const [webgl, nodes] = frames.slice(2 * i, 2 * i + 2), far = apart(webgl, nodes);
      // A sea in the colours of the day lay 60 apart on average.
      expect(far.mean, quality).toBeLessThan(5);
      expect(far.most, quality).toBeLessThan(40);
      // The preview of a safe jump keeps its green instead of burning out.
      expect(nodes.marks, quality + ' marks').toBeGreaterThan(0.75 * webgl.marks);
      expect(nodes.around.length).toBeGreaterThan(2);
      nodes.around.forEach((v, n) => expect(Math.abs(v - webgl.around[n]), quality + ' fish ' + n).toBeLessThan(15));
    });
  });
});

test('WG-03 live node scene goes through every light in fresh sessions and comes back to the same picture', async ({ browser }, info) => {
  test.setTimeout(240_000);
  const lights = ['aurora', 'daylight', 'overcast', 'golden-hour', 'aurora'];
  await live(browser, info, 'wg03-live-lights', [...lights.map((light) => ['nodes', light, 'low']), ['webgl', 'overcast', 'low']], (frames) => {
    expect(apart(frames[0], frames[4]).most, 'nothing of the other lights is left').toBeLessThan(1);
    expect(apart(frames[2], frames[5]).mean, 'overcast as in WebGL').toBeLessThan(5);
    for (let i = 1; i < 5; i++) expect(apart(frames[i - 1], frames[i]).mean, lights[i - 1] + ' to ' + lights[i]).toBeGreaterThan(4);
  });
});
