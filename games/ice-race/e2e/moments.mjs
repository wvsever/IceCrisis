/**
 * Pictures of a real race, with the camera behind the boat and the race display: node e2e/moments.mjs [folder] [--course=pack-ice|harbour|...] [--backend=webgpu|webgl2] [--gpu] [--only=start,pack,jump,land,boost,wave,turn] [--root=<games/ice-race of a worktree>]
 * The game runs as it is, with key presses. Only its surroundings are ours: this page plays the server, with the same rules and always the same race, and one step of
 * the clock is one frame. So two builds are at the same place at the same moment, however fast they draw. The frames between the moments are played but not drawn.
 * Needs a build in dist/ of the root. compare.py puts two folders side by side. It says nothing about speed or about playing over a network.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { demand, launch, listen, options, seen, serve, witness } from './browser.mjs';
import { examine } from '../../../arctic-engine/e2e/pictures.ts';
import { takeFrames } from '../../../arctic-engine/e2e/frames.mjs';
import { sim } from './driver.mjs';
import { courseOf } from '../src/sim/courses.ts';
import { courses, height, width } from './views.mjs';

const MOMENTS = ['start', 'pack', 'boost', 'jump', 'land', 'wave', 'turn'];
const { words, course = 'pack-ice', backend = 'webgpu', gpu = false, only, root = '.' } = options({ course: courses, backend: ['webgpu', 'webgl2'], gpu: true, only: 'text', root: 'text' });
const folder = resolve(words[0] ?? `test-results/moments-${course}-${backend}`), home = resolve(root), wanted = typeof only === 'string' ? only.split(',') : MOMENTS.filter((m) => !['wave', 'land'].includes(m) || !courseOf(course).snow);
if (wanted.some((w) => !MOMENTS.includes(w))) { console.error('The moments are ' + MOMENTS.join(', ')); process.exit(2); }

/** Runs in the page before the game: a server for one player and seven computer bears that answers at once. */
function host({ course, place }) {
  const { __sim: sim } = window, LINES = [[2, true, 3], [-4, true, 11], [5, false, 0], [-1, true, 18], [-6, false, 5], [3.5, true, 24], [0, false, 14]], NAMES = ['Siku', 'Aput', 'Miki', 'Ulva', 'Kallik', 'Tulok', 'Pim'];
  const track = sim.courseOf(course), post = [], me = { id: 1, name: 'Nanuq', color: 0, ready: false, online: true }, crew = NAMES.map((name, n) => ({ id: -1 - n, name, color: 7 - n, ready: true, online: true, computer: true })), grid = crew.map((c) => c.id); grid.splice(place, 0, 1);
  // Other colours before the race, so that the game makes every boat again when it begins, with the same chance.
  for (const p of [me, ...crew]) p.color = (p.color + 1) % 8;
  const say = (m) => post.push(JSON.stringify(m)); let phase = 'lobby', race = null, keys = [], line = null;
  const room = () => say({ t: 'room', phase, host: 1, computers: 7, course, players: [me, ...crew], results: [], grid }), state = (ack) => say({ t: 'state', tick: race.tick, ack, boats: race.boats.map(sim.pack), fish: race.fish, seed: race.seed, great: race.great, keys });
  const steer = (n, id) => { const [side, drift, rest] = LINES[-1 - id], now = race.tick + id * 23; if (now % 5 && keys[n] !== undefined) return keys[n]; const c = sim.decode(sim.autopilot(track, race.boats[n], side, drift, race.tick)); return sim.encode(((now % 60) + 60) % 60 < rest ? Math.min(0, c.gas) : c.gas, c.wheel, c.space, c.boost); };
  window.__host = {
    get race() { return race; }, get ready() { return me.ready; }, place,
    /** Hands over what was said since the last frame, as a network would: between two frames. */
    deliver() { for (const data of post.splice(0)) line.onmessage({ data }); },
    start() { for (const p of [me, ...crew]) p.color = (p.color + 7) % 8; phase = 'race'; race = sim.newRace(track, 8, 1); keys = grid.map(() => sim.encode(0, 0)); room(); state(0); },
  };
  window.WebSocket = class {
    static OPEN = 1; readyState = 0;
    constructor() { line = this; setTimeout(() => { this.readyState = 1; this.onopen(); }, 0); }
    close() {}
    send(text) {
      const m = JSON.parse(text);
      if (m.t === 'join') { say({ t: 'you', id: 1, token: 'x', race: 'MOMENT', addresses: [] }); room(); setTimeout(() => this.onmessage && window.__host.deliver(), 0); }
      else if (m.t === 'ready' && m.course === course && !me.ready) { me.ready = true; room(); }
      else if (m.t === 'keys' && race) { m.keys.forEach((key) => { keys = grid.map((id, n) => (id === 1 ? key : steer(n, id))); sim.step(race, keys); }); state(m.seq); }
    }
  };
}

