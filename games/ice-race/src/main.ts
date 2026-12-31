import './trials.ts';
import { Group, MathUtils, PerspectiveCamera, Vector3, type Texture } from 'three';
import { Connection, ticket } from './net/connection.ts';
import { Pilot, type Pose } from './net/pilot.ts';
import { cleanName, isCode, type FromServer } from './net/protocol.ts';
import { collapsesAt, seaOf, swell, type Fall } from './sim/calving.ts';
import { COURSES, courseOf } from './sim/courses.ts';
import { leapAt } from './sim/fish.ts';
import { boostPower, drifts, DT, encode, fallsOf, isFlying, lapOf, LAST_CALL, LAPS, MAX_PLAYERS, newRace, ranking, RATE, slipstream, speedOf, type Race } from './sim/race.ts';
import type { SnowCourse } from './sim/snow-course.ts';
import type { Course } from './sim/track.ts';
import { Sound } from './sound.ts';
import './style.css';
import { gamepad } from './pad.ts';
import { LapBook } from './laps.ts';
import { call, get, newHud, ordinal, showLaps, showLoading, showRace, showRoom, text, time as clock } from './ui.ts';
import { BoatView, spreadNames } from './view/boat.ts';
import { Shoal } from './view/fish.ts';
import { loadModels, type Models } from './view/models.ts';
import { MIRROR } from './view/mirror.ts';
import { ORDER } from './view/order.ts';
import { PICTURE } from './view/picture.ts';
import { prepare } from './view/prepare.ts';
import { openGraphics, type Graphics, type Requested } from './view/renderer.ts';
import { settingOf } from './view/settings.ts';
import { foamTexture, Spray } from './view/spray.ts';
import type { Racer } from './view/snow/racer.ts';
import type { ScooterView } from './view/snow/scooter.ts';
import type { SnowWorld } from './view/snow/world.ts';
import { KEPT } from './view/still.ts';
import { inOne, TOGETHER } from './view/together.ts';
import { distant, World } from './view/world.ts';

type Room = Extract<FromServer, { t: 'room' }>;
/** What is wrong with the graphics. It stays on the page, whatever else there is to say. */
let trouble = '';
/** `seen`: the loading picture already says this, so it is only for those who listen to the page. */
const note = Object.assign((s: string, seen = false) => { get('note').textContent = trouble || s; get('note').classList.toggle('unseen', seen && !trouble); }, { /** It says that a course is loading. */ waits: false }), query = new URLSearchParams(location.search);
// Local-only, opt-in scenery capture. Never enables controls on a hosted game.
const captureMode = query.get('capture') === '1' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
let capturePaused = false;
const store = { read: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, write: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* The name is then asked again. */ } } };

const spray = new Spray(), sound = new Sound(), camera = new PerspectiveCamera(58, 1, 0.3, 1500);

// ---- The room ----
let connection: Connection | null = null, me = 0, room: Room | null = null, pilot: Pilot | null = null, models: Models | null = null, drawn = false;
/** The race goes on without these: they come later, and may never come. */
let graphics: Graphics | null = null, foam: Texture;
/** A course with everything on it. Those that were built stay, so going back to one takes no time. */
interface Stage { course: Course; world: World | SnowWorld; /** The same world, when it is raced on scooters. */ snow: SnowWorld | null; shoal: Pick<Shoal, 'root' | 'update'> | null; /** Whether the landscape can be drawn without a long wait. */ open: boolean; /** Whether all of it has been drawn. */ drawn: boolean }
const stages = new Map<string, Stage>();
let course: Course = COURSES[0]!, stage: Stage | null = null, frames = 0, failure = '', fault = '', leaving = false, missed: [string, boolean] | null = null, ended = false;
const views = new Map<number, Racer>(), looks = new Map<number, string>();

