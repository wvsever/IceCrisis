/// <reference path="../../../tools/assets/development-content-module.d.ts" />
import './style.css';
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { openLand } from 'virtual:development-content';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { modelReader } from '../../../arctic-engine/assets/models.ts';
import { Steps } from '../../../arctic-engine/core/steps.ts';
import { turn } from '../../../arctic-engine/core/angles.ts';
import { LEVELS, Pace } from '../../../arctic-engine/debug/pace.ts';
import { recovery } from '../../../arctic-engine/gpu/recovery.ts';
import { describe, openGraphics, type Graphics, type Requested } from '../../../arctic-engine/gpu/renderer.ts';
import { Held } from '../../../arctic-engine/input/held.ts';
import { openPicture, partsWithout } from '../../../arctic-engine/picture/picture.ts';
import { aheadOf, RALLY_CAR, speedOf, type Car } from '../../../arctic-engine/sim/car.ts';
import { Calls } from './calls.ts';
import { RallyCamera, VIEWS } from './camera.ts';
import { better, gapOf, medalOf, MEDALS, packed, read, signed, unpacked, type Best } from './records.ts';
import { courseId, COURSES } from './sim/courses.ts';
import { atLevel, INTERMEDIATE, LEVELS as SKILLS, levelOf } from './sim/levels.ts';
import { braked, helped } from './sim/help.ts';
import { autopilot } from './sim/driver.ts';
import { clockOf, DT, IDLE, newRun, RATE, step, timeOf, type Keys, type Run } from './sim/rally.ts';
import { SOFT } from './sim/solid.ts';
import { stage as stageOf, TAR } from './sim/stage.ts';
import { gustAt, windAt } from './sim/wind.ts';
import { Copy, Passed, rulesOf, Tape } from './sim/tape.ts';
import { RallySound } from './sound.ts';
import { Diagnostics } from './diagnostics.ts';
import { middle, Speed, type Seen } from './speed.ts';
import type { Shown } from './view/car.ts';
import { keyWheel } from './keys.ts';
import { Motion, WORDS } from './motion.ts';
import { FEEL, TiltWheel } from './tilt.ts';
import { Touch } from './touch.ts';
import { LIGHTS, World, type LightName } from './view/world.ts';

const get = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E, query = new URLSearchParams(location.search), debug = query.has('debug');
const store = { read(k: string) { try { return localStorage.getItem(`bear-left-rally:${k}`); } catch { return null; } }, write(k: string, v: string) { try { localStorage.setItem(`bear-left-rally:${k}`, v); } catch { /* Not kept then. */ } } };
const { clamp, lerp } = MathUtils, note = (text: string) => { get('note').textContent = text; };

// ---- The run ----
const ghosts = get<HTMLInputElement>('ghosts'), helps = get<HTMLInputElement>('helps'), made = stageOf(courseId(query.get('stage') ?? store.read('stage'))); let stage = atLevel(made, levelOf(query.get('level') ?? store.read('level')));
/** Where the best run and its ghost are kept: each level has its own, and Intermediate the place from before there were levels. */ const kept = (what: 'best' | 'ghost') => `${what}:${stage.id}${stage.skill === INTERMEDIATE ? '' : `:${stage.skill.id}`}`;
const camera = new PerspectiveCamera(56, 1, 0.2, 16_000), chase = new RallyCamera(camera, stage.sea ? (x, z) => Math.max(1.6, stage.ground.height(x, z)) : stage.ground.height, stage.tunnel ? (x, z) => { const { s } = stage.road.locate(x, z), { from, to, dug, cavern } = stage.tunnel!; return s < from || s > to || (dug(x, z) < -0.7 && Math.hypot(x - cavern.x, z - cavern.z) > cavern.foot + 0.6); } : undefined), sound = new RallySound(), held = new Held(), calls = new Calls(get('calls'), stage.notes), steps = new Steps(DT, 0.25);
type Phase = 'menu' | 'run' | 'paused' | 'done' | 'film';
let phase: Phase = 'menu', run: Run = demo(), keys: Keys = IDLE, world: World | null = null, graphics: Graphics | null = null, best: Best | null = read(store.read(kept('best')), stage.splits.length), failure = '', frames = 0, time = 0, still = debug && query.has('still'), auto = false, beside: { held: boolean } | null = null;
/** The car as it was a step ago, so that pictures between two steps are smooth. */
const pose = (c: Car): Shown => ({ x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch, roll: c.roll, steer: c.steer, press: c.wheels.map((w) => w.press) }); let before = pose(run.car);
const focus = new Vector3();

