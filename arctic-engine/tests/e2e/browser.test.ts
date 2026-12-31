import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { demand, files, launch, listen, options, run, software } from '../../e2e/browser.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'e2e-'));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it('reads options and stops at one it does not know', () => {
  const known = { gpu: true, backend: ['webgpu', 'webgl2'], root: 'list', only: 'text' } as const;
  expect(options(known, ['out', '--gpu', '--backend=webgl2', '--root=a', '--root=b', '--only=x=y'])).toEqual({ words: ['out'], gpu: true, backend: 'webgl2', root: ['a', 'b'], only: 'x=y' });
  vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(process, 'exit').mockImplementation(() => { throw new Error('stopped'); });
  for (const wrong of ['--gpus', '--backend=metal']) expect(() => options(known, [wrong]), wrong).toThrow('stopped');
});
it('draws in software only when no graphics card is asked for', async () => {
  for (const name of ['CHANNEL', 'CHROME_PATH']) vi.stubEnv(name, undefined);
  const chromium = { launch: async (o: any) => o };
  expect(await launch(chromium, { gpu: true })).toEqual({ channel: 'chrome', headless: true, args: [] });
  expect(await launch(chromium)).toEqual({ channel: 'chromium', headless: true, args: software('webgpu') });
  expect(software('webgl2', 'linux').join()).not.toMatch(/webgpu|vulkan/i);
  expect(software('webgpu', 'linux')).toContain('--use-vulkan=swiftshader'); expect(software('webgpu', 'win32')).not.toContain('--use-vulkan=swiftshader');
});
it('refuses another backend or card than asked', () => {
  const soft = { backend: 'webgpu', card: 'google swiftshader', software: false }, card = { backend: 'webgpu', card: 'nvidia ada', software: false };
  demand(soft, { backend: 'webgpu' }); demand(card, { backend: 'webgpu', gpu: true });
  expect(() => demand(soft, { backend: 'webgl2' })).toThrow('got webgpu');
  expect(() => demand(soft, { backend: 'webgpu', gpu: true })).toThrow('Not drawn by the graphics card');
  expect(() => demand(card, { backend: 'webgpu' })).toThrow('Not drawn in software');
  expect(() => demand({ ...card, software: true }, { backend: 'webgpu', gpu: true })).toThrow();
  expect(() => demand({ ...card, card: '' }, { backend: 'webgpu', gpu: true })).toThrow('unknown card');
});
it('tells errors and graphics warnings, and no advice about speed', () => {
  const hear: Record<string, (x: any) => void> = {}, told: string[] = [], say = (type: string, text: string) => hear.console!({ type: () => type, text: () => text });
  listen({ on: (event: string, f: (x: any) => void) => { hear[event] = f; } }, (p) => told.push(p), /by the check/);
  hear.pageerror!(new Error('broken')); say('error', 'no file'); say('warning', 'THREE.Material: wrong'); say('log', 'GPU'); say('warning', 'old browser'); say('warning', 'THREE.BufferGeometry: x');
  say('warning', 'GL Driver Message (OpenGL, Performance, GL_CLOSE_PATH_NV, High): GPU stall due to ReadPixels'); say('error', 'made by the check');
  expect(told).toEqual(['page error: broken', 'error: no file', 'warning: THREE.Material: wrong']);
});
it('serves a build and nothing outside it', async () => {
  const at = folder(); await expect(files(at)).rejects.toThrow('no build'); writeFileSync(join(at, 'index.html'), 'game');
  const server = await files(at);
  try {
    const page = await fetch(`${server.url}/?debug`); expect(await page.text()).toBe('game'); expect(page.headers.get('content-type')).toBe('text/html');
    for (const wrong of ['/missing.js', '/..%2f..%2fetc%2fpasswd']) expect((await fetch(server.url + wrong)).status, wrong).toBe(404);
  } finally { server.stop(); }
});
it('waits for the server of a game, and says when it stops', async () => {
  const at = folder(), good = join(at, 'good.mjs'), bad = join(at, 'bad.mjs');
  writeFileSync(good, "import { createServer } from 'node:http'; setTimeout(() => createServer((q, r) => r.end(process.argv[2] + process.env.WORD)).listen(process.env.PORT), 100);"); writeFileSync(bad, 'process.exit(3)');
  const server = await run([good, 'a'], { env: { WORD: 'b' } }); try { expect(await (await fetch(server.url)).text()).toBe('ab'); } finally { server.stop(); }
  await expect(run([bad])).rejects.toThrow('stopped: 3');
});