let greeted = () => {};
/** The server has given this player a place in a room. */
const welcome = new Promise<void>((done) => { greeted = done; });
function hear(m: FromServer) {
  if (m.t === 'you') {
    me = m.id; pilot = null; room = null;
    const url = new URL(location.href); url.search = `?race=${m.race}`; history.replaceState(null, '', url);
    // Others cannot use "localhost", so the link has this computer's own address.
    const links = m.addresses.length ? m.addresses.map((a) => { const u = new URL(url); u.hostname = a; return u.href; }) : [url.href];
    get<HTMLInputElement>('link').value = links[0]!;
    get('other').textContent = links.length > 1 ? `If that link does not open for them, try ${links.slice(1).join(' or ')}` : '';
    get('enter').hidden = true; get('lobby').hidden = false;
    ready();
  } else if (m.t === 'room') {
    const fresh = m.phase === 'race' && room?.phase !== 'race', was = room?.phase;
    room = m;
    if (fresh) { pilot = new Pilot(courseOf(m.course)!, m.grid.indexOf(me)); for (const v of views.values()) v.wake?.clear(); stages.get(m.course)?.snow?.clear(); lap = 0; book = new LapBook(); newHud(); laps.last = laps.best = 0; laps.record = record(courseOf(m.course)!); showLaps(laps); done = false; shown = 9; watched = -1; camera.userData.fresh = true; (document.activeElement as HTMLElement | null)?.blur(); }
    if (m.phase === 'lobby') pilot = null;
    if (pilot?.race) book.hear(pilot.race);
    showRoom(m, me, { best: (n) => book.best(n), record }); if (m.phase === 'results' && was !== 'results') get('menu').scrollTop = 0; greeted(); go(courseOf(m.course)!);
  } else if (m.t === 'state') { pilot?.hear(m); if (pilot?.race) book.hear(pilot.race); }
  else note(m.reason === 'full' ? 'This race already has eight players.' : 'There are too many races right now. Try again later.');
}
function status(s: 'open' | 'lost' | 'elsewhere' | 'refused') {
  ended = s === 'elsewhere' || s === 'refused';
  if (s === 'open') note('');
  else if (s === 'lost') note(room ? 'Connection lost. Trying to get back to your boat.' : 'The race server does not answer. Trying again.');
  else if (s === 'elsewhere') note('This race is open in another tab. Reload this page to play here.');
}
/** Tells the server which courses are loaded and have been drawn. */
function ready() { if (me) for (const s of stages.values()) if (s.drawn) connection?.send({ t: 'ready', course: s.course.id }); }

const code = isCode(query.get('race')?.toUpperCase()) ? query.get('race')!.toUpperCase() : null, name = get<HTMLInputElement>('name'), join = get<HTMLButtonElement>('join');
name.value = store.read('ice-race:name') ?? '';
if (code) { join.textContent = 'Join race'; get('pitch').textContent = 'You are invited to a race: polar bears, race boats, three laps through the pack ice.'; }
const enter = () => { if (connection) return; const n = cleanName(name.value); store.write('ice-race:name', n); join.disabled = true; connection = new Connection(code, n, hear, status); };
get('enter').addEventListener('submit', (e) => { e.preventDefault(); sound.start(); enter(); });
if (code && ticket(code)) enter(); else name.focus();
for (const [id, step] of [['fewer', -1], ['more', 1]] as const) get(id).addEventListener('click', () => { if (room) connection?.send({ t: 'computers', count: Math.max(0, Math.min(MAX_PLAYERS - 1, room.computers + step)) }); });
get<HTMLInputElement>('volume').value = store.read('ice-race:volume') ?? '80';
const loud = () => { const v = get<HTMLInputElement>('volume').value; store.write('ice-race:volume', v); sound.level = Number(v) / 100; };
get('volume').addEventListener('input', () => { sound.start(); loud(); }); loud();
get('courses').addEventListener('click', (e) => { const id = (e.target as HTMLElement).closest('button')?.dataset.course; if (id) connection?.send({ t: 'course', course: id }); });
get('start').addEventListener('click', () => { sound.start(); connection?.send({ t: 'start' }); });
get('copy').addEventListener('click', async () => {
  const link = get<HTMLInputElement>('link'), button = get('copy');
  // Browsers only have a clipboard on https and localhost.
  try { await navigator.clipboard.writeText(link.value); } catch { link.select(); if (!document.execCommand('copy')) return; }
  button.textContent = 'Copied'; setTimeout(() => { button.textContent = 'Copy link'; }, 1800);
});