// ---- The best run again, as a ghost, and the last one as a film ----
let rules = rulesOf(stage), tape = new Tape(), record = unpacked(store.read(kept('ghost')), rules, best?.finish), passed = new Passed();
/** The best run, one step for each of the player's. */
let ghost: { copy: Copy; before: Shown; passed: Passed } | null = null, film: { copy: Copy; until: number } | null = null, menuRun: Run | null = null;
function haunt() { ghost = null; if (!record || !ghosts.checked) return; const copy = new Copy(stage, record); ghost = { copy, before: pose(copy.run.car), passed: new Passed() }; }
/** From beside the road; after it the menu comes back. */
function play() { if (phase !== 'done' || !tape.length) return; menuRun = run; film = { copy: new Copy(stage, tape), until: 0 }; run = film.copy.run; before = pose(run.car); phase = 'film'; placed = -1; chase.jump(); world?.clear(); steps.due = 0; get('menu').hidden = true; get('film').hidden = false; (document.activeElement as HTMLElement | null)?.blur(); }
function stop() { if (!film || !menuRun) return; run = menuRun; before = pose(run.car); film = menuRun = null; get('film').hidden = true; world?.clear(); chase.jump(); menu('done'); get('again-film').focus(); }

/** How little the tyres crunch: not on ice, and hardly on asphalt. */
/** How loose the gravel under the car is, or -1. */
const stones = ({ x, z }: Car) => (stage.gravel && stage.road.locate(x, z).far < stage.half + 0.3 ? stage.gravel(x, z) : -1);
const tyres = ({ x, z }: Car) => (stage.gravel ? 0.75 : stage.paved && stage.road.locate(x, z).far < TAR ? 0.85 : stage.ice(x, z));
/** How hard the wind blows around the car, 0 to 1. A gust is heard a little before it is there. */
function blowing() { const { wind } = stage, { car, s, tick } = run; return wind ? Math.max(...[0, 0.8].map((d) => windAt(wind, car.x + car.vx * d, car.z + car.vz * d, s + speedOf(car) * d, tick * DT + d))) / wind.gust : 0; }
/** Behind the menu the car drives by itself. */
function demo(): Run { const r = newRun(stage); r.tick = 0; return r; }
function begin() {
  if (film) { film = menuRun = null; get('film').hidden = true; }
  beside = null; run = newRun(stage); before = pose(run.car); keys = IDLE; wheel.at = 0; touch.clear(); wait = 0; awake(true); tape = new Tape(); passed = new Passed(); haunt(); hud.gap.textContent = ''; phase = 'run'; held.clear(); chase.jump(); calls.reset(); world?.clear(); steps.due = 0; told = 4; behind = 0; get('split').textContent = ''; big('');
  get('menu').hidden = true; get('hud').hidden = false; (document.activeElement as HTMLElement | null)?.blur();
}
function menu(to: 'menu' | 'paused' | 'done') {
  phase = to; touch.clear(); awake(false); get('turn').hidden = true; showSpeed(); showSteer(); get<HTMLButtonElement>('measure').disabled = to === 'paused' || !device(); get('menu').hidden = false; get('hud').hidden = true; calls.quiet(); get('start').textContent = to === 'paused' ? 'Go on' : to === 'done' ? 'Drive again' : 'Start the stage'; again.hidden = to !== 'paused'; get('result').hidden = to !== 'done'; (to === 'done' ? get('result-title') : get('start')).focus(); get('menu').scrollTop = 0;
}
const again = Object.assign(document.createElement('button'), { textContent: 'Start from the beginning', type: 'button', hidden: true }); get('start').after(again); again.addEventListener('click', () => { sound.start(); if (!fingers || steering !== 'tilt' || motion.live) begin(); else void tilted().then((on) => { if (on && phase !== 'run') begin(); }); });
function resume() { phase = 'run'; get('menu').hidden = true; get('hud').hidden = false; held.clear(); if (fingers) { wait = READY; told = 4; } awake(true); (document.activeElement as HTMLElement | null)?.blur(); }
const go = () => { if (phase === 'paused') resume(); else begin(); };
get('start').addEventListener('click', () => { sound.start(); if (!fingers || steering !== 'tilt' || motion.live) go(); else void tilted().then((on) => { if (on && phase !== 'run') go(); }); });
const named = (m: string) => m[0]!.toUpperCase() + m.slice(1), showBest = () => {
  const won = best && medalOf(best.finish, stage.medals); get('best').textContent = best ? `Your best time at ${stage.skill.name}: ${timeOf(best.finish)}${won ? `, ${won}` : ''}` : '';
  get('medals').innerHTML = MEDALS.map((m, n) => `<li class="${m}${best && best.finish <= stage.medals[n]! ? ' won' : ''}"><b>${named(m)}</b> ${timeOf(stage.medals[n]!).slice(0, -3)}</li>`).join('');
}; showBest();

function finished() {
  const old = best, r = run, first = better(r, old), won = medalOf(r.finish!, stage.medals); if (first) { best = { finish: r.finish!, splits: [...r.splits] }; record = tape; store.write(kept('best'), JSON.stringify(best)); store.write(kept('ghost'), packed(tape, rules, best.finish)); }
  get('won').textContent = won ? `${named(won)} medal` : `${timeOf(r.finish! - stage.medals[2])} too slow for bronze`; get('won').className = won ?? '';
  get('result-title').textContent = first && old ? `New best: ${timeOf(r.finish!)}` : `Your time: ${timeOf(r.finish!)}`;
  const rows = [...r.splits.map((t, n) => [`Split ${n + 1}`, t, old?.splits[n]] as const), ['Finish', r.finish!, old?.finish] as const];
  get('times').innerHTML = rows.map(([name, t, was]) => `<tr><td>${name}</td><td>${timeOf(t)}</td><td>${was ? signed(t - was, timeOf) : ''}</td></tr>`).join('') + (r.resets ? `<tr><td>Put back on the road</td><td>${r.resets} ×</td><td>+${timeOf(r.added)}</td></tr>` : ''); showBest();
}

