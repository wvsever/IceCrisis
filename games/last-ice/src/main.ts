/// <reference path="../../../tools/assets/development-content-module.d.ts" />
import './style.css';
import { Color } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { Capture } from '../../../arctic-engine/input/capture.ts';
import { Held } from '../../../arctic-engine/input/held.ts';
import { A, B, DOWN, LEFT, Pad, RIGHT, START, UP, X, Y } from '../../../arctic-engine/input/pad.ts';
import { Guide } from './guide';
import { clock as minutesOf, told, withResult, type Records, type Result } from './records';
import { Sound } from './audio';
import { DT, Game, LEVELS, REST, type Event, type Input, type Save } from './sim/game';
import type { V3 } from './sim/solid';
import { loadModels, type Models } from './view/assets';
import { BearView } from './view/bear';
import { combLocks } from './view/bear-locks';
import { Follow } from './view/camera';
import { Effects } from './view/effects';
import { Pipeline } from './view/light-pipeline';
import { Sharpness } from './view/sharpness';
import { Prints } from './view/light-prints';
import { Ready } from './view/light-ready';
import { prepare, SHARE } from './view/light-shade';
import { LITE } from './view/materials';
import { recovery } from '../../../arctic-engine/gpu/recovery.ts';
import { describe, openGraphics, type Graphics, type Requested } from '../../../arctic-engine/gpu/renderer.ts';
import { HEART_COLORS } from './view/things';
import { lightOfLevel } from './view/nature';
import { harbourLand } from './view/harbour-land';
import { fjord, IS_FJORD, PAINTED, type Fjord } from './view/nature-fjord';
import { World } from './view/world';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** Another element takes its place when WebGPU turns out not to work. */
let canvas = $<HTMLCanvasElement>('view');
const menu = $('menu'), hud = $('hud'), fade = $('fade'), story = $('story'), start = $<HTMLButtonElement>('start');
const debug = location.search.includes('debug');
if (debug) PAINTED.size = Number(new URLSearchParams(location.search).get('far')) || 0;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- What the browser remembers ----
const KEY = 'last-ice-1';
interface Stored { /** The best of every level that was finished. */ best?: Records; save?: Save; muted?: boolean; low?: boolean }
let stored: Stored = {};
try { stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Stored; } catch { /* Playing works without it. */ }
const store = (change: Stored) => { stored = { ...stored, ...change }; try { localStorage.setItem(KEY, JSON.stringify(stored)); } catch { /* Playing works without it. */ } };

// ---- Drawing ----
let graphics: Graphics, renderer: WebGPURenderer;
/** For tests: `?debug&backend=webgpu` or `webgl2` gets that one or nothing. */
const wish = new URLSearchParams(location.search).get('backend'), requested: Requested = debug && (wish === 'webgpu' || wish === 'webgl2') ? wish : 'auto';
let failure = '', fault = '', frames = 0;
/** Drawing has stopped. A reload brings everything back, with the game where it was last saved; after the second loss it uses the other backend. */
const { lost, avoid } = recovery({ key: 'last-ice:graphics', requested, backend: () => graphics?.backend ?? null, stopped(why, reload) {
  if (failure) return;
  failure = why; console.error(`The graphics card is lost: ${why}`); playing = false; sound.pause(true); mouse.release();
  if (reload) { location.reload(); return; }
  menu.hidden = false; hud.hidden = true; busy(true); start.textContent = 'The graphics card has stopped'; $('pitch').textContent = 'Reload the page to go on where the game was last saved.';
} });
/** The light pipeline makes the shadows, the order and the exposure itself. */
function own(r: WebGPURenderer) { r.shadowMap.enabled = false; r.setOpaqueSort(null); r.toneMappingExposure = 0.92; }
const opening = openGraphics(canvas, requested, avoid, { bare: true }).then((g) => { graphics = g; renderer = g.renderer; canvas = g.canvas; own(renderer); prepare(renderer); ready = new Ready(renderer); aim(canvas); void g.lost.then((why) => lost(why)); g.faults((what) => { fault ||= what; if (frames < 3 || (g.backend === 'webgpu' && requested === 'auto' && (preparing || frames < shownAt + 3))) lost(what, true); }); return g; });
opening.catch((error: unknown) => {
  failure = String(error); console.error(error); start.textContent = 'This browser cannot draw 3D';
  $('pitch').textContent = 'Last Ice needs WebGPU or WebGL 2. Turn on hardware acceleration in the browser settings, or try another browser.';
});
const follow = new Follow(), sound = new Sound();
sound.muted = stored.muted ?? false;
const heard = new Set<string>(), lines: { text: string; seconds: number }[] = [];
let models: Models, game: Game, world: World, bear: BearView, effects: Effects, pipeline: Pipeline, prints: Prints, ready: Ready;
/** Counts the levels that were built, so that preparing one stops mattering when the next is built. */
let built = 0, preparing = false, shownAt = 0;
/** While something is prepared, or nothing can be drawn at all, no button may start or erase anything. */
function busy(on: boolean) { for (const b of [start, $<HTMLButtonElement>('quality'), ...levels]) b.disabled = on; }

