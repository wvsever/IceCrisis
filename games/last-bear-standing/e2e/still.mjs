/**
 * Pictures of fixed moments of a match: node e2e/still.mjs [folder] [--gpu] [--only=a,b] [--size=1280x720] [--backend=webgpu] [--lens=58] [--frames=300] [--parts] [--passes] [--split=Scene]
 * With more than 20 frames it also says how long a picture takes, in milliseconds; --parts then draws each case again without one part at a time.
 * --passes asks the graphics card how long each pass takes; --split=Scene also cuts the passes into pictures of that name at each other material. That slows the whole, so only the shares count.
 * --land draws the landscape of a development build, from the folder in DEVELOPMENT_CONTENT.
 * Without --gpu it draws in software, which shows what the picture looks like and nothing about speed.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { examine, sha256, revision } from '../../../arctic-engine/e2e/pictures.ts';
import { takeFrames } from '../../../arctic-engine/e2e/frames.mjs';
import { demand, launch, open, seen as observe } from '../../../arctic-engine/e2e/on-foot.mjs';

const words = process.argv.slice(2), option = (name, usual) => words.find((w) => w.startsWith(`--${name}=`))?.slice(name.length + 3) ?? usual;
const gpu = words.includes('--gpu'), folder = resolve(words.find((w) => !w.startsWith('--')) ?? 'test-results/still'), [width, height] = option('size', '1280x720').split('x').map(Number), backend = option('backend', 'webgpu'), lens = option('lens', '58');
const cases = option('only', 'start,sunward,close,jump,swim,crack,storm,above,low').split(',');
const PARTS = 'nothing,mirror,shore,sea,sky,shadows,land,bergs,drift,fur,bears,ice,snow,tracks,pixels,picture,contact,glare'; if (words.some((w) => w.startsWith('--parts'))) cases.splice(0, Infinity, ...cases.flatMap((id) => [id, ...option('parts', PARTS).split(',').map((part) => `${id}&without=${part}`), `${id}&again`]));
const reuse = words.includes('--reuse-browser') || process.env.LBS_REUSE_BROWSER === '1';
const split = option('split', ''), passes = split !== '' || words.includes('--passes');
const measured = Number(option('frames', 3)) > 20;
const smokeOnDemand = words.includes('--smoke-on-demand');
if (smokeOnDemand && (gpu || backend !== 'webgpu' || cases.length !== 1 || cases[0] !== 'start' || Number(option('frames', 3)) !== 2 || words.some(w => w.startsWith('--parts')))) throw Error('On-demand smoke requires one start view, software WebGPU and two frames');
if (reuse && measured) throw Error('Browser reuse is for capture orchestration, not independent frame-speed measurements');
const lanes = measured ? 1 : Math.min(2, cases.length);
const requested = [...cases], timings = [], sessionStart = performance.now(), cpuStart = process.cpuUsage();
let launches = 0, contexts = 0, browserCloseMs = 0, nodePeakRssBytes = process.memoryUsage().rss;
const sample = () => { nodePeakRssBytes = Math.max(nodePeakRssBytes, process.memoryUsage().rss); };
await mkdir(folder, { recursive: true });
const server = await createServer({ ...(words.includes('--land') ? { mode: 'development-content' } : {}), server: { port: 0, hmr: false }, logLevel: 'error' }); await server.listen(); const url = server.resolvedUrls.local[0], pictures = []; let failed = 0;
try {
  // Keep the existing lane count. Opt-in reuse shares a process only within a
  // lane; every case still gets its own fresh context, document and renderer.
  // Fresh process mode remains the baseline: software GPU cleanup can be slow.
  await Promise.all(Array.from({ length: lanes }, (_, lane) => (async () => {
    let browser;
    const closeBrowser = async () => {
      if (!browser) return;
      const closing = browser; browser = undefined;
      const started = performance.now();
      try { await closing.close(); }
      catch (error) { failed++; console.log('FAIL browser cleanup', lane, String(error)); }
      finally { browserCloseMs += performance.now() - started; sample(); }
    };
    try {
      for (let id; (id = cases.shift());) {
        const started = performance.now(), timing = { id, lane, launchMs: 0, contextMs: 0, readyMs: 0, screenshotMs: 0, verifyMs: 0, cleanupMs: 0, success: false };
        let context;
        try {
          if (!browser) {
            const at = performance.now(); launches++;
            try { browser = await launch(gpu); }
            finally { timing.launchMs = performance.now() - at; }
          }
          let at = performance.now();
          context = await browser.newContext({ viewport: { width, height } });
          contexts++; if (passes) await takeFrames(context, { timers: true, split });
          timing.contextMs = performance.now() - at;
          at = performance.now();
          const { page, problems } = await open(browser, `${url}e2e/still.html?case=${id}&backend=${backend}&frames=${option('frames', 3)}&lens=${lens}${smokeOnDemand ? '&smokeOnDemand=1' : ''}${gpu ? '' : '&far=1024'}`, { size: { width, height }, context });
          const seen = await page.waitForFunction(() => window.still, null, { timeout: words.includes('--land') ? 900_000 : 240_000 }).then((h) => h.jsonValue()); if (seen.failure) throw new Error(seen.failure);
          timing.readyMs = performance.now() - at;
          if (smokeOnDemand) {
            const actual = await observe(page);
            demand(actual, { backend: 'webgpu' });
            if (actual.presented < 2 || actual.errors.length) throw Error(`WebGPU smoke witness: ${JSON.stringify(actual)}`);
            if (seen.phases?.compilation !== 'on-demand') throw Error('Missing on-demand smoke phase record');
            seen.witness = actual;
          }
          at = performance.now();
          const file = join(folder, `${id.replace(/&(without=)?/, '-')}.png`); const data = await page.screenshot({ path: file, timeout: 120_000 });
          timing.screenshotMs = performance.now() - at;
          at = performance.now();
          // Without one of its parts a picture may well be empty.
          if (!id.includes('&without')) problems.push(...await examine(page, data, seen.backend, { width, height, backend })); if (problems.length) failed++;
          pictures.push({ id, sha256: sha256(data), ...seen, problems }); console.log(problems.length ? 'FAIL' : 'ok  ', id, JSON.stringify({ tick: seen.tick, calls: seen.calls, triangles: seen.triangles, ms: seen.ms, phases: seen.phases }), problems.slice(0, 3).join('\\n'));
          if (seen.card) { console.log(`     card ${seen.card.median} ms`); for (const { name, ms } of seen.card.passes.slice(0, 45)) console.log(`     ${ms.toFixed(3).padStart(7)}  ${name}`); }
          timing.verifyMs = performance.now() - at;
          timing.success = !problems.length;
        } catch (e) { failed++; console.log('FAIL', id, String(e).slice(0, 900)); }
        finally {
          const at = performance.now();
          if (reuse && context) {
            try { await context.close(); }
            catch (e) {
              // Do not reuse a process after an unsuccessful context teardown.
              failed++; timing.success = false; console.log('FAIL context cleanup', id, String(e));
              await closeBrowser();
            }
          }
          if (!reuse || !timing.success) await closeBrowser();
          timing.cleanupMs = performance.now() - at;
          timing.elapsedMs = performance.now() - started;
          timings.push(timing); sample();
        }
      }
    } finally { await closeBrowser(); }
  })()));
} finally {
  try {
    const cpu = process.cpuUsage(cpuStart);
    await writeFile(join(folder, 'record.json'), JSON.stringify({ schema: 1, ...revision('.', '../common', '../../arctic-engine'), graphics: gpu ? 'graphics card' : 'software', backend, width, height, pictures,
      orchestration: { schema: 1, mode: reuse ? 'process-reuse' : 'fresh-process', requested, lanes, launches, contexts, browserCloseMs,
        elapsedMs: performance.now() - sessionStart, nodeCpuMicroseconds: cpu.user + cpu.system,
        nodePeakSampledRssBytes: nodePeakRssBytes, frames: Number(option('frames', 3)), lens: Number(lens), failed, timings } }, null, 1));
  } finally { await server.close(); }
}
process.exitCode = failed ? 1 : 0;