// ---- Keys and gamepad ----
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (phase === 'run') { if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); held.press(e.code); if (e.repeat) return; if (e.code === 'KeyC') nextView(); if (e.code === 'Backspace') { e.preventDefault(); begin(); } if (e.code === 'Escape') menu('paused'); }
  else if (phase === 'film') { if (!e.repeat && (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space')) { e.preventDefault(); stop(); } if (!e.repeat && e.code === 'KeyC') { near = !near; chase.jump(); } }
  else if (e.code === 'Escape' && phase === 'paused' && !e.repeat) resume();
});
addEventListener('blur', () => { if (phase === 'run' && !debug) menu('paused'); });
document.addEventListener('visibilitychange', () => { if (document.hidden && phase === 'run') menu('paused'); });
function nextView() { chase.view = VIEWS[(VIEWS.indexOf(chase.view) + 1) % VIEWS.length]!; chase.jump(); }
const wheel = keyWheel(); let padView = false, padAgain = false, near = false;
get('again-film').addEventListener('click', play); get('film').addEventListener('click', stop);
/** The keys drive, not a gamepad. */ let byKey = true;
function readKeys(seconds: number): Keys {
  const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard'), on = (n: number) => pad?.buttons[n]?.value ?? 0, x = pad?.axes[0] ?? 0, stick = Math.abs(x) < 0.08 ? 0 : Math.sign(x) * ((Math.abs(x) - 0.08) / 0.92) ** 1.25;
  const view = on(2) > 0.5; if (view && !padView) nextView(); padView = view; const again2 = on(8) > 0.5; if (again2 && !padAgain) begin(); padAgain = again2;
  const turned = wheel.step(held.either(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']), seconds);
  // A stick goes before keys, and keys before the phone, so that two of them never pull at the same wheel.
  const thumb = touch.step(seconds), phone = !fingers ? 0 : steering === 'tilt' ? tilt.step(seconds) : thumb; byKey = !stick && !on(7) && !on(6);
  return { gas: Math.max(Number(held.on('KeyW', 'ArrowUp') || touch.on('gas')), on(7)), brake: Math.max(Number(held.on('KeyS', 'ArrowDown') || touch.on('brake')), on(6)), wheel: stick || turned || phone, hand: held.on('Space') || touch.on('hand') || on(0) > 0.5, back: held.on('KeyR') || touch.on('back') || on(3) > 0.5 };
}

// ---- A phone: thumbs, and turning it like a wheel ----
/** Seconds of standing still after a pause, to take hold of the phone again. */ const READY = 1.5;
const touch = new Touch(get('pad'), { gas: get('pad-gas'), brake: get('pad-brake'), hand: get('pad-hand'), back: get('pad-back') }), tilt = new TiltWheel({ lock: clamp(Number(store.read('lock')) || FEEL.lock, 20, 70) }), motion = new Motion(tilt);
/** Whether fingers drive. A computer with a touchscreen finds out at the first touch. */ let fingers = false, steering: 'tilt' | 'thumb' = store.read('steering') === 'tilt' ? 'tilt' : 'thumb', wait = 0, lamp: WakeLockSentinel | null = null;
function byFinger() { if (fingers) return; fingers = true; document.documentElement.classList.add('touch'); get('film').textContent = 'Stop the film'; resize(); showSteer(); }
/** The screen stays on during a run: a thumb that only holds the gas may not count as use. */
async function awake(on: boolean) { if (!on) { const l = lamp; lamp = null; await l?.release().catch(() => {}); } else if (fingers && !lamp) try { const l = await navigator.wakeLock?.request('screen'); if (phase === 'run') lamp = l ?? null; else await l?.release(); } catch { /* It may go dark then. */ } }
function showSteer(words = '') {
  const on = steering === 'tilt'; get('steer').hidden = !fingers; document.documentElement.classList.toggle('tilt', on); get('motion').textContent = on ? 'Steer with your thumb instead' : 'Enable motion steering'; get('lock-row').hidden = !on; get('lock-words').textContent = `${tilt.feel.lock}°`;
  get('steer-words').textContent = words || (on ? 'You turn the phone like a wheel. As you hold it when the run starts or goes on is straight ahead.' : 'You steer with your left thumb, sliding sideways.');
}
function steerBy(how: 'tilt' | 'thumb', words = '') { steering = how; store.write('steering', how); touch.clear(); showSteer(words); }
/** Starts the sensor, straight from a tap. Without it the thumb steers. */
async function tilted() { const answer = await motion.ask(); if (answer === 'on') steerBy('tilt'); else steerBy('thumb', WORDS[answer]); return answer === 'on'; }
get('motion').addEventListener('click', () => { if (steering === 'tilt') { motion.stop(); steerBy('thumb'); } else void tilted(); });
const lock = get<HTMLInputElement>('lock'); lock.value = String(tilt.feel.lock); lock.addEventListener('input', () => { tilt.feel.lock = Number(lock.value); store.write('lock', lock.value); showSteer(); });
get('pad-pause').addEventListener('click', () => { if (phase === 'run') menu('paused'); }); get('pad-view').addEventListener('click', nextView); get('turn-menu').addEventListener('click', () => menu('paused'));
/** The phone was turned over to its other side: what was held is let go, and straight ahead is found again. */
const turnedOver = () => { touch.clear(); if (fingers && phase === 'run') { wait = READY; told = 4; } }; addEventListener('orientationchange', turnedOver); screen.orientation?.addEventListener?.('change', turnedOver);
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') byFinger(); }, true);
/** What drives now, in one word. */
const drivenBy = (): 'gamepad' | 'motion' | 'touch' | 'keys' => (!byKey ? 'gamepad' : !fingers || held.codes.size ? 'keys' : steering === 'tilt' ? 'motion' : 'touch');
/** Whether the run has to stand still: the phone is upright, or is just being taken hold of. */
function waits(seconds: number): boolean {
  if (!fingers || phase !== 'run') return false; const upright = innerHeight > innerWidth; get('turn').hidden = !upright; if (upright) { touch.clear(); wait = READY; told = 4; return true; }
  const tilts = steering === 'tilt'; if (tilts && !motion.live) { menu('paused'); showSteer('The motion sensor has stopped. Go on to try it again, or steer with your thumb.'); return true; }
  // Until the car may go, straight ahead is however the phone is held.
  if (tilts && (wait > 0 || run.tick <= 0)) tilt.centre();
  if (wait > 0) { wait -= seconds; if (wait > 0) { big(!tilts ? 'Ready?' : tilt.flat ? 'Hold the phone up like a wheel' : 'Hold it straight', Infinity, true); return true; } big(''); }
  return false;
}

// ---- Settings ----
const lightName = (v: string | null): LightName => (v && v in LIGHTS ? (v as LightName) : 'evening'), light = lightName(query.get('light') ?? store.read('light'));
/** A row of names of which one is chosen. The land and all light are made once, so another stage or time of day opens the page again. */
function choice(what: 'stage' | 'light', list: string, all: readonly (readonly [id: string, name: string])[], now: string) {
  for (const [id, name] of all) {
    const l = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name: what, value: id, checked: id === now }); l.append(i, Object.assign(document.createElement('span'), { textContent: name })); get(list).append(l);
    i.addEventListener('change', () => { store.write(what, id); const url = new URL(location.href); url.searchParams.set(what, id); location.replace(url); });
  }
}
/** Another level is the same land, so the page stays. A run that was going on ends, as its rules would change on the way. */
function showLevel() {
  const { skill } = stage; get('level-about').textContent = skill.about; get('help-row').hidden = !skill.help; for (const e of document.querySelectorAll('.penalty')) e.textContent = `${skill.penalty} seconds`;
}
for (const l of SKILLS) {
  const label = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name: 'level', value: l.id, checked: l === stage.skill }); label.append(i, Object.assign(document.createElement('span'), { textContent: l.name })); get('levels').append(label);
  i.addEventListener('change', () => {
    store.write('level', l.id); const url = new URL(location.href); url.searchParams.set('level', l.id); history.replaceState(null, '', url); stage = atLevel(made, l); rules = rulesOf(stage); best = read(store.read(kept('best')), stage.splits.length); record = unpacked(store.read(kept('ghost')), rules, best?.finish); ghost = null; showLevel(); showBest();
    if (phase !== 'menu') { run = demo(); before = pose(run.car); placed = -1; world?.clear(); chase.jump(); menu('menu'); i.focus(); }
  });
}
showLevel();
choice('stage', 'stages', COURSES.map((c) => [c.id, c.name]), stage.id);
choice('light', 'lights', [['day', 'Day'], ['evening', 'Evening'], ['dusk', 'Dusk'], ['night', 'Night']] satisfies [LightName, string][], light);
get('about').textContent = `${((stage.finish - stage.start) / 1000).toFixed(1)} km. ${stage.about}${stage.credit && ` ${stage.credit}`}`;
const volume = get<HTMLInputElement>('volume'), voice = get<HTMLInputElement>('voice'); volume.value = store.read('volume') ?? '70'; voice.checked = store.read('voice') !== 'off';
const loud = () => { sound.level = Number(volume.value) / 100; store.write('volume', volume.value); }; volume.addEventListener('input', () => { sound.start(); loud(); }); loud();
const aloud = () => { calls.aloud = voice.checked; store.write('voice', voice.checked ? 'on' : 'off'); if (!voice.checked) calls.quiet(); }; voice.addEventListener('change', aloud); aloud();
helps.checked = store.read('help') !== 'off'; helps.addEventListener('change', () => store.write('help', helps.checked ? 'on' : 'off'));
ghosts.checked = store.read('ghost') !== 'off'; ghosts.addEventListener('change', () => store.write('ghost', ghosts.checked ? 'on' : 'off'));