/** Drops when pictures come too slowly, so that a modest laptop keeps moving smoothly, and comes back when they no longer do. */
const sharp = new Sharpness(), ease = (seconds: number) => { if (sharp.pass(seconds)) resize(); };
function resize() {
  const w = innerWidth, h = innerHeight, ratio = Math.min(devicePixelRatio, stored.low ? 1 : 1.75) * (stored.low ? 0.8 : 1) * sharp.part;
  if (!renderer) return;
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  follow.camera.aspect = w / h; follow.camera.updateProjectionMatrix();
  pipeline?.resize(canvas.width, canvas.height);
}
addEventListener('resize', resize);

function build(far: Fjord | null, save?: Save, level = save?.level ?? 1) {
  world?.dispose(); pipeline?.dispose(); prints?.dispose(); ready.release();
  game = new Game(save, level); heard.clear(); lines.length = 0;
  LITE.value = stored.low ? 1 : 0;
  world = new World(game, models, renderer, far);
  effects = new Effects(world.ice, renderer); world.scene.add(effects.group);
  bear ??= new BearView(models.bear.scene, models.bear.animations);
  if (!stored.low) bear.grow(renderer);
  world.scene.add(bear.root);
  prints = new Prints(); pipeline = new Pipeline(renderer, world.scene, follow.camera, stored.low ?? false, debug);
  resize();
  follow.behind(game.yaw); last.splice(0, 3, ...game.pos);
}
let asked = 0;
/** Builds a level and shows it when the graphics card has everything for it. Until then nothing is drawn, and the button says how far it is. True if nothing came in between. */
async function open(save?: Save, level?: number): Promise<boolean> {
  const mine = ++asked, which = level ?? save?.level ?? 1, far = (which === 3 && await harbourLand(renderer, lightOfLevel(3))) || await fjord(renderer, lightOfLevel(which)); if (mine !== asked) { far?.near?.dispose(); return false; }
  build(far, save, level); return prepared();
}
async function prepared(): Promise<boolean> {
  const mine = ++built, tell = (part: number) => { if (mine === built && !failure) start.textContent = `Preparing ${Math.round(part * 100)}%`; };
  preparing = true; busy(true); canvas.style.visibility = 'hidden'; tell(0);
  try { await world.prepare(ready, () => draw(0.016), tell); }
  catch (error) { console.error(error); /* Then the programs are made while it is drawn. */ }
  if (mine !== built || failure) return false;
  preparing = false; shownAt = frames; canvas.style.visibility = ''; busy(false); return true;
}
/** Opens a level and starts it. The browser hands over the mouse and the sound only while it still remembers the click. */
function begin(level: number) {
  playing = false; hud.hidden = true; mouse.ask(); sound.start(); sound.pause(true); const there = open(undefined, level);
  // If the graphics card is lost from here on, the reload comes back to this level.
  if (level > 1) keep();
  void there.then((yes) => { if (!yes) return; if (document.hidden || !document.hasFocus()) welcome('Start'); else play(); });
}
/** The menu before a level. Also when the player went away while it was prepared. */
function welcome(word: string) { mouse.release(); menu.hidden = false; start.textContent = word; labels(); $('pitch').textContent = game.level.pitch; start.focus(); }

