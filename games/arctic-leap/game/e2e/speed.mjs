/**
 * Times the built game at each quality, standing at the start: node e2e/speed.mjs [out.json] [--gpu] [--root=<games/arctic-leap/game of a worktree>]... [--quality=low]... [--backend=webgpu|webgl2] [--seconds=15] [--repeat=2] [--headless] [--extra=ahead=2]...
 * Each --extra times the same build once more with that in its address, such as ahead=2 for a shorter queue of pictures.
 * Every root needs its own build in dist/. Two are timed in turn: A B, A B. Leave the window in front and do not touch the computer.
 * Without --gpu it draws in software. That only shows that the script works, and the result says so.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { demand, files, launch, listen, options, witness } from '../../../../arctic-engine/e2e/browser.ts';
import { revision } from '../../../../arctic-engine/e2e/pictures.ts';

const o = options({ gpu: true, headless: true, extra: 'list', root: 'list', quality: 'list', backend: ['webgpu', 'webgl2'], seconds: 'number', repeat: 'number' }), { gpu = false, backend = 'webgpu', root = ['.'], quality = ['low', 'medium', 'high'], extra = [], headless = !gpu } = o;
const seconds = Number(o.seconds ?? 15), repeat = Number(o.repeat ?? 2), out = resolve(o.words[0] ?? 'test-results/speed.json'), size = gpu ? { width: 1920, height: 1080 } : { width: 320, height: 180 };
if (!(seconds > 0 && repeat > 0) || quality.some((q) => !['low', 'medium', 'high'].includes(q))) { console.error('--seconds and --repeat are numbers over 0; --quality is low, medium or high'); process.exit(2); }
const result = { kind: gpu ? 'measurement on the graphics card' : 'SOFTWARE DRAWING, NOT A MEASUREMENT', started: new Date().toISOString(), backend, ...size, seconds, games: root.map((r, n) => ({ name: 'AB'[n] ?? String(n), root: resolve(r), ...revision(r) })), runs: [] };

for (let turn = 1; turn <= repeat; turn++) for (const q of quality) for (const game of result.games) for (const more of ['', ...extra]) {
  const problems = [], run = { game: game.name, quality: q, turn, extra: more, problems }, server = await files(join(game.root, 'dist')), browser = await launch(chromium, { gpu, backend, headless });
  result.runs.push(run);
  try {
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1 }); page.setDefaultTimeout(300_000); listen(page, (p) => problems.push(p)); await witness(page);
    await page.goto(`${server.url}/?debug&quality=${q}&light=daylight&seed=20261227&backend=${backend}${more && '&' + more}`);
    await page.click('#start:not([disabled])'); await page.waitForFunction(() => window.arcticLeap?.state().tick > 60);
    const pictures = await page.evaluate((ms) => new Promise((done) => {
      const made = () => window.arcticLeap.graphics().gpuFramesCompleted ?? 0, from = performance.now(), first = made(); let offered = 0;
      const count = () => { const past = performance.now() - from; if (past < ms) { offered++; requestAnimationFrame(count); } else done({ offered, drawn: made() - first, seconds: past / 1000 }); };
      requestAnimationFrame(count);
    }), seconds * 1000);
    // The canvas of this game has no name that the witness knows, so the card comes from the adapter it noted, or from the game's own report.
    const real = await page.evaluate(() => { const { adapter } = window.__graphics, { renderer } = window.arcticLeap.drawn(), native = renderer === 'WebGPU'; return { backend: native ? 'webgpu' : 'webgl2', card: native ? [adapter?.vendor, adapter?.architecture, adapter?.description].filter(Boolean).join(' ') : renderer, software: native && adapter?.isFallbackAdapter === true }; });
    demand(real, { backend, gpu });
    const { frame, cpu, gpu: elapsed, webgpuTiming: w, peak, share = 1, width, height } = await page.evaluate(() => window.arcticLeap.drawn());
    Object.assign(run, { card: real.card, pictures, fence: w?.queueFence ?? null, frame, cpu, graphics: w?.timestamp.elapsed ?? elapsed?.elapsed ?? null, passes: w && Object.fromEntries(Object.entries(w.renderPasses).map(([k, v]) => [k, v.elapsed])), share, width, height, peak });
    const ms = (s) => s?.samples ? s.p50.toFixed(1).padStart(6) : '  none';
    console.log(`${game.name} ${q.padEnd(7)} ${turn}  ${more ? more + '  ' : ''}drawn ${(pictures.drawn / pictures.seconds).toFixed(1)} of ${(pictures.offered / pictures.seconds).toFixed(1)} a second  reported after ${ms(run.fence)} ms  ${(1000 / frame.p50).toFixed(0).padStart(3)} fps  slow frames (p99) ${frame.p99.toFixed(1)} ms  card ${ms(run.graphics)}  script ${ms(cpu)}  drawn at ${Math.round(share * 100)}%  ${peak.main.triangles} triangles${problems.length ? `  PROBLEMS: ${problems[0]}` : ''}`);
  } catch (e) { problems.push(String(e)); console.log(game.name, q, turn, 'FAILED', String(e).slice(0, 300)); } finally { await browser.close(); server.stop(); }
}
await mkdir(dirname(out), { recursive: true }); await writeFile(out, JSON.stringify(result, null, 1) + '\n');
console.log(`${result.kind}: ${out}`); process.exitCode = result.runs.some((r) => r.problems.length) ? 1 : 0;