// ---- What is shown ----
const hud = { clock: get('clock'), split: get('split'), speed: get('speed'), gear: get('gear'), harm: get('harm'), gap: get('gap'), revs: get('revs'), bar: get('revs').firstElementChild as HTMLElement, way: get('way').firstElementChild as HTMLElement, big: get('big') };
for (const s of stage.splits) { const u = document.createElement('u'); u.style.setProperty('--at', `${(s / stage.finish) * 100}%`); get('way').append(u); }
let told = 4, behind = 0, until = 0;
function big(text: string, seconds = Infinity, less = false) { hud.big.textContent = text; hud.big.classList.toggle('less', less); until = time + seconds; }
/** What happened in a step that people have to hear about. */
function tell(was: { splits: number; resets: number; finish: number | null }) {
  const left = Math.ceil(-run.tick / RATE); if (run.tick <= 0 && left < told) { told = left; sound.count(left === 0); if (left) big(String(left)); else big('Go!', 1); }
  if (run.splits.length > was.splits) { const n = was.splits, t = run.splits[n]!, old = best?.splits[n], ahead = old !== undefined && t <= old; hud.split.textContent = `Split ${n + 1}  ${timeOf(t)}${old === undefined ? '' : `  ${signed(t - old, timeOf)}`}`; hud.split.className = old === undefined ? '' : ahead ? 'ahead' : 'behind'; sound.split(old === undefined || ahead); }
  if (run.finish === null && run.resets === was.resets && (run.astray === 4 * RATE || run.stuck === 1.5 * RATE)) big(`${fingers ? 'Reset' : 'R'}: back on the road, for ${stage.skill.penalty} seconds`, 2.5, true);
  if (run.resets > was.resets) { big(`Back on the road: ${stage.skill.penalty} seconds added`, 2.5, true); chase.jump(); before = pose(run.car); }
  if (run.finish !== null && was.finish === null) { sound.count(true); big(timeOf(run.finish)); behind = time + 3.5; }
}
function show() {
  const { car } = run, rev = clamp(car.rpm / RALLY_CAR.redline, 0, 1); hud.clock.textContent = timeOf(clockOf(run)); hud.speed.textContent = String(Math.round(speedOf(car) * 3.6)); hud.gear.textContent = car.gear < 0 ? 'R' : String(car.gear); hud.bar.style.transform = `scaleX(${rev})`; hud.revs.classList.toggle('high', rev > 0.93); hud.way.style.setProperty('--at', `${clamp(run.s / stage.finish, 0, 1) * 100}%`);
  const { engine, bent } = car.harm, broken = [engine > 0.02 ? `Engine ${Math.round((1 - engine) * 100)}%` : '', Math.abs(bent) > 0.002 ? `Pulls ${bent > 0 ? 'right' : 'left'}` : ''].filter(Boolean).join(' · '); if (hud.harm.textContent !== broken) hud.harm.textContent = broken;
  if (time > until) big(''); calls.update(run.s, speedOf(car));
}