// ---- Buttons ----
const down = new Held(), pad = new Pad(), guide = new Guide();
/** The gamepad was used last, so hints name its buttons. */
let padded = false;
let roarClick = false, playing = false, ending = -1;
const wants = (...codes: string[]) => down.on(...codes);
addEventListener('keydown', (e) => {
  if (!playing) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { pause(); return; }
  if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
  if (e.code === 'KeyM' && !e.repeat) mute();
  if (e.code === 'KeyH' && playing) guide.ask(game.time);
  down.press(e.code); padded = false;
});
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
let dragging = false; const mouse = new Capture(() => canvas, () => { if (playing) pause(); });
function aim(on: HTMLCanvasElement) {
  on.addEventListener('pointerdown', () => { if (!playing) return; if (mouse.held) roarClick = true; else { dragging = true; mouse.ask(); } });
  on.addEventListener('wheel', (e) => { e.preventDefault(); if (playing) follow.look(e.deltaX * 0.003, e.deltaY * 0.0015); }, { passive: false });
}
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointermove', (e) => { if (playing && (dragging || mouse.held)) follow.look(e.movementX * 0.0024, e.movementY * 0.0021); });

/** The gamepad: once for each picture. Start stops and goes on, and on the menu A presses the large button too. */
function poll(seconds: number) {
  pad.read(); if (pad.busy) padded = true;
  if (!playing) { if ((pad.pressed(START) || pad.pressed(A)) && !menu.hidden && !start.disabled && document.hasFocus()) start.click(); return; }
  if (pad.pressed(START)) { pause(); return; }
  if (pad.pressed(Y)) guide.ask(game.time);
  const [x, y] = pad.right; if (x || y) follow.look(x * Math.abs(x) * 3.2 * seconds, y * Math.abs(y) * 2 * seconds);
}
function read(seconds: number): Input {
  const keyRight = +wants('KeyD') - +wants('KeyA') || +pad.on(RIGHT) - +pad.on(LEFT), keyAhead = +wants('KeyW', 'ArrowUp') - +wants('KeyS', 'ArrowDown') || +pad.on(UP) - +pad.on(DOWN);
  const keys = keyRight !== 0 || keyAhead !== 0, right = keys ? keyRight : pad.left[0], ahead = keys ? keyAhead : -pad.left[1];
  const spin = +wants('ArrowRight') - +wants('ArrowLeft');
  if (spin) follow.look(spin * seconds * 2.3, 0);
  const input = { ...follow.steer(right, ahead), jump: wants('Space') || pad.on(A), act: wants('KeyE') || pad.on(X), roar: wants('KeyQ') || pad.on(B) || roarClick };
  if (wants('ShiftLeft', 'ShiftRight')) { input.x *= 0.35; input.z *= 0.35; }
  return input;
}