// ---- Graphics ----
// Only for tests: players always get the best that their computer has.
const wish = query.get('backend'), requested: Requested = (query.has('debug') || captureMode) && (wish === 'webgpu' || wish === 'webgl2') ? wish : 'auto';
// To measure what the mirror image in the water costs.
if ((query.has('debug') || captureMode) && query.get('mirror') === '0') MIRROR.on = false;
if (query.has('debug') || captureMode) for (const part of Object.keys(PICTURE) as (keyof typeof PICTURE)[]) if (query.get(part) === '0') PICTURE[part] = false;
if (query.has('debug') || captureMode) for (const [part, what] of [['order', ORDER], ['kept', KEPT], ['together', TOGETHER]] as const) if (query.has(part)) what.on = query.get(part) !== '0';
const LOSSES = 'ice-race:graphics', MEMORY = 10 * 60_000;
/** When the graphics card was lost in this tab, as far as that still matters. */
function losses(): number[] { try { const v = JSON.parse(sessionStorage.getItem(LOSSES) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((t) => typeof t === 'number' && Date.now() - t < MEMORY) : []; } catch { return []; } }
/**
 * Drawing has stopped, the race has not. A reload brings everything back, and also the boat, as the server keeps it for two seconds.
 * The second time WebGPU is passed over; when WebGL 2 does not last either, the page stays as it is. `again`: a new attempt would go wrong in the same way.
 */
function lost(why: string, again = false) {
  if (failure) return;
  if (leaving) { missed ??= [why, again]; return; }
  failure = why; console.error(`Drawing has stopped. ${why}`);
  const before = losses(), all = [...before, ...Array<number>(again ? 2 : 1).fill(Date.now())];
  try { sessionStorage.setItem(LOSSES, JSON.stringify(all)); } catch { /* Then it cannot count, and must not reload. */ }
  const counted = losses().length === all.length, other = requested === 'auto' && graphics?.backend === 'webgpu', hopeless = !other && (all.length > 2 || (all.length > 1 && (requested === 'webgpu' || again)));
  // A reload would take the boat away from another tab, or spoil a test picture.
  if (counted && !hopeless && !ended && !captureMode) {
    if (!connection && name.value) store.write('ice-race:name', cleanName(name.value));
    // Joining a race took these off the address.
    if (requested !== 'auto') { const url = new URL(location.href); url.searchParams.set('debug', ''); url.searchParams.set('backend', requested); history.replaceState(null, '', url); }
    return location.reload();
  }
  trouble = 'The graphics card has stopped drawing the race. Reload the page to try again.'; note(''); if (!drawn) quit();
}
/** Someone who cannot see the race must not keep a place in it, least of all as the host. */
function quit() { join.disabled = true; connection?.close(); }
// A page that closes also loses its graphics card.
addEventListener('pagehide', () => { leaving = true; }); addEventListener('pageshow', () => { leaving = false; if (missed) lost(...missed); });
const opening = openGraphics(get<HTMLCanvasElement>('view'), requested, losses().length > 1 ? 'repeated-loss' : '');
opening.catch(() => { /* Handled where it is awaited. */ });

// ---- Keys ----
const held = new Set<string>(), KEYS: Record<string, string> = { KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'space', KeyE: 'boost', KeyR: 'back' };
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
  sound.start();
  if (e.code === 'KeyM' && !e.repeat) sound.mute(!sound.muted);
  if (KEYS[e.code]) { held.add(e.code); if (room?.phase === 'race') e.preventDefault(); }
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
let pad = gamepad();
const down = (what: string) => [...held].some((k) => KEYS[k] === what), gas = () => (down('brake') ? -1 : down('gas') ? 1 : pad.gas), wheel = () => Number(down('right')) - Number(down('left')) || pad.wheel, space = () => down('space') || pad.space;
const keys = () => encode(gas(), wheel(), space(), down('boost') || pad.boost, down('back') || pad.back);

// ---- Drawing ----
const { damp, clamp } = MathUtils, eye = new Vector3(), aim = new Vector3(), focus = new Vector3();
let watched = -1, falls: Fall[] = [], collapses: number[] = [], heave = 0;
let heading = 0, lap = 1, done = false, shown = 9, bigUntil = 0, wrong = 0, shake = 0, calm = 0, taught = false, soar = 0, stuck = 0, book = new LapBook();
/** Each course has its own best lap; the first one keeps the name from before there were more. */
const recordKey = (c: Course) => (c === COURSES[0] ? 'ice-race:lap' : `ice-race:lap:${c.id}`), record = (c: Course) => Number(store.read(recordKey(c))) || 0;
const laps = { last: 0, best: 0, record: 0 };
/** A few words over the race. `kind` is how it looks: see #big in the style sheet. */
const big = (s: string, seconds = 0, kind = '', more = '') => { call(s, kind, more); said = s; bigUntil = seconds ? now + seconds : 0; };
let said = '';

function follow(p: Pose, slip: number, speed: number, boost: number, seconds: number) {
  const jumped = !!camera.userData.fresh; if (jumped) { heading = p.yaw; camera.userData.fresh = false; }
  // In a drift it looks more along the way the boat goes than along the boat.
  const to = p.yaw - slip * 0.6 - heading; heading += Math.atan2(Math.sin(to), Math.cos(to)) * (1 - Math.exp(-5.5 * seconds));
  shake = Math.max(0, shake - seconds * 1.6);
  const fov = damp(camera.fov, 58 + clamp(speed / 30, 0, 1) * 13 + boost * 12, 4, seconds); if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  if (stage?.snow) { stage.snow.chase(camera, p, heading, speed, seconds, jumped, aim.set(Math.sin(now * 47) * shake * 0.12, Math.sin(now * 61) * shake * 0.12, 0)); eye.copy(camera.position); return; }
  const s = Math.sin(heading), c = Math.cos(heading), back = 7.4 + speed * 0.045;
  // The camera goes up and down with the boat, and never into a wave.
  heave = damp(heave, Math.max(-0.4, (views.get(room!.grid[watched]!)?.lift ?? 0) * 0.8), 6, seconds);
  soar = damp(soar, p.y * 0.8, 7, seconds);
  const x = p.x - s * back, z = p.z - c * back; eye.set(x, Math.max(3.5 + heave + soar, swell(falls, x, z, 9).h + 1.6), z); aim.set(p.x + s * 5, 1.15 + heave + soar, p.z + c * 5);
  eye.y += Math.sin(now * 61) * shake * 0.12; eye.x += Math.sin(now * 47) * shake * 0.12;
  camera.position.copy(eye); camera.lookAt(aim);
}
/** The boat to look at: your own, and once you have finished, the first one that is still racing. */
function watchedBoat(race: Race, mine: number) {
  const own = race.boats[mine]; if (own && (!own.finish || race.tick < own.finish + 4 * RATE)) return mine;
  const racing = ranking(race.boats).find((n) => !race.boats[n]!.finish);
  return racing ?? (mine >= 0 ? mine : 0);
}
/** What someone who watches should know. */
function telling(race: Race, mine: number, watch: number) {
  if (watch === mine || room?.phase !== 'race') return '';
  const who = room.players.find((p) => p.id === room!.grid[watch])?.name ?? (course.rules ? 'a scooter' : 'a boat'), first = Math.min(...race.boats.map((b) => b.finish || Infinity)), left = Math.ceil((first + LAST_CALL - race.tick) / RATE);
  return `${mine < 0 ? 'You are in the next race. ' : ''}Watching ${who}.${left < 60 ? ` The race ends in ${Math.max(0, left)} seconds at the latest.` : ''}`;
}
function around(time: number) {
  if (stage?.snow) return stage.snow.around(camera, time);
  const { pointAt } = course, p = pointAt(8 + Math.sin(time * 0.05), Math.sin(time * 0.07) * 1.5);
  // The boats lie to the right of the menu.
  camera.position.set(p.x, 2.7 + Math.sin(time * 0.09) * 0.4, p.z); const q = pointAt(-8, 6); camera.lookAt(q.x, 0.4, q.z);
}

function draw(race: Race | null, ids: number[], part: number, seconds: number) {
  const world = stage?.world;
  if (!models || !world) return;
  for (const [id, v] of views) if (!ids.includes(id)) { v.dispose(); views.delete(id); }
  ids.forEach((id, n) => {
    const player = room?.players.find((p) => p.id === id), boat = race!.boats[n];
    if (!boat) return;
    const look = `${player?.name}/${player?.color}`;
    // Someone who has left keeps the look they had.
    if (!views.has(id) || (player && looks.get(id) !== look)) { views.get(id)?.dispose(); const called = player?.name ?? 'Left the race', color = player?.color ?? 5, v: Racer = stage!.snow?.racer(models!, called, color, id === me) ?? new BoatView(models!, foam, called, color, id === me); views.set(id, v); looks.set(id, look); world.scene.add(v.root); if (v.wake) world.scene.add(v.wake.mesh); }
    const pose = pilot?.race ? pilot.pose(n, part) : boat, v = views.get(id)!, speed = speedOf(boat);
    const own = n === (pilot?.mine ?? -1), is = v.update(course, pose, boat, now, seconds, camera.position, falls), slip = Math.abs(boat.vz * Math.sin(pose.yaw) - boat.vx * Math.cos(pose.yaw)), wet = pose.y < 0.3;
    if (is.caught) { if (!stage!.snow) spray.burst(pose.x, pose.z, 6); if (own) { sound.play('fish'); if (!taught) { taught = true; big('Tap space to boost', 1.8, 'hint'); } } }
    if (is.fired && own) sound.play('boost');
    if (stage!.snow) { if (race) stage!.snow.moved(n, v as ScooterView, pose, boat, is, seconds, eye); if (is.landed && own) { sound.play('thud', is.landed); shake = Math.min(1, is.landed * 0.3); } return; }
    if (is.landed) { spray.burst(pose.x, pose.z, 2 + is.landed * 14); if (own) { sound.play('splash', is.landed); shake = Math.max(shake, Math.min(1, (is.landed - 0.3) * 0.5)); } }
    if (course.sea && 'churn' in world) world.churn(n, pose.x - Math.sin(pose.yaw) * 2.4, pose.z - Math.cos(pose.yaw) * 2.4, 1.5 + slip * 0.06 + (boat.boost > 0 ? 0.5 : 0), wet ? Math.min(1, speed / 16) * 0.85 : 0);
    // Drifting throws a sheet of water to the outside.
    if (wet && slip > 6 && eye.distanceTo(v.root.position) < 90) for (let k = 0; k < (slip - 5) * seconds * 22; k++) {
      const s = Math.sin(pose.yaw), c = Math.cos(pose.yaw), out = Math.sign(boat.vz * s - boat.vx * c), along = 0.6 - Math.random() * 3;
      spray.emit(pose.x + s * along - c * out, 0.15, pose.z + c * along + s * out, boat.vx * 0.5 - c * out * slip * 0.5, 1 + Math.random() * slip * 0.28, boat.vz * 0.5 + s * out * slip * 0.5, 0.1 + Math.random() * 0.2, 0.4 + Math.random() * 0.45);
    }
    // A high tail of water behind a boat with a boost.
    if (wet && boat.boost > 0 && speed > 6) for (let k = 0; k < seconds * (50 + 270 * boostPower(boat)); k++) { const s = Math.sin(pose.yaw), c = Math.cos(pose.yaw), out = (Math.random() - 0.5) * 2.4; spray.emit(pose.x - s * 2.7, 0.15, pose.z - c * 2.7, boat.vx * 0.35 + c * out, 2.2 + Math.random() * 3.2, boat.vz * 0.35 - s * out, 0.12 + Math.random() * 0.2, 0.5 + Math.random() * 0.5); }
    if (wet && speed > 6 && eye.distanceTo(v.root.position) < 90) for (let k = 0; k < speed * seconds * 5; k++) {
      const side = Math.random() < 0.5 ? 1 : -1, s = Math.sin(pose.yaw), c = Math.cos(pose.yaw), along = 0.9 - Math.random() * 2.2, out = 1.2 + Math.random() * speed * 0.13;
      spray.emit(pose.x + s * along - c * side * 0.95, 0.15, pose.z + c * along + s * side * 0.95, boat.vx * 0.55 - c * side * out, 0.7 + Math.random() * speed * 0.085, boat.vz * 0.55 + s * side * out, 0.07 + Math.random() * 0.13, 0.35 + Math.random() * 0.4);
    }
  });
}

let now = 0, last = performance.now(), due = 0, hudDue = 0, slow = 0, ratio = captureMode ? 1 : Math.min(devicePixelRatio, 1.5);
function resize() { document.documentElement.style.setProperty('--ui', String(clamp(Math.min(innerWidth / 1280, innerHeight / 720), 0.75, 2))); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (graphics) { graphics.renderer.setPixelRatio(ratio); graphics.renderer.setSize(innerWidth, innerHeight, false); } }
addEventListener('resize', resize); resize();

function frame(stamp: number) {
  requestAnimationFrame(frame);
  if (capturePaused) return;
  pad = gamepad(); if (pad.gas || pad.space) sound.start();
  const seconds = Math.min(0.25, Math.max(0, (stamp - last) / 1000)); last = stamp; now += seconds;
  // A graphics card that cannot keep up draws fewer pixels.
  if (!captureMode && document.hasFocus() && drawn) { slow = seconds > 0.024 ? slow + seconds : Math.max(0, slow - seconds * 2); if (slow > 3 && ratio > 0.6) { ratio = Math.max(0.6, ratio * 0.8); slow = 0; resize(); } }

  const racing = !!pilot && room?.phase === 'race', mine = pilot?.mine ?? -1;
  if (pilot) {
    due += seconds;
    for (; due >= DT; due -= DT) {
      for (const b of pilot.tick(keys())) {
        const at = pilot.race!.boats[b.boat]!;
        if (b.power > 1.5) { if (stage?.snow) stage.snow.bump(at, b.power); else spray.burst(at.x, at.z, b.power); }
        if (b.boat === mine && b.power > 1.5 && now - calm > 0.15) { calm = now; sound.play('bump', b.power); shake = Math.min(1, b.power * 0.08); }
      }
      const post = pilot.post(); if (post && racing) connection?.send({ t: 'keys', era: room!.era, ...post });
    }
    pilot.settle(seconds);
  }
  const race = pilot?.race ?? null, part = due / DT;
  falls = race ? fallsOf(race, race.tick - 1 + part) : seaOf(course, now * RATE); collapses = race ? collapsesAt(race.great, race.tick - 1 + part) : [];
  spray.level = (x, z) => swell(falls, x, z, 9).h;
  // The ground shakes when ice hits the water near by.
  for (const f of falls) if (f.t > (f.big ? -1.5 : 0) && f.t < (f.big ? 1.5 : 0.12)) shake = Math.max(shake, (f.big && f.t < 0 ? 0.6 : 1.1) - Math.hypot(f.spot.x - camera.position.x, f.spot.z - camera.position.z) / 70);
  if (race && pilot) {
    draw(race, room!.grid, part, seconds);
    const watch = watchedBoat(race, mine), b = race.boats[watch]!, own = race.boats[mine]; if (watch !== watched) { watched = watch; camera.userData.fresh = true; } const p = pilot.pose(watch, part), speed = speedOf(b);
    follow(p, speed > 6 && b.vx * Math.sin(p.yaw) + b.vz * Math.cos(p.yaw) > 0 ? Math.atan2(Math.sin(p.yaw - Math.atan2(b.vx, b.vz)), Math.cos(p.yaw - Math.atan2(b.vx, b.vz))) : 0, speed, boostPower(b), seconds); focus.set(p.x + Math.sin(heading) * 14, 0, p.z + Math.cos(heading) * 14);
    const tow = racing && own === b ? slipstream(race, watch) : 0;
    sound.drive(racing && own === b && !b.finish, gas(), speed, course.rules ? isFlying(course, b) : p.y > 0.3, own === b && drifts(course, b, keys()), course.rules ? (course as SnowCourse).snow.ice(b.x, b.z) : null);
    // Wind along the boat in the slipstream of another one.
    if (tow > 0.25) for (let k = 0; k < tow * seconds * 70; k++) { const s = Math.sin(p.yaw), c = Math.cos(p.yaw), out = (Math.random() < 0.5 ? -1 : 1) * (1.3 + Math.random() * 0.9), on = 5 + Math.random() * 3; spray.emit(p.x + s * on - c * out, (course.rules ? p.y : 0) + 0.7 + Math.random() * 1.5, p.z + c * on + s * out, b.vx * 0.45, 1.6, b.vz * 0.45, 0.05 + Math.random() * 0.05, 0.4); }
    hudDue -= seconds; if (hudDue <= 0) { hudDue = 0.08; text(get('watch'), telling(race, mine, watch)); showRace(race, mine, watch, room!.grid.map((id) => room!.players.find((q) => q.id === id))); }
    book.hear(race);
    if (racing) {
      const count = race.tick <= 0 ? Math.ceil(-race.tick / RATE) : 0;
      if (count !== shown) { if (count > 0 && count < 4) sound.play('ready'); if (count === 0 && shown < 5) { sound.play('go'); big('Go', 1, 'start'); } shown = count; }
      if (count > 0) big(count > 3 ? 'Get ready' : String(count), 0, `count-${count}`);
      if (own) {
        const b = own;
        if (b.finish && !done) { done = true; sound.play('finish'); big(`Finished ${ordinal(ranking(race.boats).indexOf(mine) + 1)}`, 5, 'finish', clock(b.finish / RATE)); }
        if (!lap) lap = lapOf(course, b);
        const l = b.finish ? LAPS + 1 : lapOf(course, b);
        if (l > lap) {
          const took = l === lap + 1 ? book.last(mine) : 0, before = laps.best; lap = l; let praise = '';
          if (took > 10) {
            laps.last = took; laps.best = Math.min(before || Infinity, took); if (before && took < before) praise = 'your best lap';
            if (!laps.record || took < laps.record) { if (laps.record) praise = 'a new record'; laps.record = took; store.write(recordKey(course), String(took)); } showLaps(laps, praise);
          }
          if (!b.finish) { sound.play('lap'); big(l === LAPS ? 'Last lap' : `Lap ${l}`, 2.4, `${l === LAPS ? 'last' : 'lap'}${praise ? ' best' : ''}`, took > 10 ? `${clock(took)}${praise && `, ${praise}`}` : ''); }
        }
        const way = course.pointAt(b.progress); wrong = !b.finish && race.tick > 0 && b.vx * way.tx + b.vz * way.tz < -2 && Math.sin(b.yaw) * way.tx + Math.cos(b.yaw) * way.tz < -0.3 ? wrong + seconds : 0;
        stuck = !b.finish && race.tick > 2 * RATE && gas() > 0 && speedOf(b) < 3 ? stuck + seconds : 0;
        if (wrong > 0.8) big('Wrong way', 0.3, 'warn', 'R puts you back'); else if (stuck > 1.5) big('Stuck?', 0.3, 'warn', 'R puts you back');
      }
    }
  } else {
    const ids = room?.players.filter((p) => p.online).map((p) => p.id) ?? [];
    draw(ids.length ? newRace(course, ids.length) : null, ids, 0, seconds); around(now); focus.copy(camera.position); const p = course.pointAt(-7); focus.set(p.x, 0, p.z); sound.drive(false, 0, 0);
  }
  spreadNames(views.values(), camera, seconds);
  stage?.shoal?.update(race, part, seconds, camera.position, falls);
  if (bigUntil && now > bigUntil) big('');
  if (!racing && said) big('');
  const menu = !racing; if (get('menu').hidden === menu) { get('menu').hidden = !menu; get('hud').hidden = menu; }
  showLoading(stage?.open || captureMode ? null : course, !!failure);
  spray.update(seconds);
  if (!stage || !graphics || failure) return;
  const { world } = stage;
  try {
    world.update(now, camera.position, focus, graphics.canvas.height, falls, collapses, seconds);
    if (!stage.open) return;
    const { renderer } = graphics; inOne(renderer, () => world.draw(renderer, camera)); frames++;
  } catch (e) { console.error(e); return lost('The race could not be drawn.', true); }
  if (stage.shoal && !stage.drawn) { stage.drawn = drawn = true; ready(); }
}
requestAnimationFrame(frame);

/** The programs for boats and ice are kept once they are made. */
let furnishing: Promise<Models | null> = Promise.resolve(null), building: Promise<unknown> = Promise.resolve();
/** Goes to a course: at once when it is there, and otherwise as soon as it has been built. */
function go(to: Course) {
  if (to === course && (stage || stages.size === 0)) return;
  course = to; clear(); stage = stages.get(to.id) ?? null;
  if (stage) enterStage(stage); else if (graphics) void build(to);
}
/** The boats belong to one landscape; they are made again in the next. */
function clear() { for (const v of views.values()) v.dispose(); views.clear(); looks.clear(); }
function enterStage(s: Stage) { stage = s; s.world.scene.add(spray.points); if (note.waits) { note.waits = false; note(''); } }
/** One course after the other. Someone who has chosen another one meanwhile does not wait for this one. */
function build(to: Course) {
  note.waits = true; if (room) note(`Loading ${to.name}…`, true);
  return building = building.then(async () => {
    if (course !== to || stages.has(to.id) || failure) return;
    await make(to);
  }).catch(broken);
}
async function make(to: Course) {
  const g = graphics!, snow = to.rules ? await import('./view/snow/world.ts') : null, setting = snow ? null : await settingOf(to);
  // Lets the page show what it is doing, as building holds it up.
  await new Promise((done) => setTimeout(done, 30));
  const over = snow ? await snow.SnowWorld.open(g.renderer, to as SnowCourse) : null, w = over ?? await World.open(g.renderer, setting!, spray, sound), s: Stage = { course: to, world: w, snow: over, shoal: null, open: false, drawn: false };
  foam ??= foamTexture(w.noise); stages.set(to.id, s); if (course === to) enterStage(s);
  const landscape = prepare(g.renderer, w.scene, camera, w.scene).then(() => { s.open = true; }), furniture = furnishing.then(async (m) => {
    if (!m) return;
    // Whether ice gets shadows is part of its program, so here it is as it will stand in the landscape.
    for (const ice of [m.floe, m.berg]) ice.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    // One boat of each kind stays behind the scenes, so the programs for boats are kept.
    const props = new Group(), fish = over?.fish(m) ?? new Shoal(to, m, spray); props.add(fish.root); if (!over) props.add(m.floe, m.berg, distant(m));
    for (const mine of [true, false]) { const v: Racer = over?.racer(m, 'Ice Race', 0, mine) ?? new BoatView(m, foam, 'Ice Race', 0, mine); props.add(v.root); if (v.wake) props.add(v.wake.mesh); }
    await prepare(g.renderer, props, camera, w.scene);
    w.furnish(m); w.scene.add(fish.root); s.shoal = fish; models = m;
  });
  await Promise.all([landscape, furniture]);
}
/** Builds everything there is to see, while the race already runs. */
async function show(loading: Promise<Models | null>) {
  furnishing = loading;
  // Building the landscape holds up the page. Someone who comes back in a race first gets their boat again, as it is kept for only two seconds.
  if (connection) await Promise.race([welcome, new Promise((done) => setTimeout(done, 1500))]);
  const g = graphics = await opening; void g.lost.then((why) => lost(why)); resize();
  // Before the first picture there is still time for another way to draw.
  void g.fault.then((what) => { fault = what; if (!drawn) lost(what, true); });
  await build(course);
}
function broken(e: unknown) {
  if (failure) return; // It went wrong because the graphics card is gone, and that is being dealt with.
  console.error(e);
  if (graphics) return lost('The landscape could not be built.', true);
  failure = e instanceof Error ? e.message : String(e); quit();
  trouble = 'This browser cannot draw the race. Turn on hardware acceleration, or use a current version of Edge, Chrome or Firefox.'; note('');
}
if (captureMode) course = courseOf(query.get('course')) ?? course;
show(loadModels(() => {}).catch((e: unknown) => { console.error(e); note('The bears could not be loaded. Reload the page to try again.'); return null; })).catch(broken);
if (query.has('debug')) (window as unknown as { iceRace: unknown }).iceRace = { get pilot() { return pilot; }, get room() { return room; }, get ratio() { return ratio; }, get renderer() { return graphics?.renderer; }, get graphics() { return { backend: graphics?.backend ?? null, requested, reason: graphics?.reason ?? '', gpu: graphics?.gpu ?? '', frames, failure, fault }; }, get course() { return course; }, courses: COURSES, pointAt: (s: number, side = 0) => course.pointAt(s, side), views, camera, falls: () => falls, collapses: () => collapses, leaps: (tick: number) => course.FISH.map((_, n) => leapAt(course, n, tick)) };

/** Fixed-camera, fixed-time evidence from the actual game renderer, with no menus or HUD. */
if (captureMode) {
  (window as unknown as { iceRaceCapture: unknown }).iceRaceCapture = {
    get ready() { return !!stage?.drawn; },
    async capture(position: [number, number, number], target: [number, number, number], fov: number, time: number) {
      if (failure) throw new Error(failure);
      if (!stage?.drawn || !graphics || connection) throw new Error('Capture requires loaded models and an offline menu scene');
      if (![...position, ...target, fov, time].every(Number.isFinite) || fov < 25 || fov > 100 || time < 0) throw new Error('Invalid capture camera');
      capturePaused = true;
      // The renderer makes shadows once for each frame, so a picture needs a frame of its own.
      for (let n = 0; n < 2; n++) await new Promise(requestAnimationFrame);
      if (failure) throw new Error(failure);
      camera.position.set(...position); camera.lookAt(...target);
      camera.fov = fov; camera.updateProjectionMatrix();
      focus.copy(camera.position).lerp(new Vector3(...target), 0.5);
      const { renderer, canvas, backend, reason, gpu } = graphics, { world } = stage;
      world.update(time, camera.position, focus, canvas.height, seaOf(course, time * RATE), [], 0);
      renderer.info.reset(); inOne(renderer, () => world.draw(renderer, camera)); frames++;
      // The picture has to be read in the same task, before the browser clears it.
      const png = canvas.toDataURL('image/png'), { drawCalls: draws, triangles } = renderer.info.render;
      return { png, width: canvas.width, height: canvas.height, backend, requested, reason, gpu, draws, triangles, mirror: MIRROR.on && world.mirror ? { ...world.mirror.cost } : null };
    },
  };
}
