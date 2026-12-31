import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { writeFile } from 'node:fs/promises';
import { reviewHead, reviewBearSelection } from '../e2e/pb10-node.mjs';
import { sha256 } from '../e2e/runtime-evidence.mjs';

// Explicit opt-in DEV lighting configuration only; not a mandatory legacy probe.
// Each control loads a fresh instance, keeping the node graph and authored map
// inputs independent. No required visual difference: a null result is useful.
test('FR2-09 staged coat map contribution on actual requested backend', async ({ page, browser }, info) => {
  test.setTimeout(300_000);
  const requested = process.env.GPU_CI_BACKEND, head = reviewHead();
  expect(['webgpu','webgl2']).toContain(requested);
  const selection = await reviewBearSelection(head);
  expect(selection.identity.stage).toBe('DEV');
  const server = await createServer({ plugins: selection.plugins, server: { host: '127.0.0.1', port: 0, strictPort: true } });
  try {
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw Error('Missing FR2-09 fixture address');
    const origin = 'http://127.0.0.1:' + address.port;
    const errors = [], external = [], failedResources = [], frames = [], sessions = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', r => { const url = new URL(r.url()); if (!['data:','blob:'].includes(url.protocol) && url.origin !== origin) external.push(r.url()); });
    page.on('response', r => { if (r.status() >= 400) failedResources.push(r.status() + ' ' + r.url()); });
    const assetNames = ['polar-bear-cub.glb','polar-bear-cub.levels'];
    for (const [label,control] of [['authored','authored'],['ao-off','ao-off'],
      ['normal-off','normal-off'],['authored-repeat','authored']]) {
      const pending = assetNames.map(name => page.waitForResponse(r => r.url() === origin + '/models/' + name));
      await page.goto(origin + '/e2e/fixtures/pb10-presentation.html?backend=' + requested + '&stage=DEV&materialControl=' + control);
      const assets = await Promise.all(pending.map(async (response,i) => {
        const r = await response, name = assetNames[i], bytes = await r.body(), digest = sha256(bytes);
        expect(r.ok()).toBe(true);
        expect(digest).toBe(await selection.assetSha256(name));
        return { name, bytes: bytes.length, sha256: digest };
      }));
      if (sessions.length) expect(assets).toEqual(sessions[0].assets);
      await page.waitForFunction(() => window.pb10Status !== undefined, undefined, { timeout: 120_000 });
      const status = await page.evaluate(() => window.pb10Status);
      expect(status.status, status.reason).toBe('ready');
      expect(status.actual).toBe(requested);
      sessions.push({ label, control, assets });
      try {
        for (const variant of ['dry','no-direct']) {
          const f = await page.evaluate(v => window.pb10Draw('daylight', v), variant);
          expect(f.stage).toBe('DEV');
          expect(f.backend).toBe(requested);
          expect(f.profile).toBe('daylight');
          expect(f.variant).toBe(variant);
          expect(f.width).toBe(640);
          expect(f.height).toBe(360);
          expect(f.readback.bytes).toBe(f.width*f.height*4);
          expect(f.readback.sha256).toMatch(/^[a-f0-9]{64}$/);
          expect(f.readback.distinctColors).toBeGreaterThan(2);
          expect(f.materialControl.control).toBe(control);
          const { authored, skin, shell } = f.materialControl;
          expect(authored.aoIntensity).toBeGreaterThan(0);
          expect(authored.normalScale.some(v => v !== 0)).toBe(true);
          for (const m of [skin,shell]) {
            expect(m.name).toBe('bear-coat');
            expect(m.metalness).toBe(0);
            expect(m.mapsPreserved).toBe(true);
            expect(m.aoIntensity).toBe(control === 'ao-off' ? 0 : authored.aoIntensity);
            expect(m.normalScale).toEqual(control === 'normal-off' ? [0,0] : authored.normalScale);
          }
          expect(skin.normalMapPresent).toBe(true);
          expect(shell.normalMapPresent).toBe(false);
          expect(f.calls).toBeGreaterThan(0);
          expect(f.triangles).toBeGreaterThan(0);
          expect(f.coat.shellLayers).toBeGreaterThan(0);
          const baseline = frames.find(x => x.label === 'authored' && x.variant === variant);
          if (baseline) {
            for (const key of ['camera','projection','pose','quality','exposure','components','environmentIntensity',
                'sun','bounce','wetCoat','coat','calls','triangles']) expect(f[key], key).toEqual(baseline[key]);
            expect(authored).toEqual(baseline.materialControl.authored);
          }
          const file = label + '-' + variant + '.png', path = info.outputPath(file);
          const png = await page.locator('#pb10-capture').screenshot({ path, scale: 'css' });
          expect(png.subarray(0,16).toString('hex')).toBe('89504e470d0a1a0a0000000d49484452');
          expect([png.readUInt32BE(16),png.readUInt32BE(20)]).toEqual([640,360]);
          await info.attach(file, { path, contentType: 'image/png' });
          frames.push({ ...f, label, file, pngSha256: sha256(png), pngBytes: png.length,
            baseline: label === 'authored' ? null : 'authored-' + variant + '.png' });
        }
      } finally { await page.evaluate(() => { window.pb10Dispose(); window.pb10Dispose(); }); }
      await expect(page.locator('canvas')).toHaveCount(0);
    }
    expect(frames).toHaveLength(8);
    expect(new Set(frames.map(f => f.file)).size).toBe(8);
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    expect(failedResources).toEqual([]);
    const receipt = { head, requested, actual:requested, status:'rendered', browser:browser.version(),
      model:selection.identity, sessions, frames, errors, external, failedResources,
      scope:'controlled DEV coat map scalar ablation; not a material correction, playable game capture or hardware qualification' };
    const body = JSON.stringify(receipt,null,2);
    await writeFile(info.outputPath('fr209-coat-map-review.json'), body + '\n');
    await info.attach('fr209-coat-map-review', {body, contentType:'application/json'});
  } finally { await server.close(); }
});