// ---- Menu ----
function pause() {
  if (!playing || ending >= 0) return;
  playing = false; down.clear(); menu.hidden = false; hud.hidden = true; story.classList.remove('on');
  start.textContent = 'Continue'; labels(); $('pitch').textContent = game.objective() || 'Paused';
  sound.pause(true);
  mouse.release();
  start.focus();
}
function play() {
  menu.hidden = true; hud.hidden = false; playing = true; down.clear();
  sound.start(); mouse.ask(); canvas.focus();
  if (game.time < 0.5) { tell(game.level.opening, 5); }
}
start.addEventListener('click', () => { if (ending >= 0) { const next = game.level.id % LEVELS.length + 1; ending = -1; begin(next); return; } play(); });
/** The level that the player is asked about, because starting it erases a saved game. */
let sure = 0;
const counts: { fish: number; stones: number }[] = [];
const levels = LEVELS.map((make, n) => {
  const level = make(); counts.push({ fish: level.fish.length, stones: level.stones.length });
  const b = document.createElement('button'); b.className = 'quiet'; b.id = `level-${n + 1}`; b.dataset.title = `Level ${n + 1}: ${level.title}`;
  b.addEventListener('click', () => {
    if (stored.save && sure !== n + 1) { sure = n + 1; labels(); return; }
    sure = 0; ending = -1; store({ save: undefined }); begin(n + 1); labels();
  });
  $('levels').append(b);
  return b;
});
function mute() { sound.mute(!sound.muted); store({ muted: sound.muted }); labels(); }
function labels() {
  levels.forEach((b, n) => { const best = told(stored.best, n + 1, { fish: counts[n]!.fish, stones: counts[n]!.stones }); b.textContent = sure === n + 1 ? 'Erase the saved game and start?' : `${b.dataset.title!}${best && ` (${best})`}`; });
  $('sound').textContent = sound.muted ? 'Sound off' : 'Sound on'; $('quality').textContent = stored.low ? 'Low graphics' : 'High graphics'; }
$('sound').addEventListener('click', mute);
$('quality').addEventListener('click', () => { store({ low: !stored.low }); LITE.value = stored.low ? 1 : 0; labels(); if (!pipeline) return;
  // Other programs draw the other quality, so they are prepared as for a new level.
  const word = start.textContent; if (!stored.low) bear.grow(renderer); pipeline.set(stored.low ?? false); resize(); void prepared().then((yes) => { if (yes) { start.textContent = word; $('quality').focus(); } }); });

// ---- Words on the screen ----
let lineLeft = 0;
function tell(text: string, seconds = 4.5) { lines.push({ text, seconds }); }
function speak(dt: number) {
  lineLeft -= dt;
  if (lineLeft < 0.6) story.classList.remove('on');
  if (lineLeft <= 0 && lines.length) { const next = lines.shift()!; story.textContent = next.text; lineLeft = next.seconds + 0.6; story.classList.add('on'); }
}
const DEATHS = { air: 'Out of air', steam: 'Scalded', drone: 'Darted by a drone', ice: 'Struck by ice', fall: 'The current pulls her back' };

