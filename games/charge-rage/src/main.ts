/// <reference path="../../../tools/assets/development-content-module.d.ts" />
import './style.css';
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { openLand } from 'virtual:development-content';
import { modelReader } from '../../../arctic-engine/assets/models.ts';
import { turn } from '../../../arctic-engine/core/angles.ts';
import { Steps } from '../../../arctic-engine/core/steps.ts';
import { coatReady } from '../../../arctic-engine/creatures/coat.ts';
import { Flags, panel } from '../../../arctic-engine/debug/flags.ts';
import { LEVELS, Pace } from '../../../arctic-engine/debug/pace.ts';
import { recovery } from '../../../arctic-engine/gpu/recovery.ts';
import { describe, openGraphics, type Graphics, type Requested } from '../../../arctic-engine/gpu/renderer.ts';
import { Held } from '../../../arctic-engine/input/held.ts';
import { openPicture, partsWithout } from '../../../arctic-engine/picture/picture.ts';
import { PICKUP, speedOf, type Car } from '../../../arctic-engine/sim/car.ts';
import { VIEWS, YardCamera } from './camera.ts';
import { FLIGHT } from './flight.ts';
import { keyWheel } from './keys.ts';
import { autopilot } from './sim/driver.ts';
import { check, course, pack, Recorder, today, unpack, type Replay } from './sim/replay.ts';
import { CHAIN, DT, left, newRun, over, RATE, step, type Keys, type Run } from './sim/run.ts';
import { yard as yardOf } from './sim/yard.ts';
import { YardSound } from './sound.ts';
import { LIVERIES, type LiveryName, type Shown } from './view/truck.ts';
import { LIGHTS, World, type LightName } from './view/world.ts';

const get = <E extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as E, query = new URLSearchParams(location.search), debug = query.has('debug');
const store = { read(k: string) { try { return localStorage.getItem(`charge-rage:${k}`); } catch { return null; } }, write(k: string, v: string) { try { localStorage.setItem(`charge-rage:${k}`, v); } catch { /* Not kept then. */ } } };
const { clamp, lerp } = MathUtils, note = (text: string) => { get('note').textContent = text; }, points = (n: number) => n.toLocaleString('en');
get('development').hidden = !openLand;

// ---- What is being tried out ----
const flags = new Flags({
  steady: { name: 'Upscaling', start: true, says: 'Runs more smoothly: draws fewer points and builds a sharp picture from several frames. Look for smears behind the truck, the snow and the bears. WebGPU only.' },
}, { read: () => store.read('flags'), write: (v) => store.write('flags', v) }, query.get('flags'));
panel(flags, get('flags'), () => { const url = new URL(location.href); url.searchParams.delete('flags'); location.replace(url); });
/** With upscaling: which part of the width and height is drawn, at the best sharpness and at the least. */ const STEADY = [Math.min(1, Math.max(0.5, Number(query.get('share')) || 0.77)), 0.5] as const;

// ---- The run ----
const yard = yardOf(), camera = new PerspectiveCamera(56, 1, 0.2, 16_000), chase = new YardCamera(camera, yard.floor.height), sound = new YardSound(), held = new Held(), steps = new Steps(DT, 0.25), wheel = keyWheel();
/** Nothing is pressed. */ const NONE: Keys = { gas: 0, brake: 0, wheel: 0, hand: false, back: false };
type Phase = 'menu' | 'flight' | 'run' | 'paused' | 'done';
/** The same start for everybody on one day. */
const seed = debug && query.has('seed') ? Number(query.get('seed')) | 0 : today();
/** The points of the best run after each step, to show who is ahead. */
let pacer: readonly number[] = [];
/** A best score is believed when its keys still give it, so what somebody typed into the storage does not count. */
function readBest(): Replay | null { try { const r: unknown = JSON.parse(store.read('best') ?? 'null'), line = course(), c = check(yard, r, undefined, line.watch); if (!('run' in c)) return null; pacer = line.points; return r as Replay; } catch { return null; } }
let phase: Phase = 'menu', run: Run = newRun(yard, seed), keys: Keys = NONE, log = new Recorder(), world: World | null = null, graphics: Graphics | null = null, best = readBest(), failure = '', frames = 0, time = 0, still = debug && query.has('still');
/** The truck as it was a step ago, so that pictures between two steps are smooth. */
const pose = (c: Car): Shown => ({ x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch, roll: c.roll, steer: c.steer, press: c.wheels.map((w) => w.press) }); let before = pose(run.car);
const focus = new Vector3();

