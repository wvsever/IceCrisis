/**
 * Drives whole stages of the built game with real key presses, at real speed, as a person with a keyboard does (tests/person.ts), and notes what goes wrong. Usage:
 *   node e2e/person.mjs [folder] [--gpu] [--size=1920x1080] [--stages=mjosa,hamnoy] [--who=slow,usual] [--help=on,off] [--seconds=420] [--seed=1]
 * Each drive takes as long as the stage. Needs a real graphics card: with software drawing the game runs too slowly to be driven.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { files, launch, listen, options } from '../../../arctic-engine/e2e/browser.ts';
import { courseId } from '../src/sim/courses.ts';
import { stage as stageOf } from '../src/sim/stage.ts';
import { keyWheel } from '../src/keys.ts';
import { Hands } from '../tests/person.ts';

const PEOPLE = { slow: { late: 0.3, brave: 0.55, wrong: 0.3, hand: 0.2 }, usual: { late: 0.24, brave: 0.65, wrong: 0.25, hand: 0.15 }, daring: { late: 0.22, brave: 0.8, wrong: 0.25, hand: 0.13 } };
const o = options({ gpu: true, size: 'text', stages: 'text', who: 'text', help: 'text', seconds: 'number', seed: 'number', build: 'text' }), out = o.words[0] ?? 'test-results/person', [width, height] = (o.size ?? '1920x1080').split('x').map(Number), all = [];
mkdirSync(out, { recursive: true }); const site = await files(o.build ?? 'dist'), browser = await launch(chromium, { gpu: o.gpu, backend: 'webgpu' });
try {
  for (const id of (o.stages ?? 'frozen-fjord').split(',')) {
    const stage = stageOf(courseId(id)), page = await browser.newPage({ viewport: { width, height } }), errors = []; listen(page, (p) => errors.push(p));
    await page.goto(`${site.url}/?debug&backend=webgpu&stage=${id}`); await page.waitForFunction(() => window.rally?.graphics.ready || window.rally?.graphics.failure, null, { timeout: 300_000 });
    for (const who of (o.who ?? 'usual').split(',')) for (const help of (o.help ?? 'on').split(',')) {
      const hands = new Hands(stage, { ...PEOPLE[who], seed: 7919 * (o.seed ?? 1) }), wheel = keyWheel(), down = new Set(), events = [], path = []; let was = null, frames = 0, noted = -1;
      const hold = async (code, on) => { if (on === down.has(code)) return; if (on) { down.add(code); await page.keyboard.down(code); } else { down.delete(code); await page.keyboard.up(code); } };
      await page.evaluate((on) => { if (rally.phase !== 'menu') rally.begin(); const box = document.getElementById('helps'); if (box.checked !== on) { box.checked = on; box.dispatchEvent(new Event('change')); } if (rally.phase !== 'run') rally.begin(); document.activeElement?.blur(); }, help === 'on');
      const started = Date.now(); let end = null;
      while (Date.now() - started < (o.seconds ?? 420) * 1000) {
        const now = await page.evaluate(() => { const { run, phase, graphics } = rally, { car } = run; return { phase, frames: graphics.frames, tick: run.tick, s: run.s, side: run.side, resets: run.resets, finish: run.finish, added: run.added, blow: run.blow && { hard: run.blow.hard, kind: run.blow.body.kind }, car: { x: car.x, y: car.y, z: car.z, vx: car.vx, vz: car.vz, vy: car.vy, yaw: car.yaw, wy: car.wy, steer: car.steer, gear: car.gear, rpm: car.rpm, harm: { ...car.harm }, air: car.air } }; });
        if (now.finish !== null || now.phase !== 'run') { end = now; break; }
        if (was && now.resets > was.resets) { events.push({ what: 'put back', s: Math.round(was.s), side: +was.side.toFixed(1) }); hands.lets(); await page.screenshot({ path: join(out, `${id}-${who}-${help}-back-${now.resets}.jpg`), type: 'jpeg', quality: 70 }).catch(() => {}); }
        if (was && now.car.harm.body > was.car.harm.body + 0.02) events.push({ what: 'hit', s: Math.round(now.s), side: +now.side.toFixed(1), kmh: Math.round(Math.hypot(was.car.vx, was.car.vz) * 3.6), by: +(now.car.harm.body - was.car.harm.body).toFixed(2) });
        if (was && now.car.harm.body > was.car.harm.body + 0.1) await page.screenshot({ path: join(out, `${id}-${who}-${help}-hit-${Math.round(now.s)}.jpg`), type: 'jpeg', quality: 70 }).catch(() => {});
        if (was && Math.abs(now.side) > 5 && Math.abs(was.side) <= 5) events.push({ what: 'off', s: Math.round(now.s), kmh: Math.round(Math.hypot(now.car.vx, now.car.vz) * 3.6) });
        if (now.tick > 0) {
          // The wheel in the game moves in this way while a key is down.
          const turned = wheel.step(down.has('KeyA') ? -1 : down.has('KeyD') ? 1 : 0, Math.min(0.2, (now.tick - (was?.tick ?? now.tick)) / 60)), k = hands.look(now.tick / 60, now.car, now.s, turned), n = Math.floor(now.tick / 30);
          await hold('KeyA', k.steer < 0); await hold('KeyD', k.steer > 0); await hold('KeyW', !!k.gas); await hold('KeyS', !!k.brake);
          if (n > noted) { noted = n; path.push([now.tick, Math.round(now.s), +now.side.toFixed(1), Math.round(Math.hypot(now.car.vx, now.car.vz) * 3.6), now.car.gear, Math.round(now.car.rpm), [...down].map((c) => c[3]).join('')]); }
        }
        frames = now.frames - (was?.first ?? now.frames); was = { ...now, first: was?.first ?? now.frames };
        await new Promise((go) => setTimeout(go, 12));
      }
      for (const c of [...down]) await hold(c, false);
      const last = end ?? was, seconds = (Date.now() - started) / 1000, made = { stage: id, who, help, finished: last.finish !== null, time: +((last.finish ?? last.tick + last.added) / 60).toFixed(1), medals: stage.medals.map((m) => Math.round(m / 60)), resets: last.resets, hits: events.filter((e) => e.what === 'hit').length, off: events.filter((e) => e.what === 'off').length, engine: +last.car.harm.engine.toFixed(2), taps: +(hands.taps / Math.max(1, last.tick / 60)).toFixed(1), fps: +(frames / seconds).toFixed(1), events, errors: errors.splice(0) };
      console.log(JSON.stringify({ ...made, events: made.events.map((e) => `${e.what} ${e.s}`).join(', ') })); all.push({ ...made, path }); writeFileSync(join(out, 'person.json'), JSON.stringify(all));
      await page.screenshot({ path: join(out, `${id}-${who}-${help}-end.jpg`), type: 'jpeg', quality: 70 }).catch(() => {});
    }
    await page.close();
  }
} finally { await browser.close(); site.stop(); }
