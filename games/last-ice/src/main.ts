import './style.css';
import { ACESFilmicToneMapping, Color, HalfFloatType, PCFShadowMap, Vector2, WebGLRenderer, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { Sound } from './audio';
import { DT, Game, REST, type Event, type Input, type Save } from './sim/game';
import type { V3 } from './sim/solid';
import { loadModels, type Models } from './view/assets';
import { BearView } from './view/bear';
import { Follow } from './view/camera';
import { Effects } from './view/effects';
import { HEART_COLORS, World } from './view/world';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view'), menu = $('menu'), hud = $('hud'), fade = $('fade'), story = $('story'), start = $<HTMLButtonElement>('start'), again = $<HTMLButtonElement>('again');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- What the browser remembers ----
const KEY = 'last-ice-1';
interface Stored { save?: Save; muted?: boolean; low?: boolean }
let stored: Stored = {};
try { stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Stored; } catch { /* Playing works without it. */ }
const store = (change: Stored) => { stored = { ...stored, ...change }; try { localStorage.setItem(KEY, JSON.stringify(stored)); } catch { /* Playing works without it. */ } };

// ---- Drawing ----
let renderer: WebGLRenderer;
try { renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch (error) {
  start.textContent = 'This browser cannot draw 3D';
  $('pitch').textContent = 'Last Ice needs WebGL 2. Turn on hardware acceleration in the browser settings, or try another browser.';
  throw error;
}
renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 0.92;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
const follow = new Follow(), sound = new Sound();
sound.muted = stored.muted ?? false;
let models: Models, game: Game, world: World, bear: BearView, effects: Effects, composer: EffectComposer, bloom: UnrealBloomPass;

function resize() {
  const w = innerWidth, h = innerHeight, ratio = Math.min(devicePixelRatio, stored.low ? 1 : 1.75) * (stored.low ? 0.8 : 1);
  renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
  follow.camera.aspect = w / h; follow.camera.updateProjectionMatrix();
  composer?.setPixelRatio(ratio); composer?.setSize(w, h); effects?.resize(h * ratio * 0.95);
}
addEventListener('resize', resize);

function build(save?: Save) {
  world?.scene.traverse((o) => { const g = (o as unknown as { geometry?: { dispose(): void } }).geometry; g?.dispose(); });
  composer?.dispose();
  game = new Game(save);
  world = new World(game, models, renderer);
  effects = new Effects(world.ice); world.scene.add(effects.group);
  bear ??= new BearView(models.bear.scene, models.bear.animations);
  world.scene.add(bear.root);
  const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: stored.low ? 0 : 4 });
  composer = new EffectComposer(renderer, target);
  bloom = new UnrealBloomPass(new Vector2(4, 4), 0.3, 0.5, 1.05); bloom.enabled = !stored.low;
  composer.addPass(new RenderPass(world.scene, follow.camera)); composer.addPass(bloom); composer.addPass(new OutputPass());
  resize();
  follow.behind(game.yaw); last.splice(0, 3, ...game.pos);
}

// ---- Buttons ----
const down = new Set<string>();
let roarClick = false, playing = false, ending = -1;
const wants = (...codes: string[]) => codes.some((c) => down.has(c));
addEventListener('keydown', (e) => {
  if (!playing) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { pause(); return; }
  if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
  if (e.code === 'KeyM' && !e.repeat) mute();
  down.add(e.code);
});
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => { down.clear(); pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
let dragging = false, lockedOnce = false;
const lock = () => { if (document.pointerLockElement !== canvas) try { void Promise.resolve(canvas.requestPointerLock()).catch(() => {}); } catch { /* Dragging works too. */ } };
canvas.addEventListener('pointerdown', () => {
  if (!playing) return;
  if (document.pointerLockElement === canvas) roarClick = true; else { dragging = true; lock(); }
});
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointermove', (e) => { if (playing && (dragging || document.pointerLockElement === canvas)) follow.look(e.movementX * 0.0024, e.movementY * 0.0021); });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (playing) follow.look(e.deltaX * 0.003, e.deltaY * 0.0015); }, { passive: false });
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement === canvas) lockedOnce = true; else if (lockedOnce && playing) pause(); });