/** Seconds since the camera left the roof, or -1 when it is behind the truck. */
let flown = -1;
function fresh() { world?.clear(); run.chargers.forEach((c, n) => world?.chargers.set(n, c.state, 0)); chase.jump(); before = pose(run.car); steps.due = 0; }
function begin() {
  run = newRun(yard, seed); log = new Recorder(); wheel.at = 0; phase = 'run'; keys = NONE; held.clear(); fresh(); told = 4; ends = 0; big(''); get('menu').hidden = get('skip').hidden = true; get('hud').hidden = false; (document.activeElement as HTMLElement | null)?.blur();
}
/** From the menu the camera first flies off the roof, and the countdown begins on the way. The truck already stands where the run starts. */
function takeOff() { if (!chase.leave()) return begin(); phase = 'flight'; flown = 0; for (const m of marks) m.hidden = true; get('menu').hidden = true; get('skip').hidden = false; (document.activeElement as HTMLElement | null)?.blur(); }
/** Straight to the truck, for those who have seen it. */
function skip() { flown = -1; begin(); }
function menu(to: 'menu' | 'paused' | 'done') {
  phase = to; get('menu').hidden = false; get('hud').hidden = true; get('start').textContent = to === 'paused' ? 'Go on' : to === 'done' ? 'Drive again' : 'Start'; again.hidden = to !== 'paused'; get('result').hidden = to !== 'done'; get(to === 'done' ? 'result-title' : 'start').focus(); get('menu').scrollTop = 0;
}
const again = Object.assign(document.createElement('button'), { textContent: 'Start again', type: 'button', hidden: true }); get('start').after(again); again.addEventListener('click', skip);
function resume() { phase = 'run'; get('menu').hidden = true; get('hud').hidden = false; held.clear(); (document.activeElement as HTMLElement | null)?.blur(); }
get('start').addEventListener('click', () => { sound.start(); if (phase === 'paused') resume(); else if (phase === 'menu') takeOff(); else begin(); });
const showBest = () => { get('best').textContent = best ? `Your best score: ${points(best.score)}` : ''; }; showBest();
function finished() {
  const old = best, r = run, record = r.score > (old?.score ?? 0), replay = log.of(r), line = course(), c = check(yard, replay, undefined, line.watch); if ('wrong' in c) console.error(`The replay of this run is wrong: ${c.wrong}`);
  if (record && 'run' in c) { best = replay; pacer = line.points; store.write('best', JSON.stringify(best)); }
  get('result-title').textContent = `${record && old ? 'New best: ' : ''}${points(r.score)} points`;
  const rows: [string, string][] = [['Full turns', String(r.turns)], ['Longest donut', `${r.best} ${r.best === 1 ? 'turn' : 'turns'}`], ['Chargers in a donut', String(r.felled)], ['All six down', r.sets === 1 ? 'once' : `${r.sets} times`], ['Best multiplier', `×${r.bestChain}`]];
  get('table').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join(''); showBest();
}