// ---- Graphics ----
const wish = query.get('backend'), requested: Requested = debug && (wish === 'webgpu' || wish === 'webgl2') ? wish : 'auto';
const { lost, avoid, forget } = recovery({ key: 'bear-left-rally:graphics', requested, backend: () => graphics?.backend ?? null, stopped(why, reload) { if (failure) return; failure = why; console.error(`Drawing has stopped. ${why}`); if (reload && !debug) return void location.reload(); trouble('The graphics stopped.'); } });
function trouble(text: string) { if (phase === 'run') menu('paused'); note(`${text} Reload the page to try again, or try another browser.`); get<HTMLButtonElement>('start').disabled = true; get('start').textContent = 'No picture'; const b = Object.assign(document.createElement('button'), { textContent: 'Reload', type: 'button' }); b.addEventListener('click', () => { forget(); location.reload(); }); get('note').after(b); }
const pace = new Pace(), full = debug ? 1 : Math.min(devicePixelRatio, 1.5), ratio = () => full * Math.min(1, 0.6 / full) ** (pace.level / LEVELS);
function resize() { document.documentElement.style.setProperty('--ui', String(clamp(Math.min(innerWidth / 1280, innerHeight / 720), fingers ? 0.875 : 0.75, 2))); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (graphics) { graphics.renderer.setPixelRatio(ratio()); graphics.renderer.setSize(innerWidth, innerHeight, false); } }
addEventListener('resize', resize); resize(); if (matchMedia('(hover: none) and (pointer: coarse)').matches) byFinger();