function happen(e: Event) {
  const p = game.pos, middle: V3 = [p[0], p[1] + 0.7, p[2]];
  switch (e.type) {
    case 'jump': sound.play('jump'); effects.puff(p, 8); break;
    case 'land': sound.play('land'); effects.puff(p, 16, 1.3); bear.land(); break;
    case 'grab': case 'climb': case 'push': case 'surface': case 'spotted': sound.play(e.type); break;
    case 'gate': { sound.play('gate'); if (!calm) follow.shake(1.2); const line = game.level.gateLines[e.id]; if (line) tell(line); break; }
    case 'splash': sound.play('splash'); effects.splash([p[0], game.waterAt(p)?.max[1] ?? p[1] + 0.8, p[2]], game.under ? 0.5 : 1.6); break;
    case 'roar': sound.play('roar'); effects.roar(p); if (!calm) follow.shake(0.9); break;
    case 'stun': sound.play('stun'); break;
    case 'cub': sound.play('heart'); effects.sparkle(middle, new Color(0xffe2b0), 50); tell('There you are. Stay close to me.'); keep(); break;
    case 'lever': sound.play('lever'); keep(); if (!e.id.startsWith('lever')) effects.steam([e.at![0], e.at![1] + 1, e.at![2]], 0.5); break;
    case 'powerdown': sound.play('powerdown'); tell(game.level.power.line); if (!calm) follow.shake(1.5); break;
    case 'crack': { sound.play('crack'); const b = game.box(e.id); effects.shatter(b.min, b.max, 45); if (!calm) follow.shake(1); break; }
    case 'crumble': sound.play('crumble'); break;
    case 'plate': sound.play('plate'); effects.sparkle([e.at![0] + 1, 2.4, e.at![2] + 1], new Color(0x7fdcff), 30); break;
    case 'icicle': sound.play(e.id); if (e.id === 'smash') effects.shatter([e.at![0] - 0.3, e.at![1], e.at![2] - 0.3], [e.at![0] + 0.3, e.at![1] + 1, e.at![2] + 0.3], 8); break;
    case 'fish': sound.play('fish'); effects.sparkle([e.at[0], e.at[1] + 0.8, e.at[2]], new Color(0xcfeeff), 14, 0.7); break;
    case 'stone': sound.play('stone'); tell(game.level.stones.find((s) => s.id === e.id)!.text, 8); keep(); break;
    case 'heart': sound.play('heart'); effects.sparkle(middle, new Color(HEART_COLORS[e.id]), 70, 1.4); tell(`The ${game.level.hearts.find((h) => h.id === e.id)!.name}. Bring it to the altar in the hall.`); keep(); break;
    case 'place': sound.play('place'); effects.sparkle([e.at[0], e.at[1] + 1.8, e.at[2]], new Color(HEART_COLORS[e.id]), 60); keep(); break;
    case 'checkpoint': keep(); break;
    case 'zone': { const line = game.level.zones.find((z) => z.name === e.id)?.line; if (line && !heard.has(e.id)) { heard.add(e.id); tell(line); } } break;
    case 'death': sound.play('death'); lines.length = 0; lineLeft = 0; tell(DEATHS[e.cause], 1.6); break;
    case 'finale': finish(); break;
  }
}
function keep() { store({ save: game.save() }); }