// ---- Keys and gamepad ----
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (phase === 'flight' && !e.repeat) { skip(); if (e.code === 'Escape' || e.code === 'KeyC') return; }
  if (phase === 'run') { if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); held.press(e.code); if (e.repeat) return; if (e.code === 'KeyC') nextView(); if (e.code === 'Escape') menu('paused'); }
  else if (e.code === 'Escape' && phase === 'paused' && !e.repeat) resume();
});
addEventListener('pointerdown', () => { if (phase === 'flight') skip(); });
addEventListener('blur', () => { if (debug) return; if (phase === 'flight') skip(); if (phase === 'run') menu('paused'); });
function nextView() { chase.view = VIEWS[(VIEWS.indexOf(chase.view) + 1) % VIEWS.length]!; chase.jump(); }
let padView = false;
function readKeys(seconds: number): Keys {
  const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard'), on = (n: number) => pad?.buttons[n]?.value ?? 0, x = pad?.axes[0] ?? 0, stick = Math.abs(x) < 0.08 ? 0 : Math.sign(x) * ((Math.abs(x) - 0.08) / 0.92) ** 1.4;
  const view = on(2) > 0.5; if (view && !padView) nextView(); padView = view; const turned = wheel.step(held.either(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']), seconds);
  return { gas: Math.max(Number(held.on('KeyW', 'ArrowUp')), on(7)), brake: Math.max(Number(held.on('KeyS', 'ArrowDown')), on(6)), wheel: stick || turned, hand: held.on('Space') || on(0) > 0.5, back: held.on('KeyR') || on(3) > 0.5 };
}

// ---- Settings ----
const lightName = (v: string | null): LightName => (v && v in LIGHTS ? (v as LightName) : 'golden'), light = lightName(query.get('light') ?? store.read('light')), liveryName = (v: string | null): LiveryName => (v && v in LIVERIES ? (v as LiveryName) : 'ember'); let livery = liveryName(query.get('paint') ?? store.read('paint'));
function choice(into: string, name: string, id: string, text: string, on: boolean, chosen: () => void) { const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name, value: id, checked: on }); l.append(i, Object.assign(document.createElement('span'), { textContent: text })); get(into).append(l); i.addEventListener('change', chosen); }
// All light is made once, so another time of day opens the page again.
for (const [id, name] of [['day', 'Day'], ['golden', 'Low sun'], ['dusk', 'Dusk'], ['night', 'Polar night']] as const) choice('lights', 'light', id, name, id === light, () => { store.write('light', id); const url = new URL(location.href); url.searchParams.set('light', id); location.replace(url); });
for (const [id, [name]] of Object.entries(LIVERIES) as [LiveryName, readonly [string, number, number]][]) choice('liveries', 'livery', id, name, id === livery, () => { livery = id; store.write('paint', id); world?.truck.wear(id); });
const volume = get<HTMLInputElement>('volume'); volume.value = store.read('volume') ?? '70'; const loud = () => { sound.level = Number(volume.value) / 100; store.write('volume', volume.value); }; volume.addEventListener('input', () => { sound.start(); loud(); }); loud();

// ---- What is shown ----
const hud = { score: get('score'), ahead: get('ahead'), clock: get('clock'), speed: get('speed'), turns: get('turns'), now: get('now'), ring: get<SVGCircleElement>('ring'), donut: get('donut'), big: get('big'), chain: get('chain'), times: get('times'), holds: get('holds'), chargers: yard.chargers.map(() => get('chargers').appendChild(document.createElement('i'))) };
let told = 4, until = 0, ends = 0;
function big(text: string, seconds = Infinity, less = false) { hud.big.textContent = text; hud.big.classList.toggle('less', less); until = time + seconds; }
const write = (o: Element, text: string) => { if (o.textContent !== text) o.textContent = text; };
/** What happened in a step that people have to hear about. */
function tell() {
  const wait = Math.ceil(-run.tick / RATE); if (run.tick <= 0 && wait < told) { told = wait; sound.count(wait === 0); if (wait) big(String(wait)); else big('Donuts!', 1.2); }
  const rest = left(run); if (rest > 0 && rest <= 5 * RATE && rest % RATE === 0) sound.count(false);
  for (const n of run.news) {
    if (n.what === 'turn') { sound.turned(n.turns); world?.good(); if (time > until - 0.9) big(n.fresh < 0.5 ? 'Find another spot!' : `Donut +${points(n.points)}`, 1, true); }
    if (n.what === 'charger') { if (n.counted) { world?.good(); big('Charger down!', 1.3, true); } else big('No donut, no points', 1.5, true); }
    if (n.what === 'chain' && n.times > 1) sound.chain(n.times);
    if (n.what === 'all') { sound.all(); big('All six! They are being repaired', 2.5, true); } if (n.what === 'back') { chase.jump(); before = pose(run.car); wheel.at = 0; }
  }
  if (run.pending.some((n) => run.chargers[n]!.fell === run.tick)) big('Finish the turn!', 1.2, true);
  if (over(run) && !ends) { ends = time + 2.6; sound.count(true); big('Time!'); }
}
/** How this run stands against the best one at the same moment. */
function ahead() {
  const was = pacer[Math.min(run.tick, pacer.length - 1)] ?? 0, by = run.score - was; hud.ahead.hidden = !best || run.tick <= 0 || (!run.score && !was); if (hud.ahead.hidden) return;
  write(hud.ahead, by ? `${points(Math.abs(by))} ${by > 0 ? 'ahead of' : 'behind'} your best` : 'Level with your best'); hud.ahead.classList.toggle('good', by > 0);
}
function show() {
  const rest = Math.ceil(left(run) / RATE), d = run.drift; write(hud.clock, `${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}`); hud.clock.classList.toggle('late', rest <= 10); write(hud.score, points(run.score)); ahead(); write(hud.speed, String(Math.round(speedOf(run.car) * 3.6)));
  hud.donut.classList.toggle('none', d.angle < 0.8); hud.ring.style.strokeDasharray = `${((d.angle / (Math.PI * 2)) % 1).toFixed(3)} 1`; write(hud.turns, d.turns ? String(d.turns) : ''); write(hud.now, run.now ? `+${points(run.now)}` : '');
  hud.chain.hidden = run.chain < 2; write(hud.times, `×${run.chain}`); hud.holds.style.transform = `scaleX(${(run.holds / CHAIN.hold).toFixed(3)})`;
  hud.chargers.forEach((o, n) => { const c = run.chargers[n]!, name = `${c.state}${c.counted ? ' counted' : ''}`; if (o.className !== name) o.className = name; }); if (time > until) big('');
}