const between = (a: Shown, b: Shown, k: number): Shown => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), yaw: a.yaw + turn(b.yaw - a.yaw) * k, pitch: lerp(a.pitch, b.pitch, k), roll: lerp(a.roll, b.roll, k), steer: lerp(a.steer, b.steer, k), press: a.press.map((p, n) => lerp(p, b.press[n]!, k)) });
/** One step of the rules, by the player or by the car itself. */
function once(given: Keys) {
  // The player drives with what the tape keeps, so that the tape tells the truth.
  if (phase === 'run' && run.finish === null) given = tape.add(given);
  before = pose(run.car); const was = { splits: run.splits.length, resets: run.resets, finish: run.finish }; if (film) film.copy.step(); else step(stage, run, given); if (phase === 'run') { tell(was); haunted(); } jolt = Math.max(jolt, run.car.hit > 2 ? run.car.hit : 0); bang = Math.max(bang, run.car.bang); if (phase === 'run' && run.car.bang > 1.5) sound.blow('gate', run.car.bang);
  if (run.wet === 1) { world?.plunged(run.car); if (phase === 'run') sound.plunge(); }
  if (run.car.bang > 1.5) world?.car.struck(null, run.car); const { blow } = run; if (blow) { world?.struck(blow, run.car); if (phase === 'run' && blow.hard >= SOFT) sound.blow(blow.body.kind, blow.hard); knock = Math.max(knock, blow.hard); }
}
/** The ghost goes one step on, and the clock says how far it is away. */
function haunted() {
  passed.mark(run); if (!ghost) return; ghost.before = pose(ghost.copy.run.car); ghost.copy.step(); ghost.passed.mark(ghost.copy.run); if (run.finish !== null || run.tick % 12) return;
  const gap = passed.behind(ghost.passed); hud.gap.textContent = gap === null ? '' : gapOf(gap, RATE); hud.gap.className = gap === null || gap <= 0 ? 'ahead' : 'behind';
}
/** Where the ghost is seen. So near that it would hide the road it fades. */
function drawGhost(at: Shown, seconds: number, k: number) {
  const g = world!.ghost; if (!ghost || phase === 'menu' || phase === 'film' || phase === 'done') { g.clear = 0; return; }
  const { car } = ghost.copy.run, there = between(ghost.before, pose(car), k); g.clear = clamp((Math.hypot(there.x - at.x, there.z - at.z) - 3) / 7, 0.12, 1) * (ghost.copy.run.finish === null ? 1 : 0); g.update(there, car, seconds, false, 0);
}
let jolt = 0, bang = 0, knock = 0, place = { x: 0, z: 0 }, placed = -1;
/** The picture behind the menu: a place beside the road, and the next one when the car is past. */
function watch(at: Shown) {
  const n = Math.floor((run.s + 40) / 110); if (n !== placed) { placed = n; const s = Math.min(stage.road.length - 20, n * 110 + 38), p = stage.road.pointAt(s, (n % 2 ? 1 : -1) * 8.5); place = { x: p.x, z: p.z }; }
  // The menu covers the left of the picture, so the car is kept to the right of the middle.
  chase.watch(at, place, innerWidth > 900 && phase === 'menu' ? 0.24 : 0, [1.7, 0.9, 5.5, 2.4][n % 4]!);
}
function draw(seconds: number, k: number, shown = true) {
  if (!world || failure) return; const at = between(before, pose(run.car), k), car = Object.assign({}, run.car, { hit: Math.max(jolt, knock * 1.3, bang), bang }); jolt = knock = bang = 0;
  drawGhost(at, seconds, k); if (phase === 'run' || phase === 'done' || phase === 'paused' || (phase === 'film' && near)) chase.follow(at, car, seconds); else watch(at);
  world.run = (run.tick - 1 + k) * DT; world.car.update(at, car, seconds, keys.brake > 0.05, world.dark); world.moved(car, run.down, seconds); focus.set(at.x, at.y, at.z); world.update(time, seconds, camera, focus, innerHeight * ratio()); world.draw(camera, shown); if (shown) frames++;
}