function read(seconds: number): Input {
  const right = +wants('KeyD') - +wants('KeyA'), ahead = +wants('KeyW', 'ArrowUp') - +wants('KeyS', 'ArrowDown');
  const spin = +wants('ArrowRight') - +wants('ArrowLeft');
  if (spin) follow.look(spin * seconds * 2.3, 0);
  const input = { ...follow.steer(right, ahead), jump: wants('Space'), act: wants('KeyE'), roar: wants('KeyQ') || roarClick };
  if (wants('ShiftLeft', 'ShiftRight')) { input.x *= 0.35; input.z *= 0.35; }
  return input;
}

// ---- Menu ----
function pause() {
  if (!playing || ending >= 0) return;
  playing = false; down.clear(); menu.hidden = false; hud.hidden = true; story.classList.remove('on');
  start.textContent = 'Continue'; again.hidden = false; again.textContent = 'New game'; $('pitch').textContent = game.objective() || 'Paused';
  sound.pause(true);
  if (document.pointerLockElement) document.exitPointerLock();
  start.focus();
}
function play() {
  menu.hidden = true; hud.hidden = false; playing = true; lockedOnce = false; down.clear();
  sound.start(); lock(); canvas.focus();
  if (game.time < 0.5) { tell('Stay on the ice, little one. I will bring the cold back.', 5); }
}
start.addEventListener('click', () => { if (ending >= 0) { ending = -1; build(); hud.hidden = false; } play(); });
let sure = false;
again.addEventListener('click', () => {
  if (!sure && stored.save) { sure = true; again.textContent = 'Erase progress and start over?'; return; }
  sure = false; store({ save: undefined }); build(); play();
});
function mute() { sound.mute(!sound.muted); store({ muted: sound.muted }); labels(); }
function labels() { $('sound').textContent = sound.muted ? 'Sound off' : 'Sound on'; $('quality').textContent = stored.low ? 'Low graphics' : 'High graphics'; }
$('sound').addEventListener('click', mute);
$('quality').addEventListener('click', () => { store({ low: !stored.low }); labels(); if (composer) { composer.renderTarget1.samples = composer.renderTarget2.samples = stored.low ? 0 : 4; composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); bloom.enabled = !stored.low; resize(); } });

// ---- Words on the screen ----
const lines: { text: string; seconds: number }[] = [];
let lineLeft = 0;
function tell(text: string, seconds = 4.5) { lines.push({ text, seconds }); }
function speak(dt: number) {
  lineLeft -= dt;
  if (lineLeft < 0.6) story.classList.remove('on');
  if (lineLeft <= 0 && lines.length) { const next = lines.shift()!; story.textContent = next.text; lineLeft = next.seconds + 0.6; story.classList.add('on'); }
}
const ZONES: Record<string, string> = {
  'The Frozen Hall': 'The old hall. Three hearts of ice once kept the sea frozen from here.',
  'Hall of Weights': 'Blocks as heavy as a walrus. Something on the ledge above.',
  'The Drowned Passage': 'Meltwater. It was a dry path when her mother walked it.',
  'Pump Station Nine': 'Here is the heat. Stay out of the lights.',
};
const HEARTS: Record<string, string> = { 'heart-weights': 'The Heart of Stillness', 'heart-water': 'The Heart of Tides', 'heart-station': 'The Heart of Winter' };
const DEATHS = { air: 'Out of air', steam: 'Scalded', drone: 'Darted by a drone', ice: 'Struck by ice', fall: 'The current pulls her back' };
const heard = new Set<string>();

