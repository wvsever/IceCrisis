/**
 * One moment of a real match, drawn from a fixed place at a fixed time, so pictures from two versions can be laid beside each other.
 * For checks only: `still.mjs` opens it. ?case=NAME&backend=webgpu&lens=58&light=night&gone=0.5 (half way there)
 */
/// <reference path="../../../tools/assets/development-content-module.d.ts" />
import { turn } from '../../../arctic-engine/core/angles.ts';
import { openLand } from 'virtual:development-content';
import { PLACE } from '../src/view/place.ts';
import { FACTORY_LAMP_EXPOSURE } from '../../../arctic-engine/land/landscape.ts';
import { openPicture, partsWithout } from '../../../arctic-engine/picture/picture.ts';
import { Mesh, PerspectiveCamera, Vector3, type DirectionalLight, type Object3D } from 'three';
import { floeOf, RATE } from '../../../arctic-engine/sim/floes.ts';
import { ADULT } from '../../../arctic-engine/sim/walker.ts';
import { FILES } from '../src/view/models.ts';
import { loadModels } from '../../../arctic-engine/client/assets.ts';
import { BearView } from '../../../arctic-engine/creatures/bear.ts';
import { weather } from '../../../arctic-engine/creatures/coat.ts';
import { reflections } from '../../../arctic-engine/client/reflection.ts';
import { Stage } from '../../../arctic-engine/client/stage.ts';
import { swellAt } from '../../../arctic-engine/client/swell.ts';
import { openGraphics, type Requested } from '../../../arctic-engine/gpu/renderer.ts';
import { DUSK, GOLDEN, NIGHT } from '../../../arctic-engine/sky/states.ts';
import { newBot, think } from '../src/sim/bots.ts';
import { newSurvival, step, type Survival } from '../src/sim/survival.ts';

const query = new URLSearchParams(location.search), SEED = 7, SIZE = 1.6, sun = new Vector3(-0.62, 0.3, 0.6);
let random = 12345; Math.random = () => (random = (random * 16807) % 2147483647) / 2147483647;
/** What arctic-engine/e2e/frames.mjs puts into the page. */
interface Timer { begin(): object | null; end(t: object | null): Promise<{ work: number; parts: Record<string, number> } | null> }
/** `when` finds the moment and the bear; `turn` is where the camera looks, seen from the way the bear faces, in radians. */
interface Case { from: number; when(s: Survival): number; far: number; pitch: number; turn: number; wait?: number }
const alive = (s: Survival) => s.out.findIndex((o) => !o), mode = (m: string) => (s: Survival) => s.bears.findIndex((b, n) => !s.out[n] && b.mode === m);
const falls = (s: Survival) => s.bears.findIndex((b, n) => !s.out[n] && b.mode === 'swim' && b.since < 2), splash = { from: 40, when: falls, far: 5, pitch: 0.2, turn: 1.5 };
const turns = (s: Survival) => s.bears.findIndex((b, n) => !s.out[n] && b.mode === 'ground' && Math.hypot(b.vx, b.vz) > 3.5 && Math.abs(turn(Math.atan2(b.vx, b.vz) - b.yaw)) > 0.5);
const CASES: Record<string, Case> = {
  // A bear falls into the water: the crown, how it tears, the drops that fall back, and what is left on the water.
  splash: { ...splash, wait: 7 }, torn: { ...splash, wait: 17 }, drops: { ...splash, wait: 34 }, foam: { ...splash, wait: 90 },
  start: { from: 1, when: alive, far: 7.4, pitch: 0.32, turn: 0 },
  sunward: { from: 9, when: alive, far: 7.4, pitch: 0.16, turn: -99 },
  close: { from: 9, when: alive, far: 3.4, pitch: 0.12, turn: 2.2 },
  // In full run, and its body already faces another way than it goes: from above and from the side.
  turning: { from: 12, when: turns, far: 4.6, pitch: 0.75, turn: 0, wait: 4 }, 'turning-side': { from: 12, when: turns, far: 4.4, pitch: 0.14, turn: 1.3, wait: 4 },
  jump: { from: 20, when: mode('air'), far: 7.4, pitch: 0.25, turn: 0.5, wait: 16 },
  swim: { from: 40, when: mode('swim'), far: 7.4, pitch: 0.32, turn: 0.4, wait: 40 },
  crack: { from: 60, when: (s) => s.bears.findIndex((b, n) => { const f = s.out[n] ? null : floeOf(s.field, b.on); return !!f?.crack && f.due - s.tick < 90; }), far: 7.4, pitch: 0.45, turn: 0 },
  storm: { from: 200, when: alive, far: 7.4, pitch: 0.28, turn: 0 },
  above: { from: 30, when: alive, far: 46, pitch: 0.75, turn: 0 },
  // A swimmer from the side and from behind, well on its way to other ice.
  afloat: { from: 40, when: (s) => s.bears.findIndex((b, n) => !s.out[n] && b.mode === 'swim' && b.since > 70 && Math.hypot(b.vx, b.vz) > 0.8), far: 5, pitch: 0.2, turn: 1.5, wait: 1 }, swimmer: { from: 40, when: (s) => s.bears.findIndex((b, n) => !s.out[n] && b.mode === 'swim' && b.since > 70 && Math.hypot(b.vx, b.vz) > 0.8), far: 7.4, pitch: 0.32, turn: 0, wait: 1 },
  wet: { from: 40, when: mode('climb'), far: 4.6, pitch: 0.2, turn: 2.3, wait: 90 },
  // The paws of a bear in its stride, and what they leave behind.
  paws: { from: 30, when: (s) => s.bears.findIndex((b, n) => !s.out[n] && b.mode === 'ground' && Math.hypot(b.vx, b.vz) > 4 && floeOf(s.field, b.on)?.r! > 7), far: 3, pitch: 0.3, turn: 2.5, wait: 30 },
  tracks: { from: 30, when: (s) => s.bears.findIndex((b, n) => !s.out[n] && Math.hypot(b.vx, b.vz) > 4 && floeOf(s.field, b.on)?.r! > 7), far: 7.4, pitch: 0.5, turn: 2.8, wait: 30 },
  low: { from: 9, when: alive, far: 11, pitch: 0.02, turn: 1.2 },
  // Once around, for what lies outside the arena: `turn` counts on from the way the bear of `low` faces.
  round1: { from: 9, when: alive, far: 11, pitch: 0.06, turn: 2.2 }, round2: { from: 9, when: alive, far: 11, pitch: 0.06, turn: 3.4 }, round3: { from: 9, when: alive, far: 11, pitch: 0.06, turn: 4.6 }, round4: { from: 9, when: alive, far: 11, pitch: 0.06, turn: 5.8 },
};
const chosen = CASES[query.get('case') ?? 'start']!;