// ---- How fast it is here ----
const speed = new Speed(), device = () => (graphics?.renderer.backend as unknown as { device?: GPUDevice } | undefined)?.device ?? null, through = async () => { await device()?.queue.onSubmittedWorkDone(); };
let loaded = 0; const sees = (g: Graphics): Seen => ({ gpu: g.gpu, backend: g.backend, reason: g.reason, width: g.canvas.width, height: g.canvas.height, level: pace.level, light, land: !!world?.landscape, stage: stage.id, scale: ratio(), screen: devicePixelRatio, input: drivenBy(), loaded, build: __BUILD__ });
const diagnostics = new Diagnostics(get('speed-words').parentElement!, { read: () => store.read('diagnostics') === 'on', write: (on) => store.write('diagnostics', on ? 'on' : 'off') }, () => (graphics ? speed.lines(sees(graphics)) : []));
function showSpeed() { get('speed-words').textContent = speed.any && graphics ? speed.words(sees(graphics)) : 'Drive for a while, or measure.'; get('copy').hidden = !speed.any; }
/** Draws a few places again and again, each picture after the last is through, with and without the snow. The car of the menu drives on afterwards. */
async function measure(times = 24) {
  if (!world || failure || phase === 'run' || phase === 'paused' || !device()) return; const w = world, button = get<HTMLButtonElement>('measure'), start = get<HTMLButtonElement>('start'); still = button.disabled = start.disabled = true; speed.places = [];
  try {
    for (const part of [0.04, 0.3, 0.55, 0.8]) {
      const s = part * stage.road.length, took: [number[], number[]] = [[], []]; put(s, 20); w.clear(); get('speed-words').textContent = `Measuring at ${Math.round(s)} m…`;
      for (let n = 0; n < times; n++) { const bare = n % 2; w.ground.root.visible = !bare; chase.jump(); const sent = performance.now(); chase.follow(pose(run.car), run.car, 0); focus.set(run.car.x, run.car.y, run.car.z); w.update(time, 0, camera, focus, innerHeight * ratio()); w.draw(camera); await through(); if (n >= times / 4) took[bare]!.push(performance.now() - sent); await new Promise((next) => setTimeout(next)); if (failure) return; }
      speed.places.push({ s, whole: middle(took[0]), bare: middle(took[1]) });
    }
  } finally { w.ground.root.visible = true; run = demo(); before = pose(run.car); placed = -1; chase.jump(); w.clear(); still = debug && query.has('still'); button.disabled = false; start.disabled = !!failure; showSpeed(); }
}
get('measure').addEventListener('click', () => void measure()); get('copy').addEventListener('click', () => { const text = get('speed-words').textContent ?? ''; navigator.clipboard.writeText(text).then(() => note('Copied.'), () => note('This browser does not copy. Select the words yourself.')); });

/** Puts the car on the road at `s`, at a speed in metres a second. */
function put(s: number, pace2 = 0) { const p = stage.road.pointAt(s), c = run.car, y = stage.ground.height(p.x, p.z); Object.assign(c, { x: p.x, z: p.z, y: y + RALLY_CAR.high, yaw: Math.atan2(p.tx, p.tz), vx: p.tx * pace2, vz: p.tz * pace2, vy: 0, wy: 0, roll: 0, pitch: 0, wr: 0, wp: 0 }); for (const w of c.wheels) w.spin = pace2 / RALLY_CAR.wheel.radius; run.s = s; before = pose(c); }

let last = 0;
function frame(now: number) {
  requestAnimationFrame(frame); const seconds = Math.min(0.1, (now - last) / 1000); last = now; if (!world || failure || still) return;
  if (document.hasFocus() && !debug && seconds && pace.feed(seconds)) resize();
  const waiting = waits(seconds), moves = phase !== 'paused' && !waiting; if (moves) {
    time += seconds; steps.add(seconds); if (phase === 'run' && !auto) keys = readKeys(seconds);
    while (steps.next()) { if (phase === 'menu') { keys = autopilot(stage, run); if (run.finish !== null || run.resets) { run = demo(); placed = -1; chase.jump(); world.clear(); } } else if (phase === 'done' || phase === 'film') keys = IDLE; else if (auto) keys = autopilot(stage, run); if (beside && phase === 'run') { run.stuck = run.astray = 0; keys = { ...IDLE, gas: 1 }; if (beside.held) { run.car.vx *= 0.2; run.car.vz *= 0.2; } } once(phase === 'run' && !auto && !beside && byKey ? braked(run, helps.checked ? helped(stage, run, keys) : keys) : keys); }
    if (film) { film.until ||= film.copy.ended || run.finish !== null ? time + 3 : 0; if (film.until && time > film.until) stop(); }
    if (phase === 'run') { show(); if (run.finish !== null && time > behind) { finished(); menu('done'); } }
  }
  sound.update(run.car, film ? 0.7 : keys.gas, (phase === 'run' && !waiting) || phase === 'film', tyres(run.car), world?.tunnel?.car.roofed, blowing(), stones(run.car)); try { draw(moves ? seconds : 0, clamp(steps.due / DT, 0, 1)); speed.picture(now, phase === 'run' && !waiting && document.hasFocus(), device() && through); diagnostics.picture(now); } catch (e) { lost(String(e), true); }
}

async function open() {
  const car = Promise.all([modelReader()('models/rally-car.glb'), MeshoptSimplifier.ready]); car.catch(() => {});
  const off = (part: string) => debug && query.get(part) === '0', g = graphics = await openGraphics(get<HTMLCanvasElement>('view'), requested, avoid, { smooth: false, opened: (r) => openPicture(r, { over: !off('over'), parts: partsWithout(off), fine: debug && query.has('fine') }) });
  void g.lost.then((why) => lost(why)); g.faults((what) => { console.error(what); }); resize();
  const w = await World.open(g.renderer, stage, camera, light, (await car)[0], openLand, note); if (failure) return; world = w; get('development').hidden = !w.landscape; w.first(() => draw(0, 1)); loaded = performance.now() / 1000; note(g.backend === 'webgpu' ? '' : `Drawn with WebGL 2, so the picture is simpler. Why: ${g.reason}.`); showSpeed(); get<HTMLButtonElement>('measure').disabled = !device(); get<HTMLButtonElement>('start').disabled = false; get('start').textContent = 'Start the stage';
}
open().catch((e: unknown) => { console.error(e); if (!failure) { failure = String(e); trouble('The stage could not be drawn.'); } });
requestAnimationFrame(frame);