// ---- The end ----
/** The best time before this run, if there was one. */
let before: Result | undefined;
function finish() {
  before = stored.best?.[game.level.id];
  ending = 0; store({ save: undefined, best: withResult(stored.best, game.level.id, { seconds: game.time, fish: game.fish.size, stones: game.stones.size }) }); lines.length = 0; lineLeft = 0; hud.hidden = true; sound.play('finale');
  mouse.release();
}
function finale(dt: number) {
  const before = ending, passed = (t: number) => before < t && ending >= t;
  ending += dt;
  if (game.level.id === 2) { ashore(passed); return; }
  if (game.level.id === 3) { across(passed); return; }
  const a = game.level.altar!, cam = follow.camera;
  if (ending < 6) {
    const s = 0.4 + ending * 0.22; cam.position.set(a[0] + Math.sin(s) * 6.5, 5.5 + ending * 0.35, a[2] - Math.cos(s) * 6.5); cam.lookAt(a[0], a[1] + 1.4, a[2]);
    if (Math.random() < 0.5) effects.sparkle([a[0], a[1] + 1.8, a[2]], new Color(0xaef0ff), 3, 1.6);
    fade.className = 'white'; fade.style.opacity = String(Math.max(0, (ending - 4.8) / 1.2));
    return;
  }
  if (passed(6)) { game.pos.splice(0, 3, -0.6, 0.56, -61); game.yaw = -1.9; game.zone = 'The Broken Shore'; tell('The sea remembers the cold.', 5); tell('And the little one is still there, waiting on the ice.', 6); }
  const t = ending - 6; world.freeze = Math.min(1, t / 7);
  cam.position.set(-7.5 + t * 0.16, 1.5 + Math.min(t, 20) * 0.045, -68.5 - Math.min(t, 20) * 0.05); cam.lookAt(-1 + t * 0.06, 2.4 + Math.min(1, t / 12) * 1.4, -50);
  fade.style.opacity = String(Math.max(0, 1 - t / 1.6));
  if (passed(20)) over('The sea is frozen again', 'Next level');
}
/** The end of level 2: the two of them on the ice, the dark ship behind them, and the day coming. */
function ashore(passed: (t: number) => boolean) {
  const cam = follow.camera;
  fade.className = 'white';
  if (ending < 1.5) { follow.update(game, shown, 0.016, clock); fade.style.opacity = String(ending / 1.5); return; }
  if (passed(1.5)) { game.pos.splice(0, 3, -2.4, 0.01, -20); game.yaw = -2.6; game.zone = 'The Frozen Sea'; world.placeCub([-0.8, 0, -20.7], -2.2); tell('The ship does not move again that winter.', 5); tell('And the ice holds them both.', 6); }
  const t = ending - 1.5; world.night = 0.82 * (1 - Math.min(1, t / 11));
  cam.position.set(-7.4 + Math.min(t, 24) * 0.12, 1.3 + Math.min(t, 24) * 0.02, -24.5); cam.lookAt(1.2 + Math.min(t, 24) * 0.05, 4.2, -4);
  fade.style.opacity = String(Math.max(0, 1 - t / 1.6));
  if (passed(17)) over('Her cub is free and the ship lies still', 'Next level');
}
/** The end of level 3: the two of them on the far side of the bridge, and the harbour behind them. */
function across(passed: (t: number) => boolean) {
  const cam = follow.camera; fade.className = 'white';
  if (ending < 1.5) { follow.update(game, shown, 0.016, clock); fade.style.opacity = String(ending / 1.5); return; }
  if (passed(1.5)) { game.pos.splice(0, 3, 56.5, 3.77, -94); game.yaw = 0.25; game.zone = 'The Far Shore'; world.placeCub([55.2, 3.76, -95], 0.1); tell('Behind them the harbour wakes, and finds an empty cage.', 5); tell('Ahead lies only snow, and the two of them.', 6); }
  const t = Math.min(ending - 1.5, 24); cam.position.set(55.5 - t * 0.04, 5.5 + t * 0.07, -101); cam.lookAt(55 - t * 0.3, 5.2, -70);
  fade.style.opacity = String(Math.max(0, 1 - (ending - 1.5) / 1.6));
  if (passed(17)) over('The cub is free, and the harbour sleeps on', 'Play from the beginning');
}
function over(line: string, next: string) {
  const { level } = game, record = before && game.time < before.seconds ? `, your best time until now (it was ${minutesOf(before.seconds)})` : '';
  menu.hidden = false; start.textContent = next; start.focus(); labels();
  $('pitch').textContent = `${line}. ${minutesOf(game.time)} minutes${record}, ${game.fish.size} of ${level.fish.length} fish, ${game.stones.size} of ${level.stones.length} memory stones.`;
}

// ---- Every picture ----
const last: V3 = [0, 0, 0], shown: V3 = [0, 0, 0];
let clock = 0, spare = 0, then = 0;
/** Input fed by a test instead of the keys. */
const script: Input[] = [];
let scripted = 0;