async function show() {
  const startedAt = performance.now(), phases = { graphicsMs: 0, modelsMs: 0, sceneryMs: 0, simulationSubmitMs: 0, precompileMs: 0, framesMs: 0, totalMs: 0, compilation: 'eager' as 'eager' | 'on-demand' };
  let phaseAt = startedAt;
  const smokeOnDemand = query.get('smokeOnDemand') === '1';
  if (smokeOnDemand && (query.get('case') !== 'start' || query.get('backend') !== 'webgpu' || query.get('frames') !== '2' || query.has('without'))) throw new Error('Invalid on-demand smoke inputs');
  // The last pass, as the game has it; a part of it is left out before the graphics start.
  const left = query.get('without') ?? '', passParts = partsWithout((p) => p === left);
  const graphics = await openGraphics(document.getElementById('view') as HTMLCanvasElement, (query.get('backend') ?? 'webgpu') as Requested, '', left === 'picture' ? {} : { smooth: false, opened: (r) => { openPicture(r, { over: left !== 'over', parts: passParts }); } });
  phases.graphicsMs = performance.now() - phaseAt; phaseAt = performance.now();
  const models = await loadModels(FILES); phases.modelsMs = performance.now() - phaseAt; phaseAt = performance.now();
  const hours = { golden: GOLDEN, dusk: DUSK, night: NIGHT } as const, hour = hours[query.get('light') as keyof typeof hours], stage = new Stage(graphics.renderer, sun, { night: !!hour });
  if (hour) { stage.become(hour, 1); const s = stage as unknown as { gone: number; takes: number }; s.gone = Number(query.get('gone') ?? 1); s.takes = Infinity; }
  const { furnish } = await import('../src/view/scenery.ts'); const started = performance.now(); await furnish(stage, models); const furnished = performance.now() - started;
  phases.sceneryMs = performance.now() - phaseAt; phaseAt = performance.now();
  const s = newSurvival(SEED, 8), bots = s.bears.map((_, n) => newBot(SEED, n)), run = () => step(s, bots.map((b, n) => think(b, s, n)));
  // The bears are seen from some time before, as water, snow and footprints stay with them.
  const wet = s.bears.map(() => true), views = s.bears.map(() => new BearView(models.bear, SIZE, true)); views.forEach((v) => stage.scene.add(v.root));
  const storm = () => Math.min(0.72, Math.max(0.08, s.tick / RATE / 280)), eye = new Vector3(), live = () => {
    now = 100 + s.tick / RATE; weather.storm = storm(); stage.ice.update(s.field, s.tick, now, 1 / RATE, false); stage.ice.root.updateMatrixWorld();
    s.bears.forEach((w, n) => { const v = views[n]!, f = w.on ? floeOf(s.field, w.on) : null; if ((w.mode === 'swim' || w.mode === 'out') !== wet[n]) { wet[n] = !wet[n]; if (wet[n]) stage.splash(w.x, 0, w.z, 0.95 * SIZE); } v.root.visible = !(s.out[n] && s.tick - s.out[n]! > 90); v.update(w, w, f ? stage.ice.bob(s.field, f, s.tick, now) : w.mode === 'air' ? 0 : swellAt(w.x, w.z, now), ADULT.climb, 1 / RATE); if (v.root.visible) stage.tracks.follow(v, w, SIZE, stage.ice, s.field, s.tick, 1 / RATE); });
    stage.tracks.update(s.field, stage.ice, s.tick, now, eye);
  }; let now = 0;
  // Splashes grow older here too; otherwise all of them still stand in the water, just begun, when the picture is taken.
  const past = () => { run(); if (s.tick > (chosen.from - 30) * RATE) { live(); stage.bursts.update(1 / RATE); } };
  while (s.tick < chosen.from * RATE) past(); let who = chosen.when(s); while (who < 0 && !s.over) { past(); who = chosen.when(s); } if (who < 0) throw new Error('No such moment');
  views.forEach((v, n) => { v.coat.closely = n === who; });
  // The last two seconds are lived through, so the bears are in their stride and the ice shows what happened to it.
  const camera = new PerspectiveCamera(Number(query.get('lens') ?? 58), innerWidth / innerHeight, 0.1, 2200), focus = new Vector3(), end = s.tick + (chosen.wait ?? 90);
  const look = () => {
    const b = s.bears[who]!, yaw = chosen.turn === -99 ? Math.atan2(sun.x, sun.z) + 0.25 : b.yaw + chosen.turn; focus.set(b.x, Math.max(0.2, b.y * 0.45 + 0.3) + (chosen.far < 5 ? 0.55 : 1.05), b.z);
    camera.position.set(focus.x - Math.sin(yaw) * Math.cos(chosen.pitch) * chosen.far, Math.max(0.75, focus.y + Math.sin(chosen.pitch) * chosen.far), focus.z - Math.cos(yaw) * Math.cos(chosen.pitch) * chosen.far);
    camera.lookAt(focus.x + Math.sin(yaw) * 1.5, focus.y, focus.z + Math.cos(yaw) * 1.5); camera.updateMatrixWorld(); stage.update(now, 1 / RATE, camera, focus, storm(), 1); stage.water.shore.update(s.field, s.tick, camera.position); eye.copy(camera.position);
  };
  if (openLand) stage.wide(await openLand(new URL('/content/package/', location.href).href, { ...PLACE, scale: 1, structures: { lampExposure: FACTORY_LAMP_EXPOSURE, castShadows: true } }), camera, undefined, Number(query.get('far')) || undefined);
  live(); look(); while (s.tick < end) { run(); live(); look(); stage.flow(); }
  graphics.renderer.setPixelRatio(1); graphics.renderer.setSize(innerWidth, innerHeight, false);
  const draw = () => stage.render(camera);
  // To measure what a part costs: the same picture without it.
  const inner = stage as unknown as { sun: DirectionalLight; sea: Mesh; dome: Mesh; water: { shore: { draw(): void } } }, [land, bergs, drift] = stage.scenery.children, without = left === 'picture' || left === 'over' || left in passParts ? '' : left;
  const hide = (o: Object3D | undefined) => { if (o) o.visible = false; }, fur = (each: (o: Object3D) => void) => views.forEach((v) => v.root.traverse((o) => { if (o.layers.isEnabled(1) && o !== v.root) each(o); }));
  const parts: Record<string, () => void> = {
    mirror: () => { reflections.render = () => {}; }, shore: () => { inner.water.shore.draw = () => {}; }, sea: () => hide(inner.sea), sky: () => hide(inner.dome), shadows: () => { inner.sun.shadow.autoUpdate = false; }, land: () => hide(land), bergs: () => hide(bergs), drift: () => hide(drift),
    fur: () => fur(hide), bears: () => views.forEach((v) => hide(v.root)), ice: () => hide(stage.ice.root), snow: () => hide(stage.snow.root), tracks: () => hide(stage.tracks.root),
    // A quarter of the points of the screen: what stays does not depend on them.
    pixels: () => graphics.renderer.setSize(innerWidth / 2, innerHeight / 2, false), nothing: () => { for (const o of stage.scene.children) if (o instanceof Mesh || o === stage.scenery || o === stage.ice.root || o === stage.tracks.root) hide(o); views.forEach((v) => hide(v.root)); hide(stage.snow.root); reflections.render = inner.water.shore.draw = () => {}; },
  };
  if (without) { if (!parts[without]) throw new Error(`No part ${without}`); stage.render(camera); parts[without](); }
  phases.simulationSubmitMs = performance.now() - phaseAt; phaseAt = performance.now();
  // Smoke uses the normal render path's on-demand compilation. Full captures
  // and independent performance measurements retain eager compilation.
  if (smokeOnDemand) phases.compilation = 'on-demand';
  else await graphics.renderer.compileAsync(stage.scene, camera);
  phases.precompileMs = performance.now() - phaseAt; phaseAt = performance.now();
  const own: number[] = [], times: number[] = [];
  // Each picture is waited for, so the time is what the processor and the graphics card need together. The first ones make programs ready and do not count.
  // With `still.mjs --passes` the graphics card tells by itself how long it worked on each pass.
  const card = (window as unknown as { __frames?: Timer }).__frames, whole: number[] = [], passes: Record<string, number> = {};
  let cost = { calls: 0, triangles: 0 }; const count = Number(query.get('frames') ?? 3), device = (graphics.renderer.backend as { device?: GPUDevice }).device;
  for (let n = 0; n < count; n++) { await new Promise(requestAnimationFrame); const timer = card?.begin() ?? null; if (count > 20) stage.update(now + n / RATE, 1 / RATE, camera, focus, storm(), 1); const t = performance.now(); draw(); if (count <= 20 || n >= 20) own.push(performance.now() - t); const { drawCalls, triangles } = graphics.renderer.info.render; cost = { calls: drawCalls, triangles }; const timed = await card?.end(timer); if (timed && (count <= 20 || n >= 20)) { whole.push(timed.work); for (const [name, ms] of Object.entries(timed.parts)) passes[name] = (passes[name] ?? 0) + ms; } await device?.queue.onSubmittedWorkDone(); if (count <= 20 || n >= 20) times.push(performance.now() - t); }
  phases.framesMs = performance.now() - phaseAt; phases.totalMs = performance.now() - startedAt;
  whole.sort((x, y) => x - y); own.sort((x, y) => x - y); times.sort((x, y) => x - y); const part = (p: number) => Math.round(times[Math.floor((times.length - 1) * p)]! * 100) / 100;
  Object.assign(window, { still: { done: true, backend: graphics.backend, gpu: graphics.gpu, tick: s.tick, bear: who, furnished, phases, ...cost, ms: { median: part(0.5), p95: part(0.95), /** Of that, the time the program itself needs before the graphics card has it all. */ own: Math.round(own[Math.floor(own.length / 2)]! * 100) / 100, pictures: times.length },
    /** Milliseconds of the graphics card alone: the middle one of all pictures, and the mean of each pass. */ card: whole.length ? { median: Math.round(whole[whole.length >> 1]! * 100) / 100, passes: Object.entries(passes).map(([name, ms]) => ({ name, ms: Math.round((ms / whole.length) * 1000) / 1000 })).sort((a, b) => b.ms - a.ms) } : null } });
}
show().catch((e: unknown) => { console.error(e); Object.assign(window, { still: { failure: String(e) } }); });