/** An arrow over each charger that still counts. What is out of the picture gets one at the edge that points to it. */
const marks = yard.chargers.map(() => get('marks').appendChild(document.createElement('i'))), spot = new Vector3();
function point() {
  const w = innerWidth, h = innerHeight, small = Math.min(w, h), edge = small * 0.06, bob = Math.sin(time * 4) * h * 0.004, taken: [number, number][] = []; camera.updateMatrixWorld();
  marks.forEach((o, n) => {
    const c = run.chargers[n]!, b = yard.chargers[n]!; o.hidden = c.state === 'down' || c.counted || over(run); if (o.hidden) return;
    spot.set(b.x, b.top + 0.55, b.z).applyMatrix4(camera.matrixWorldInverse); const side = Math.atan2(spot.x, -spot.z); let x = 0, y = 0, turned = 0, out = Math.abs(side) > 1.4;
    if (!out) { spot.applyMatrix4(camera.projectionMatrix); x = (spot.x * 0.5 + 0.5) * w; y = (0.5 - spot.y * 0.5) * h + bob; out = x < edge || x > w - edge || y < edge || y > h - edge; }
    if (out) {
      // Beside the picture: an arrow at that side. Behind whoever watches: one at the bottom that points down.
      if (Math.abs(side) > 2.2) { x = w * (0.5 + Math.sin(side) * 0.42); y = h - edge; } else { x = side < 0 ? edge : w - edge; y = h * (0.4 + 0.3 * clamp((Math.abs(side) - 0.6) / 1.6, 0, 1)); turned = side < 0 ? 90 : -90; }
      // No two on top of each other, and none under what stands in the corners and in the middle below.
      const step = small * 0.055; if (turned) while (taken.some(([p, q]) => p === x && Math.abs(q - y) < step)) y += step * 0.5; else { const way = x < w / 2 ? 1 : -1; x = w / 2 - way * clamp(Math.abs(x - w / 2), w * 0.12, w * 0.34); while (taken.some(([p, q]) => q === y && Math.abs(p - x) < step)) x -= way * step * 0.5; } taken.push([x, y]);
    }
    o.className = out ? 'far' : ''; o.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${turned}deg)`;
  });
}

// ---- Graphics ----
const wish = query.get('backend'), requested: Requested = debug && (wish === 'webgpu' || wish === 'webgl2') ? wish : 'auto';
const { lost, avoid, forget } = recovery({ key: 'charge-rage:graphics', requested, backend: () => graphics?.backend ?? null, stopped(why, reload) { if (failure) return; failure = why; console.error(`Drawing has stopped. ${why}`); if (reload && !debug) return void location.reload(); trouble('The graphics stopped.'); } });
function trouble(text: string) { if (phase === 'flight') skip(); if (phase === 'run') menu('paused'); note(`${text} Reload the page to try again, or try another browser.`); get<HTMLButtonElement>('start').disabled = true; get('start').textContent = 'No picture'; const b = Object.assign(document.createElement('button'), { textContent: 'Reload', type: 'button' }); b.addEventListener('click', () => { forget(); location.reload(); }); get('note').after(b); }
const pace = new Pace(), full = debug ? 1 : Math.min(devicePixelRatio, 1.5), steady = () => flags.on('steady') && graphics?.backend === 'webgpu';
/** Points of the canvas, and of the scene, for each one of the page. With upscaling the canvas keeps all of its points and only the scene gets fewer. */
const ratio = () => (steady() ? full : full * Math.min(1, 0.6 / full) ** (pace.level / LEVELS)), share = () => lerp(STEADY[0], STEADY[1], pace.level / LEVELS), drawn = () => ratio() * (steady() ? share() : 1);
function resize() { document.documentElement.style.setProperty('--ui', String(clamp(Math.min(innerWidth / 1280, innerHeight / 720), 0.75, 2))); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (graphics) { graphics.renderer.setPixelRatio(ratio()); graphics.renderer.setSize(innerWidth, innerHeight, false); } }
addEventListener('resize', resize); resize();

const between = (a: Shown, b: Shown, k: number): Shown => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), yaw: a.yaw + turn(b.yaw - a.yaw) * k, pitch: lerp(a.pitch, b.pitch, k), roll: lerp(a.roll, b.roll, k), steer: lerp(a.steer, b.steer, k), press: a.press.map((p, n) => lerp(p, b.press[n]!, k)) });
let knock = 0;
/** One step of the rules, by the player or by the truck itself. What is held goes through its packed form, as in a replay. */
function once(given: Keys) {
  const code = pack(given); before = pose(run.car); const states = run.chargers.map((c) => c.state), way = Math.atan2(run.car.vx, run.car.vz); if (phase === 'run' && !over(run)) log.add(code); step(yard, run, unpack(code));
  const { blow } = run; if (blow) { world?.struck(blow, run.car); if (phase === 'run') sound.blow(blow.body.kind, blow.fast); knock = Math.max(knock, blow.body.kind === 'charger' ? 2.5 : blow.hard); }
  run.chargers.forEach((c, n) => { if (c.state !== states[n]) world?.chargers.set(n, c.state, way); }); if (phase === 'run') tell(); else if (run.news.some((n) => n.what === 'turn' || n.what === 'charger')) world?.good();
}
function draw(seconds: number, k: number, shown = true) {
  if (!world || failure) return; const at = between(before, pose(run.car), k), { car } = run, hit = Math.max(knock, car.hit); knock = 0;
  // The menu covers the left, so the picture is moved to the right of it.
  if (phase === 'menu') chase.roof(at, time, innerWidth > 900 ? 0.28 : 0); else { chase.follow(at, car, seconds, hit); if (flown >= 0) chase.fly(flown / FLIGHT.lasts, at); }
  world.truck.update(at, car, seconds, keys.brake > 0.05, world.dark); world.moved(car, seconds); focus.set(at.x * 0.5, at.y, at.z * 0.5 + 4); world.update(time, seconds, camera, focus, car, innerHeight * drawn(), keys.gas); world.draw(camera, shown); if (phase === 'run' && flown < 0) point(); if (shown) frames++;
}
let last = 0;
function frame(now: number) {
  requestAnimationFrame(frame); const seconds = Math.min(0.1, (now - last) / 1000); last = now; if (!world || failure || still) return;
  if (document.hasFocus() && !debug && seconds && pace.feed(seconds)) resize(); const moves = phase !== 'paused';
  if (moves) {
    time += seconds; if (flown >= 0) { flown += seconds; if (phase === 'flight' && flown > FLIGHT.lasts - FLIGHT.early) begin(); if (flown > FLIGHT.lasts) flown = -1; }
    // Until the run begins the truck stands where it starts.
    if (phase !== 'menu' && phase !== 'flight') steps.add(seconds); if (phase === 'run') keys = readKeys(seconds);
    while (steps.next()) once(keys);
    if (phase === 'run') { show(); if (ends && time > ends) { finished(); menu('done'); } }
  }
  sound.update(run.car, keys.gas, phase === 'run'); try { draw(moves ? seconds : 0, clamp(steps.due / DT, 0, 1)); } catch (e) { lost(String(e), true); }
}

async function open() {
  const off = (part: string) => debug && query.get(part) === '0'; await coatReady; const read = modelReader(), models = Promise.all([read('models/arctic-pickup.glb'), read('models/polar-bear-cub.glb')]);
  const g = graphics = await openGraphics(get<HTMLCanvasElement>('view'), requested, avoid, { smooth: false, opened: (r) => openPicture(r, { over: !off('over'), parts: partsWithout(off), ...(flags.on('steady') ? { steady: { share } } : {}), fine: debug && query.has('fine') }) }); void g.lost.then((why) => lost(why)); g.faults((what) => { console.error(what); }); resize();
  const [truck, bear] = await models, w = await World.open(g.renderer, yard, camera, light, { truck, bear, far: debug ? Number(query.get('far')) || undefined : undefined }, openLand, note); if (failure) return; w.truck.wear(livery); world = w; draw(0, 1); note(''); get<HTMLButtonElement>('start').disabled = false; get('start').textContent = 'Start';
}
open().catch((e: unknown) => { console.error(e); if (!failure) { failure = String(e); trouble('The yard could not be drawn.'); } });
requestAnimationFrame(frame);

// For checks and pictures: the page stands still, and goes on by so many steps.
if (debug) Object.assign(window, { rage: {
  yard, camera, get world() { return world; }, get run() { return run; }, get phase() { return phase; }, get land() { return world?.landscape ?? null; }, get graphics() { return { ...(graphics && describe(graphics)), frames, failure, ready: !!world, flags: flags.names, share: steady() ? share() : 1 }; },
  hold(on: boolean) { still = on; }, begin, show, chase,
  /** When the graphics card has done all it was given. */ async settle() { await (graphics?.renderer.backend as unknown as { device?: GPUDevice } | undefined)?.device?.queue.onSubmittedWorkDone(); },
  /** Goes on by `ticks` with the truck driving itself, or with the keys that are given, and brings the snow up to date every `every`th step, with a picture at the end. */
  drive(ticks: number, { every = 4, given = null as Partial<Keys> | null } = {}) { for (let n = 0; n < ticks; n++) { keys = given ? { gas: 0, brake: 0, wheel: 0, hand: false, back: false, ...given } : autopilot(yard, run); time += DT; once(keys); if (n % every === every - 1 || n === ticks - 1) { draw(DT * every, 1, n === ticks - 1); if (phase === 'run') show(); } } return { score: run.score, turns: run.turns }; },
  /** Puts the truck somewhere, at a speed in metres a second, in a run that has begun. */ put(x: number, z: number, yaw: number, speed = 0) { const c = run.car; Object.assign(c, { x, z, y: yard.floor.height(x, z) + PICKUP.high, yaw, vx: Math.sin(yaw) * speed, vz: Math.cos(yaw) * speed, vy: 0, wy: 0, pitch: 0, roll: 0 }); for (const w of c.wheels) w.spin = speed / PICKUP.wheel.radius; before = pose(c); run.tick = Math.max(1, run.tick); told = 0; big(''); chase.jump(); },
  /** The camera on its way from the roof to the truck, at this part of the flight. */ fly(part: number) { phase = 'menu'; run = newRun(yard, seed); fresh(); get('menu').hidden = true; get('hud').hidden = true; draw(0, 1, false); chase.leave(); phase = 'flight'; flown = part * FLIGHT.lasts; draw(0, 1); phase = 'run'; flown = -1; },
  /** Another look at the truck: metres from it, to its front, its right and up. */ look(front: number, right: number, up: number, fov = 40) { const { car } = run, s = Math.sin(car.yaw), c = Math.cos(car.yaw); this.see([car.x + s * front - c * right, car.y + up, car.z + c * front + s * right], [car.x, car.y + 0.5, car.z], fov); },
  /** Goes to a moment of the dinner on the terrace. */ dinner(at: number) { world!.cook.skip(at, focus); },
  see(from: [number, number, number], to: [number, number, number], fov = 50) { camera.fov = fov; camera.updateProjectionMatrix(); camera.up.set(0, 1, 0); camera.position.set(...from); camera.lookAt(...to); this.again(); },
  /** Draws the same once more. Three.js brings the skin of an animal up to date once in a frame of the page, so a picture of one needs a new frame. */ again() { world!.update(time, 0, camera, focus, run.car, innerHeight * drawn()); world!.draw(camera); },
  log: () => log.of(run), check: (r: unknown) => { const c = check(yard, r); return 'run' in c ? 'good' : c.wrong; },
} });