function happen(e: Event) {
  const p = game.pos, middle: V3 = [p[0], p[1] + 0.7, p[2]];
  switch (e.type) {
    case 'jump': sound.play('jump'); effects.puff(p, 8); break;
    case 'land': sound.play('land'); effects.puff(p, 16, 1.3); bear.land(); break;
    case 'grab': case 'climb': case 'push': case 'surface': case 'gate': case 'spotted': sound.play(e.type); if (e.type === 'gate' && !calm) follow.shake(1.2); break;
    case 'splash': sound.play('splash'); effects.splash([p[0], p[1] + 0.8, p[2]]); break;
    case 'roar': sound.play('roar'); effects.roar(p); if (!calm) follow.shake(0.9); break;
    case 'stun': sound.play('stun'); break;
    case 'lever': sound.play('lever'); if (e.id !== 'lever-cage') effects.steam([e.at![0], e.at![1] + 1, e.at![2]], 0.5); break;
    case 'powerdown': sound.play('powerdown'); tell('The pumps fall silent. The cage around the heart is open.'); if (!calm) follow.shake(1.5); break;
    case 'crack': { sound.play('crack'); const b = game.box(e.id); effects.shatter(b.min, b.max, 45); if (!calm) follow.shake(1); break; }
    case 'crumble': sound.play('crumble'); break;
    case 'plate': sound.play('plate'); effects.sparkle([e.at![0] + 1, 2.4, e.at![2] + 1], new Color(0x7fdcff), 30); break;
    case 'icicle': sound.play(e.id); if (e.id === 'smash') effects.shatter([e.at![0] - 0.3, e.at![1], e.at![2] - 0.3], [e.at![0] + 0.3, e.at![1] + 1, e.at![2] + 0.3], 8); break;
    case 'fish': sound.play('fish'); effects.sparkle([e.at[0], e.at[1] + 0.8, e.at[2]], new Color(0xcfeeff), 14, 0.7); break;
    case 'stone': sound.play('stone'); tell(game.level.stones.find((s) => s.id === e.id)!.text, 8); keep(); break;
    case 'heart': sound.play('heart'); effects.sparkle(middle, new Color(HEART_COLORS[e.id]), 70, 1.4); tell(`${HEARTS[e.id]}. Bring it to the altar in the hall.`); keep(); break;
    case 'place': sound.play('place'); effects.sparkle([e.at[0], e.at[1] + 1.8, e.at[2]], new Color(HEART_COLORS[e.id]), 60); keep(); break;
    case 'checkpoint': keep(); break;
    case 'zone': if (ZONES[e.id] && !heard.has(e.id)) { heard.add(e.id); tell(ZONES[e.id]!); } break;
    case 'death': sound.play('death'); lines.length = 0; lineLeft = 0; tell(DEATHS[e.cause], 1.6); break;
    case 'finale': finish(); break;
  }
}
function keep() { store({ save: game.save() }); }

// ---- The end ----
function finish() {
  ending = 0; store({ save: undefined }); lines.length = 0; lineLeft = 0; hud.hidden = true; sound.play('finale');
  if (document.pointerLockElement) document.exitPointerLock();
}
function finale(dt: number) {
  const before = ending, passed = (t: number) => before < t && ending >= t;
  ending += dt;
  const a = game.level.altar, cam = follow.camera;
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
  if (passed(20)) {
    menu.hidden = false; start.textContent = 'Play again'; again.hidden = true; start.focus();
    const minutes = Math.max(1, Math.round(game.time / 60));
    $('pitch').textContent = `The sea is frozen again. ${minutes} minute${minutes > 1 ? 's' : ''}, ${game.fish.size} of ${game.level.fish.length} fish, ${game.stones.size} of ${game.level.stones.length} memory stones.`;
  }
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
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - then) / 1000 || 0.016); then = now;
  if (scripted > 0) { for (let n = 0; n < scripted && script.length; n++) advance(script.shift()!); spare = DT; }
  else if (playing || ending >= 0) {
    const input = playing && ending < 0 ? read(dt) : REST;
    for (spare += dt; spare >= DT; spare -= DT) { advance(input); if (input.roar) { roarClick = false; input.roar = false; } }
  }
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
    if (bear.stepped) { const metal = game.pos[1] > 7 && Math.abs(game.pos[0] - 16) < 3.5 && game.pos[2] > 45; sound.play(metal ? 'metal' : 'step'); if (!metal) effects.puff(shown, 2, 0.6); }
    if (game.under) effects.bubbles([shown[0] + Math.sin(game.yaw) * 0.9, shown[1] + 1, shown[2] + Math.cos(game.yaw) * 0.9]);
    speak(dt);
  } else bear.update(game, shown, game.time < 0.5 ? dt : 0);
  if (ending >= 0) finale(dt);
  else if (game.time < 0.5 && !live) { const c = follow.camera, s = calm ? 0 : Math.sin(clock * 0.12) * 0.7; c.position.set(-3 + s * 0.6, 1.35, -54.2); c.lookAt(-3.9, 1.9, -61); }
  else follow.update(game, shown, live ? dt : 0, clock);
  const eye = follow.camera.position, zone = game.level.zones.find((z) => z.name === game.zone);
  world.update(live ? dt : 0.016, clock, eye, shown, effects);
  const wet = game.level.water.some((w) => eye.x > w.min[0] && eye.x < w.max[0] && eye.z > w.min[2] && eye.z < w.max[2] && eye.y < w.max[1] && eye.y > w.min[1]) && ending < 0;
  if (wet) { const fog = world.scene.fog as unknown as { color: Color; density: number }; fog.color.set(0x0c4a58); fog.density = 0.085; }
  effects.light = 0.3 + 0.7 * world.light;
  if (live) { effects.snowfall(eye, wet ? 0 : zone?.sky ?? 1, dt); effects.update(dt); }
  sound.place(zone?.sky ?? 1, game.zone === 'Pump Station Nine' && !game.stationOff ? 1 : 0, wet);
  if (ending < 0) { fade.className = ''; fade.style.opacity = String(game.mode === 'dead' ? Math.min(1, Math.max(0, game.modeTime - 0.45) * 2) : Math.max(0, Number(fade.style.opacity || 0) - dt * 1.8)); }
  show();
  composer.render(dt);
}