function advance(input: Input) {
  last.splice(0, 3, ...game.pos);
  game.step(input);
  for (const e of game.events.splice(0)) happen(e);
}
function frame(now: number) {
  if (failure) return;
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - then) / 1000 || 0.016); then = now;
  if (preparing) return;
  poll(dt);
  if (scripted > 0) { for (let n = 0; n < scripted && script.length; n++) advance(script.shift()!); spare = DT; }
  else if (playing || ending >= 0) {
    const input = playing && ending < 0 ? read(dt) : REST;
    for (spare += dt; spare >= DT; spare -= DT) { advance(input); if (input.roar) { roarClick = false; input.roar = false; } }
  }
  if (playing && scripted === 0 && !debug) ease(dt);
  draw(dt);
}
function draw(dt: number) {
  const live = playing || ending >= 0 || scripted > 0;
  if (live) clock += dt; else if (game.time < 0.5) clock += dt * 0.6;
  const k = spare / DT;
  // After a respawn she is somewhere else at once.
  const far = Math.hypot(game.pos[0] - last[0], game.pos[2] - last[2]) > 2;
  for (const a of [0, 1, 2] as const) shown[a] = far ? game.pos[a] : last[a] + (game.pos[a] - last[a]) * k;
  if (live) {
    bear.update(game, shown, dt);
    const metal = ['steel', 'hull', 'container', 'piston', 'belt', 'hull-part'].includes(game.footing ?? '');
    if (bear.stepped) sound.play(metal ? 'metal' : 'step');
    bear.marks(game, effects, prints, !metal, !['The Engine Room', 'The Shaft'].includes(game.zone), dt);
    if (game.under) effects.bubbles([shown[0] + Math.sin(game.yaw) * 0.9, shown[1] + 1, shown[2] + Math.cos(game.yaw) * 0.9]);
    speak(dt);
  } else bear.update(game, shown, game.time < 0.5 ? dt : 0);
  if (ending >= 0) finale(dt);
  else if (game.time < 0.5 && !live) { const c = follow.camera, s = calm ? 0 : Math.sin(clock * 0.12) * 0.7; if (game.level.id === 1) { c.position.set(-3 + s * 0.6, 1.35, -54.2); c.lookAt(-3.9, 1.9, -61); } else if (game.level.id === 3) { c.position.set(-40.5 + s * 0.5, 2.5, -70.5); c.lookAt(-8, 3.4, -30); } else { c.position.set(2.3 + s * 0.4, 1.1, -59); c.lookAt(2.2, 0.6, -40); } }
  else follow.update(game, shown, live ? dt : 0, clock);
  // In a tight corner the camera would look out from inside her.
  bear.root.visible = ending >= 0 || follow.distance > 1.25;
  const eye = follow.camera.position, zone = game.level.zones.find((z) => z.name === game.zone);
  world.update(live ? dt : 0.016, clock, eye, shown, effects);
  const wet = game.level.water.some((w) => eye.x > w.min[0] && eye.x < w.max[0] && eye.z > w.min[2] && eye.z < w.max[2] && eye.y < w.max[1] && eye.y > w.min[1]) && ending < 0;
  if (wet) { const fog = world.scene.fog as unknown as { color: Color; density: number }; fog.color.set(0x0c4a58); fog.density = 0.085; }
  world.sink(wet);
  if (live && game.level.wind && ['The Deck', 'The Research Ship'].includes(game.zone) && game.blowing() > 0) effects.gale(eye, game.level.wind.push, game.blowing());
  if (live) { effects.snowfall(eye, wet ? 0 : zone?.sky ?? 1, dt); effects.update(dt); }
  sound.place(zone?.sky ?? 1, game.powerOff ? 0 : ({ 'Pump Station Nine': 1, 'The Engine Room': 1.2, 'The Shaft': 0.7, 'The Cargo Hold': 0.5, 'The Bridge': 0.3, 'The Deck': 0.3, 'The Supply Quay': 0.3, 'The Research Ship': 0.4 }[game.zone] ?? 0), wet, Math.abs(game.blowing()) * (['The Deck', 'The Research Ship'].includes(game.zone) ? 1 : 0));
  if (ending < 0) { fade.className = ''; fade.style.opacity = String(game.mode === 'dead' ? Math.min(1, Math.max(0, game.modeTime - 0.45) * 2) : Math.max(0, Number(fade.style.opacity || 0) - dt * 1.8)); }
  show();
  // Her hair follows once everything is in its place, and before its shadow falls.
  const combed = live ? dt : 0.016, plain = stored.low ?? false; bear.comb(combed, plain); world.locks?.update(0, combed, plain); combLocks(renderer, follow.camera, clock, combed, [bear.locks, world.locks]);
  world.shade(follow.camera); if (!stored.low) prints.draw(renderer, clock, shown);
  pipeline.haze = world.haze; pipeline.render(dt, clock); frames++;
}

