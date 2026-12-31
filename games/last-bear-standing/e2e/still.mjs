/**
 * Pictures of fixed moments of a match: node e2e/still.mjs [folder] [--gpu] [--only=a,b] [--size=1280x720] [--backend=webgpu] [--lens=58] [--frames=300] [--parts]
 * With more than 20 frames it also says how long a picture takes, in milliseconds; --parts then draws each case again without one part at a time.
 * Without --gpu it draws in software, which shows what the picture looks like and nothing about speed.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { examine, sha256, revision } from '../../../arctic-engine/e2e/pictures.ts';
import { launch, open } from '../../common/e2e/browser.mjs';

const words = process.argv.slice(2), option = (name, usual) => words.find((w) => w.startsWith(`--${name}=`))?.slice(name.length + 3) ?? usual;
const gpu = words.includes('--gpu'), folder = resolve(words.find((w) => !w.startsWith('--')) ?? 'test-results/still'), [width, height] = option('size', '1280x720').split('x').map(Number), backend = option('backend', 'webgpu'), lens = option('lens', '58');
const cases = option('only', 'start,sunward,close,jump,swim,crack,storm,above,low').split(',');
const PARTS = 'nothing,mirror,shore,sea,sky,shadows,land,bergs,drift,fur,bears,ice,snow,tracks,pixels,picture,contact,glare'; if (words.some((w) => w.startsWith('--parts'))) cases.splice(0, Infinity, ...cases.flatMap((id) => [id, ...option('parts', PARTS).split(',').map((part) => `${id}&without=${part}`), `${id}&again`]));
await mkdir(folder, { recursive: true });
const server = await createServer({ server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen(); const url = server.resolvedUrls.local[0], pictures = []; let failed = 0;
try {
  // Two at a time, or one when time is measured.
  await Promise.all((option('frames', 3) > 20 ? [1] : [1, 2]).map(async () => { for (let id; (id = cases.shift());) {
    // A browser of its own for each, as software graphics are slow to clean up after a page.
    const browser = await launch(gpu);
    try {
      const { page, problems } = await open(browser, `${url}e2e/still.html?case=${id}&backend=${backend}&frames=${option('frames', 3)}&lens=${lens}`, { size: { width, height } });
      const seen = await page.waitForFunction(() => window.still, null, { timeout: 240_000 }).then((h) => h.jsonValue()); if (seen.failure) throw new Error(seen.failure);
      const file = join(folder, `${id.replace(/&(without=)?/, '-')}.png`); const data = await page.screenshot({ path: file, timeout: 120_000 });
      // Without one of its parts a picture may well be empty.
      if (!id.includes('&without')) problems.push(...await examine(page, data, seen.backend, { width, height, backend })); if (problems.length) failed++;
      pictures.push({ id, sha256: sha256(data), ...seen, problems }); console.log(problems.length ? 'FAIL' : 'ok  ', id, JSON.stringify({ tick: seen.tick, calls: seen.calls, triangles: seen.triangles, ms: seen.ms }), problems.slice(0, 3).join('\n'));
    } catch (e) { failed++; console.log('FAIL', id, String(e).slice(0, 900)); } finally { await browser.close(); }
  } }));
} finally {
  await writeFile(join(folder, 'record.json'), JSON.stringify({ schema: 1, ...revision('.', '../common', '../ice-race', '../../arctic-engine'), graphics: gpu ? 'graphics card' : 'software', backend, width, height, pictures }, null, 1)); await server.close();
}
process.exitCode = failed ? 1 : 0;