// For checks and pictures: the page stands still, and goes on by so many steps.
if (debug) Object.assign(window, { rally: {
  get stage() { return stage; }, camera, get world() { return world; }, get run() { return run; }, get phase() { return phase; }, get land() { return world?.landscape ?? null; }, get graphics() { return { ...(graphics && describe(graphics)), frames, failure, ready: !!world }; },
  /** What the player drives with. */ get input() { return { mode: drivenBy(), live: motion.live, keys }; },
  hold(on: boolean) { still = on; }, begin,
  /** The car drives the run itself, on the clock of the page. */ auto(on: boolean) { auto = on; },
  /** Races a ghost that the car drove by itself. */ rival(brave: number) { const r = newRun(stage), t = new Tape(); while (r.finish === null && r.tick < RATE * 400) step(stage, r, t.add(autopilot(stage, r, brave))); record = t; ghosts.checked = true; begin(); },
  /** Ends the run here and shows it as a film. */ film() { menu('done'); play(); },
  /** When the graphics card has done all it was given. */ settle: through,
  /** Goes on by `ticks` with the car driving itself, and brings the snow up to date every `every`th step, with a picture at the end. */ drive(ticks: number, { brave = 0.62, every = 4, given = null as Partial<Keys> | null } = {}) { for (let n = 0; n < ticks; n++) { keys = given ? { ...IDLE, ...given } : autopilot(stage, run, brave); time += DT; once(keys); if (n % every === every - 1 || n === ticks - 1) { draw(DT * every, 1, n === ticks - 1); if (phase === 'run') show(); } } return { s: run.s, speed: aheadOf(run.car), finish: run.finish }; },
  /** Puts the car on the road at `s`, at a speed in metres a second, in a run that has begun. */ put(s: number, speed = 0) { put(s, speed); run.tick = Math.max(1, run.tick); calls.reset(); chase.jump(); big(''); told = 0; }, measure,
  /** Full gas so many metres beside the road at `s`, for the speed in deep snow. Below zero the car is held in one place meanwhile. */ beside(s: number, off: number) { put(s, off > 0 ? 14 : 0); run.tick = 1; told = 0; const c = run.car, a = Math.sin(c.yaw), b = Math.cos(c.yaw), by = Math.abs(off); c.x -= b * by; c.z += a * by; c.y = stage.ground.height(c.x, c.z) + RALLY_CAR.high; before = pose(c); chase.jump(); beside = { held: off < 0 }; },
  /** Drives on the highest bridge, or to `place` along the road, with the next strong gust (`much` 1) or lull (0) so many seconds away at the end; below zero it has been there so long. */
  gust(away: number, much = 1, place = 0) { const { wind } = stage; if (!wind) return; const [a, b] = stage.bridges.at(-2)!, s = place || (a + b) / 2 - 30, end = stage.road.pointAt(s), long = 1.5; let t = long + 1; while (Math.abs(gustAt(wind, end.x, end.z, t + away) - much) > 0.03 || Math.abs(gustAt(wind, end.x, end.z, t) - much) < (away > 0 ? 0.3 : -1)) t += DT; put(s - 25 * long, 25); run.tick = Math.round((t - long) / DT); chase.jump(); big(''); told = 0; (window as unknown as { rally: { drive(n: number): void } }).rally.drive(Math.round(long / DT)); },
  /** A look from any place to another one, after the sea has gone on for so long. */ from(at: [number, number, number], to: [number, number, number], seconds = 0, fov = 40) { camera.fov = fov; camera.updateProjectionMatrix(); camera.up.set(0, 1, 0); camera.position.set(...at); camera.lookAt(...to); for (let t = 0; t < seconds; t += 1 / 30) { time += 1 / 30; world!.update(time, 1 / 30, camera, focus, innerHeight); world!.draw(camera, false); } world!.update(time, 0, camera, focus, innerHeight); world!.draw(camera); },
  /** A blow on the car at a place of it, to its left and its front, only to be seen. */ hurt(left: number, front: number, hard: number) { const { car } = run, s = Math.sin(car.yaw), c = Math.cos(car.yaw); car.harm.body = Math.max(car.harm.body, 0.2); world!.car.struck({ hard, x: car.x + c * left + s * front, z: car.z - s * left + c * front }, car); },
  /** Another look at the car: metres from it, to its front, its right and up. */ look(front: number, right: number, up: number, fov = 40) { const { car } = run, s = Math.sin(car.yaw), c = Math.cos(car.yaw); camera.fov = fov; camera.updateProjectionMatrix(); camera.up.set(0, 1, 0); camera.position.set(car.x + s * front - c * right, car.y + up, car.z + c * front + s * right); camera.lookAt(car.x, car.y + 0.1, car.z); focus.set(car.x, car.y, car.z); world!.update(time, 0, camera, focus, innerHeight); world!.draw(camera); },
} });