let shownHint = '';
/** The key of a hint; the others are for E. */
const PAD: Record<string, string> = { roar: 'B', drone: 'B', climb: '↑', jump: 'A', up: 'A', ledge: 'A' };
const KEYS: Record<string, string> = { roar: 'Q', drone: 'Q', climb: 'W', jump: 'Space', up: 'Space', ledge: 'Space' };
function show() {
  $('place').textContent = game.zone; $('objective').textContent = game.objective();
  const way = playing ? guide.show(game, follow.yaw) : null, sign = $('way'); sign.classList.toggle('on', !!way); if (way) { (sign.firstElementChild as HTMLElement).style.transform = `rotate(${way.turn}rad)`; sign.lastElementChild!.textContent = way.text; }
  // Hearts in one level, breakers in the other.
  const { hearts, power } = game.level, prizes: readonly string[] = hearts.length ? hearts.map((h) => h.id) : power.levers;
  [...$('hearts').children].forEach((c, n) => { const id = prizes[n]!; c.className = game.placed.includes(id) || game.levers.has(id) ? 'has placed' : game.carried.includes(id) ? 'has' : ''; (c as HTMLElement).style.setProperty('--c', `#${HEART_COLORS[id]!.toString(16).padStart(6, '0')}`); });
  $('hearts').ariaLabel = `${prizes.filter((id) => game.hearts.includes(id) || game.levers.has(id)).length} of 3 ${hearts.length ? 'ice hearts' : 'breakers'}`;
  $('fish').textContent = `Fish ${game.fish.size} / ${game.level.fish.length}`;
  $('air').classList.toggle('on', game.mode === 'swim' && game.air < 25.5); ($('air').firstElementChild as HTMLElement).style.transform = `scaleX(${game.air / 26})`;
  $('alarm').classList.toggle('on', game.alarm > 0); ($('alarm').firstElementChild as HTMLElement).style.transform = `scaleX(${game.alarm})`;
  const hint = game.hint() ?? (game.level.id === 1 && game.time < 9 && game.time > 0 ? { id: 'jump', text: 'Jump. Hold W to reach the next floe' } : null), box = $('hint');
  box.classList.toggle('on', hint !== null);
  const shownAs = `${hint?.id}${padded}`;
  if (hint && shownAs !== shownHint) { shownHint = shownAs; (box.children[0] as HTMLElement).hidden = hint.id === 'wind'; box.children[0]!.textContent = padded ? PAD[hint.id] ?? 'X' : KEYS[hint.id] ?? 'E'; }
  if (hint) box.children[1]!.textContent = padded ? hint.text.replace('hold W', 'push the stick forward') : hint.text;
}

// ---- Begin ----
labels(); busy(true); ($('development')).hidden = !IS_FJORD;
Promise.all([loadModels((part) => { if (!failure) start.textContent = `Loading ${Math.round(part * 100)}%`; }), opening]).then(async ([loaded]) => {
  if (failure) return;
  models = loaded;
  if (await open(stored.save)) welcome(stored.save ? 'Continue' : 'Start');
  if (debug) Object.assign(window, { lastIce: {
    get game() { return game; }, get world() { return world; }, get bear() { return bear; }, get prints() { return prints; }, follow, script, light: SHARE, get renderer() { return renderer; },
    get graphics() { return { ...describe(graphics), frames, failure, fault }; },
    /** Runs a recorded input at some steps per picture. */
    run(inputs: Input[], perFrame: number) { menu.hidden = true; hud.hidden = false; script.push(...inputs); scripted = perFrame; },
    load(level: number) { return open(undefined, level); },
    end(at: number) { ending = at; },
    stop() { scripted = 0; },
  } });
  requestAnimationFrame(frame);
}).catch((error: unknown) => { console.error(error); if (!failure) start.textContent = 'Could not load. Reload the page'; });