let shownHint = '';
function show() {
  $('place').textContent = game.zone; $('objective').textContent = game.objective();
  [...$('hearts').children].forEach((c, n) => { const id = game.level.hearts[n]!.id; c.className = game.placed.includes(id) ? 'has placed' : game.carried.includes(id) ? 'has' : ''; (c as HTMLElement).style.setProperty('--c', `#${HEART_COLORS[id]!.toString(16).padStart(6, '0')}`); });
  $('hearts').ariaLabel = `${game.hearts.length} of 3 ice hearts`;
  $('fish').textContent = `Fish ${game.fish.size} / ${game.level.fish.length}`;
  $('air').classList.toggle('on', game.mode === 'swim' && game.air < 25.5); ($('air').firstElementChild as HTMLElement).style.transform = `scaleX(${game.air / 26})`;
  $('alarm').classList.toggle('on', game.alarm > 0); ($('alarm').firstElementChild as HTMLElement).style.transform = `scaleX(${game.alarm})`;
  const hint = game.hint() ?? (game.time < 9 && game.time > 0 ? { id: 'jump', text: 'Jump. Hold W to grab the ledge ahead' } : null), box = $('hint');
  box.classList.toggle('on', hint !== null);
  if (hint && hint.id !== shownHint) { shownHint = hint.id; box.children[0]!.textContent = hint.id === 'roar' ? 'Q' : hint.id === 'climb' ? 'W' : hint.id === 'jump' ? 'Space' : 'E'; }
  if (hint) box.children[1]!.textContent = hint.text;
}

// ---- Begin ----
labels();
loadModels((part) => { start.textContent = `Loading ${Math.round(part * 100)}%`; }).then((loaded) => {
  models = loaded;
  build(stored.save);
  start.disabled = false; start.textContent = stored.save ? 'Continue' : 'Start'; again.hidden = !stored.save; start.focus();
  if (location.search.includes('debug')) Object.assign(window, { lastIce: {
    get game() { return game; }, get world() { return world; }, follow, renderer, script,
    /** Runs a recorded input at some steps per picture. */
    run(inputs: Input[], perFrame: number) { menu.hidden = true; hud.hidden = false; script.push(...inputs); scripted = perFrame; },
    end(at: number) { ending = at; },
    stop() { scripted = 0; },
  } });
  requestAnimationFrame(frame);
}).catch((error: unknown) => { console.error(error); start.textContent = 'Could not load. Reload the page'; });