const git = (...a) => execFileSync('git', ['-C', home, ...a], { encoding: 'utf8' }).trim(), captures = [], issues = [];
const manifest = { schema: 1, kind: 'moments', ...(wanted.length < MOMENTS.length ? { partial: true } : {}), backend: { requested: backend, actual: null }, course, graphics: gpu ? 'graphics card' : 'software', commit: git('rev-parse', 'HEAD'), changed: !!git('status', '--porcelain', '--', 'src', 'index.html'), width, height, expectedCases: MOMENTS.filter((m) => wanted.includes(m)), captures, issues };
let browser, server;
await mkdir(folder, { recursive: true });
try {
  const rules = await sim(); server = await serve(home);
  browser = await launch({ gpu, backend });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  listen(page, (p) => issues.push(p)); await witness(page); await takeFrames(page, { still: true });
  await page.addInitScript({ content: `${rules};window.__sim = __sim;(${host})(${JSON.stringify({ course, place: course === 'harbour' ? 7 : 5 })});` });
  await page.goto(`${server.url}/?debug&backend=${backend}`, { timeout: 120_000 });
  await page.fill('#name', 'Nanuq'); await page.click('#join');
  await page.waitForFunction(() => window.__host.ready, null, { timeout: 600_000 });
  manifest.browser = browser.version();
  const real = await seen(page); manifest.backend.actual = real.backend; manifest.card = real.card;
  demand(real, { backend, gpu });
  await page.evaluate(() => {
    const { __frames: f, __host: h, __sim: sim, iceRace } = window, { renderer } = iceRace, held = new Set(), seen = new Set(), key = (code, on) => { if (on === held.has(code)) return; if (on) held.add(code); else held.delete(code); dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, cancelable: true })); };
    f.held = true; document.activeElement?.blur();
    // Spray and the like then fly the same way each time. Every frame begins its own row, as drawing uses some as well, and not the same number in each build.
    let s = 1, frame = 0; Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
    const next = () => {
      s = Math.imul(++frame, 0x9e3779b1);
      const p = iceRace.pilot, b = p?.race?.boats[p.mine];
      // Until it has been among the others it takes it a little easier, or it would be alone in front.
      if (b) { const easy = !seen.has('pack') && ((p.race.tick % 60) + 60) % 60 < 10, { gas, wheel, space, boost } = sim.decode(sim.autopilot(iceRace.course, b, 0, true, p.race.tick)); key('KeyW', gas > 0 && !easy); key('KeyA', wheel < 0); key('KeyD', wheel > 0); key('Space', space); key('KeyE', boost); }
      f.step(f.stamp + 1000 / 60, false); h.deliver();
    };
    let flew = false, down = 0;
    const what = () => {
      const { race, place } = h, b = race.boats[place], s = Math.sin(b.yaw), c = Math.cos(b.yaw), high = b.y - (race.course.snow?.height(b.x, b.z) ?? 0);
      if (race.tick >= 50 && !seen.has('start')) return 'start';
      if (race.tick < 330) return null;
      const snow = !!race.course.snow, low = high < (snow ? 0.05 : 0.3);
      if (high > 1.6 && (snow || b.leap !== 0) && !seen.has('jump')) return 'jump';
      // The splash of that jump, a moment after the boat came down.
      if (high > 1.2 && b.leap !== 0) flew = true; if (flew && !down && high < 0.05) down = race.tick;
      if (!snow && down && race.tick >= down + 8 && !seen.has('land')) return 'land';
      // Off a wave, and with the wheel hard over.
      if (!snow && high > 0.55 && b.vy < 0.5 && b.leap === 0 && !seen.has('wave')) return 'wave';
      if (Math.abs(b.helm) > 0.95 && low && !seen.has('turn')) return 'turn';
      if (low && sim.boostPower(b) > 0.85 && !seen.has('boost')) return 'boost';
      const ahead = race.boats.filter((o) => { const x = o.x - b.x, z = o.z - b.z, far = x * s + z * c; return far > 5 && far < 38 && Math.abs(z * s - x * c) < far * 0.55; }).length;
      return race.tick > 420 && low && ahead > 2 && !seen.has('pack') ? 'pack' : null;
    };
    h.start(); h.deliver();
    /** Plays on to the next moment and draws that. */
    window.__moment = async (wanted) => {
      renderer.render = () => {}; let name = null;
      while (h.race.tick < 5400) {
        next();
        if (h.race.tick % 60 === 0) await new Promise((r) => setTimeout(r, 0));
        const now = what(); if (!now) continue;
        seen.add(now); if (wanted.includes(now)) { name = now; break; }
        // As many as are drawn below, so leaving one out does not change the others.
        for (let n = 0; n < 3; n++) next();
      }
      delete renderer.render;
      if (!name) throw new Error('This race has no such moment');
      // A few in a row, for shadows and whatever else needs more than one frame.
      for (let n = 0; n < 2; n++) { next(); await f.finished(); }
      const { draws, triangles } = f.counted(renderer, next); await f.finished();
      const { camera, graphics } = iceRace, p = camera.position, d = camera.getWorldDirection(p.clone()), round = (v) => Math.round(v * 1e4) / 1e4, view = document.querySelector('#view'), b = h.race.boats[h.place];
      if (graphics.failure || graphics.fault) throw new Error(graphics.failure || graphics.fault);
      return { id: name, tick: h.race.tick, speed: round(Math.hypot(b.vx, b.vz)), high: round(b.y), position: [p.x, p.y, p.z].map(round), target: [p.x + d.x, p.y + d.y, p.z + d.z].map(round), fov: round(camera.fov), width: view.width, height: view.height, backend: graphics.backend, requested: graphics.requested, gpu: graphics.gpu, draws, triangles };
    };
  });
  for (let n = 0; n < manifest.expectedCases.length; n++) {
    const render = await page.evaluate((w) => window.__moment(w), wanted), file = `${render.id}.png`;
    if (render.width !== width || render.height !== height || render.draws < 1) throw new Error('Invalid render: ' + JSON.stringify(render));
    const bytes = await page.screenshot({ path: join(folder, file), animations: 'disabled', timeout: 120_000 });
    issues.push(...(await examine(page, bytes, real.backend, { width, height, backend })).map((f) => `${render.id} ${f}`));
    captures.push({ file, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length, ...render });
    console.log(render.id, 'tick', render.tick, render.backend, render.gpu, render.draws, render.triangles);
  }
  captures.sort((a, b) => MOMENTS.indexOf(a.id) - MOMENTS.indexOf(b.id));
  issues.push(...(await seen(page)).errors.map((e) => 'WebGPU: ' + e));
} catch (e) { issues.push(String(e)); }
finally {
  try { await browser?.close(); } finally { server?.stop(); }
  await writeFile(join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
}
if (captures.length !== manifest.expectedCases.length || issues.length) { console.error(issues); process.exitCode = 1; }
