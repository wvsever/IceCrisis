/// <reference path="../../../tools/assets/development-content-module.d.ts" />
import './trials.ts';
import { Group, MathUtils, PerspectiveCamera, Vector3, type Texture } from 'three';
import { Connection, ticket } from './net/connection.ts';
import { Pilot } from './net/pilot.ts';
import { cleanName, isCode, type FromServer } from './net/protocol.ts';
import { collapsesAt, seaOf, waterAt, type Fall } from './sim/calving.ts';
import { COURSES, courseOf } from './sim/courses.ts';
import { leapAt } from './sim/fish.ts';
import { boostPower, drifts, DT, encode, fallsOf, isFlying, lapOf, LAST_CALL, LAPS, MAX_PLAYERS, newRace, ranking, RATE, slipstream, speedOf, type Race } from './sim/race.ts';
import type { SnowCourse } from './sim/snow-course.ts';
import type { Course } from './sim/track.ts';
import { rivals } from './rivals.ts';
import { Sound } from './sound.ts';
import './style.css';
import { Held } from '../../../arctic-engine/input/held.ts';
import { gamepad } from './pad.ts';
import { LapBook } from './laps.ts';
import { call, get, newHud, ordinal, showLaps, showLoading, showRace, showRoom, text, time as clock } from './ui.ts';
import { AIR } from './view/air.ts';
import { FINE } from '../../../arctic-engine/contracts/layers.ts';
import { BREATH } from './view/breath.ts';
import { comb, FUR, warm } from './view/fur.ts';
import { BoatView, spreadNames } from './view/boat.ts';
import { Fleet } from './view/fleet.ts';
import { Shoal } from './view/fish.ts';
import { loadModels, type Models } from './view/models.ts';
import { LIVE } from './view/live.ts';
import { DROP } from './view/jets.ts';
import { MIRROR } from './view/mirror.ts';
import { LEVELS, Pace } from '../../../arctic-engine/debug/pace.ts';
import { ORDER } from '../../../arctic-engine/gpu/order.ts';
import { withLastPass } from './view/last-pass.ts';
import { prepare } from '../../../arctic-engine/gpu/prepare.ts';
import { IS_WIDE, PAINTED, widen } from './view/far-land.ts';
import { RaceCamera } from './view/race-camera.ts';
import { recovery } from '../../../arctic-engine/gpu/recovery.ts';
import { describe, openGraphics, type Graphics, type Requested } from '../../../arctic-engine/gpu/renderer.ts';
import { settingOf } from './view/settings.ts';
import { CLEAR } from './view/see-through.ts';
import { foamTexture, Spray } from './view/spray.ts';
import type { Racer } from './view/snow/racer.ts';
import type { ScooterView } from './view/snow/scooter.ts';
import type { SnowWorld } from './view/snow/world.ts';
import { KEPT } from '../../../arctic-engine/light/still.ts';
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

const spray = new Spray(), fleet = new Fleet(), sound = new Sound(), camera = new PerspectiveCamera(58, 1, 0.3, 1500), chase = new RaceCamera(camera); camera.layers.enable(FINE); widen(camera);

// ---- The room ----
let connection: Connection | null = null, me = 0, room: Room | null = null, pilot: Pilot | null = null, models: Models | null = null, drawn = false;
/** The race goes on without these: they come later, and may never come. */
let graphics: Graphics | null = null, foam: Texture;
/** A course with everything on it. Those that were built stay, so going back to one takes no time. */
interface Stage { course: Course; world: World | SnowWorld; /** The same world, when it is raced on scooters. */ snow: SnowWorld | null; shoal: Pick<Shoal, 'root' | 'update'> | null; /** Whether the landscape can be drawn without a long wait. */ open: boolean; /** Whether all of it has been drawn. */ drawn: boolean }
const stages = new Map<string, Stage>();
let course: Course = COURSES[0]!, stage: Stage | null = null, frames = 0, failure = '', fault = '', ended = false;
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
    if (fresh) { pilot = new Pilot(courseOf(m.course)!, m.grid.indexOf(me)); for (const v of views.values()) v.wake?.clear(); stages.get(m.course)?.snow?.clear(); lap = 0; book = new LapBook(); newHud(); laps.last = laps.best = 0; laps.record = record(courseOf(m.course)!); showLaps(laps); done = false; shown = 9; watched = -1; chase.cut(); (document.activeElement as HTMLElement | null)?.blur(); }
    if (m.phase === 'lobby') pilot = null;
    if (pilot?.race) book.hear(pilot.race);
    showRoom(m, me, { best: (n) => book.best(n), record }); if (m.phase === 'results' && was !== 'results') get('menu').scrollTop = 0; greeted(); go(courseOf(m.course)!);
  } else if (m.t === 'state') { pilot?.hear(m); if (pilot?.race) book.hear(pilot.race); }
  else note(m.reason === 'full' ? 'This race already has eight players.' : m.reason === 'version' ? 'There is a newer version of the game. Reload this page.' : 'There are too many races right now. Try again later.');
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
get('development').hidden = !IS_WIDE;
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
// And what live water costs.
if (query.has('debug') || captureMode) PAINTED.size = Number(query.get('far')) || 0;
if ((query.has('debug') || captureMode) && query.get('live') === '0') LIVE.on = false;
if ((query.has('debug') || captureMode) && query.get('spray') === '0') spray.on = false;
if ((query.has('debug') || captureMode) && query.get('air') === '0') AIR.on = false;
const furry = !(query.has('debug') || captureMode) || query.get('fur') !== '0';
if (query.has('debug') && query.get('clear') === '0') CLEAR.on = false;
// The last pass or one of its parts: `?debug&picture=0`, and in the same way contact, rays, glare and grade. `apart` gives each part a compute pass with its name.
const testing = query.has('debug') || captureMode, lastPass = withLastPass((part) => testing && query.get(part) === '0', testing && query.has('apart'), testing && query.has('fine'));
if (query.has('debug') || captureMode) for (const [part, what] of [['order', ORDER], ['kept', KEPT], ['together', TOGETHER]] as const) if (query.has(part)) what.on = query.get(part) !== '0';
/**
 * Drawing has stopped, the race has not. A reload brings everything back, and also the boat, as the server keeps it for two seconds.
 * The second time WebGPU is passed over; when WebGL 2 does not last either, the page stays as it is.
 */
const { lost, avoid } = recovery({ key: 'ice-race:graphics', requested, backend: () => graphics?.backend ?? null, stopped(why, reload) {
  if (failure) return;
  failure = why; console.error(`Drawing has stopped. ${why}`);
  // A reload would take the boat away from another tab, or spoil a test picture.
  if (reload && !ended && !captureMode) {
    if (!connection && name.value) store.write('ice-race:name', cleanName(name.value));
    // Joining a race took these off the address.
    if (requested !== 'auto') { const url = new URL(location.href); url.searchParams.set('debug', ''); url.searchParams.set('backend', requested); history.replaceState(null, '', url); }
    return location.reload();
  }
  trouble = 'The graphics card has stopped drawing the race. Reload the page to try again.'; note(''); if (!drawn) quit();
} });
/** Someone who cannot see the race must not keep a place in it, least of all as the host. */
function quit() { join.disabled = true; connection?.close(); }
const opening = openGraphics(get<HTMLCanvasElement>('view'), requested, avoid, lastPass);
opening.catch(() => { /* Handled where it is awaited. */ });

// ---- Keys ----
const held = new Held(), KEYS: Record<string, string> = { KeyW: 'gas', ArrowUp: 'gas', KeyS: 'brake', ArrowDown: 'brake', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'space', KeyE: 'boost', KeyR: 'back' };
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
  sound.start();
  if (e.code === 'KeyM' && !e.repeat) sound.mute(!sound.muted);
  if (e.code === 'Enter' && !e.repeat) skip();
  if (KEYS[e.code]) { held.press(e.code); if (room?.phase === 'race') e.preventDefault(); }
});
let pad = gamepad();
/** Whether this is the host, and only computer bears are still racing. The server asks the same. */
const alone = () => { const race = pilot?.race; return !!race && room?.phase === 'race' && room.host === me && room.grid.some((id) => id < 0) && room.grid.every((id, n) => id < 0 || !!race.boats[n]?.finish || !room!.players.some((p) => p.id === id && p.online)); };
const skip = () => { if (alone()) connection?.send({ t: 'skip' }); };
const down = (what: string) => [...held.codes].some((k) => KEYS[k] === what), gas = () => (down('brake') ? -1 : down('gas') ? 1 : pad.gas), wheel = () => Number(down('right')) - Number(down('left')) || pad.wheel, space = () => down('space') || pad.space;
const keys = () => encode(gas(), wheel(), space(), down('boost') || pad.boost, down('back') || pad.back);

// ---- Drawing ----
const { clamp } = MathUtils, eye = camera.position, focus = new Vector3();
let watched = -1, falls: Fall[] = [], collapses: number[] = [];
let lap = 1, done = false, shown = 9, bigUntil = 0, wrong = 0, calm = 0, taught = false, stuck = 0, book = new LapBook();
/** Each course has its own best lap; the first one keeps the name from before there were more. */
const recordKey = (c: Course) => (c === COURSES[0] ? 'ice-race:lap' : `ice-race:lap:${c.id}`), record = (c: Course) => Number(store.read(recordKey(c))) || 0;
const laps = { last: 0, best: 0, record: 0 };
/** A few words over the race. `kind` is how it looks: see #big in the style sheet. */
const big = (s: string, seconds = 0, kind = '', more = '') => { call(s, kind, more); said = s; bigUntil = seconds ? now + seconds : 0; };
let said = '';

/** The boat to look at: your own, and once you have finished, the first one that is still racing. */
function watchedBoat(race: Race, mine: number) {
  const own = race.boats[mine]; if (own && (room?.phase === 'results' || !own.finish || race.tick < own.finish + 4 * RATE)) return mine;
  const racing = ranking(race.boats).find((n) => !race.boats[n]!.finish);
  return racing ?? (mine >= 0 ? mine : 0);
}
/** What someone who watches should know. */
function telling(race: Race, mine: number, watch: number) {
  const ends = alone() ? 'Enter goes to the results.' : '';
  if (watch === mine || room?.phase !== 'race') return ends;
  const who = room.players.find((p) => p.id === room!.grid[watch])?.name ?? (course.rules ? 'a scooter' : 'a boat'), first = Math.min(...race.boats.map((b) => b.finish || Infinity)), left = Math.ceil((first + LAST_CALL - race.tick) / RATE);
  return `${mine < 0 ? 'You are in the next race. ' : ''}Watching ${who}.${left < 60 ? ` The race ends in ${Math.max(0, left)} seconds at the latest.` : ''}${ends && ` ${ends}`}`;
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
    if (is.caught) { if (!stage!.snow) spray.splash(pose.x, pose.z, 3); if (own) { sound.play('fish'); if (!taught) { taught = true; big('Tap space to boost', 1.8, 'hint'); } } }
    if (is.fired && own) sound.play('boost');
    if (stage!.snow) { if (race) stage!.snow.moved(n, v as ScooterView, pose, boat, is, seconds, eye); if (is.landed && own) { sound.play('thud', is.landed); chase.shake(is.landed * 0.3); } return; }
    if (is.landed) { spray.land(pose.x, pose.z, pose.yaw, boat.vx, boat.vz, is.landed); if (own) { sound.play('splash', is.landed); chase.land(is.landed); } }
    if (course.sea && 'churn' in world) world.churn(n, pose.x - Math.sin(pose.yaw) * 2.4, pose.z - Math.cos(pose.yaw) * 2.4, 1.5 + slip * 0.06 + (boat.boost > 0 ? 0.5 : 0), wet ? Math.min(1, speed / 16) * 0.85 : 0);
    if (wet) spray.boat({ x: pose.x, y: v.lift, z: pose.z, yaw: pose.yaw, vx: boat.vx, vz: boat.vz, speed, slip, boost: boat.boost > 0 ? boostPower(boat) : 0 }, seconds, eye);
  });
}

let now = 0, last = performance.now(), due = 0, hudDue = 0;
/** Points drawn for each point of the page. A graphics card that cannot keep up draws fewer, down to 0.6, and more again once it can. */
const pace = new Pace(), full = captureMode ? 1 : Math.min(devicePixelRatio, 1.5), ratio = () => full * Math.min(1, 0.6 / full) ** (pace.level / LEVELS);
function resize() { document.documentElement.style.setProperty('--ui', String(clamp(Math.min(innerWidth / 1280, innerHeight / 720), 0.75, 2))); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (graphics) { graphics.renderer.setPixelRatio(ratio()); graphics.renderer.setSize(innerWidth, innerHeight, false); } }
addEventListener('resize', resize); resize();

function frame(stamp: number) {
  requestAnimationFrame(frame);
  if (capturePaused) return;
  pad = gamepad(); if (pad.gas || pad.space) sound.start(); if (pad.skip) skip();
  const seconds = Math.min(0.25, Math.max(0, (stamp - last) / 1000)); last = stamp; now += seconds;
  // A graphics card that cannot keep up draws fewer pixels.
  if (!captureMode && document.hasFocus() && drawn && seconds && pace.feed(seconds)) resize();

  const racing = !!pilot && room?.phase === 'race', mine = pilot?.mine ?? -1;
  if (pilot) {
    due += seconds;
    for (; due >= DT; due -= DT) {
      for (const b of pilot.tick(keys())) {
        const at = pilot.race!.boats[b.boat]!;
        if (b.power > 1.5) { if (stage?.snow) stage.snow.bump(at, b.power); else spray.splash(at.x, at.z, b.power); }
        if (b.boat === mine && b.power > 1.5 && now - calm > 0.15) { calm = now; sound.play('bump', b.power); chase.shake(b.power * 0.08); }
      }
      const post = pilot.post(); if (post && racing) connection?.send({ t: 'keys', era: room!.era, ...post });
    }
    pilot.settle(seconds);
  }
  const race = pilot?.race ?? null, part = due / DT;
  falls = race ? fallsOf(race, race.tick - 1 + part) : seaOf(course, now * RATE); collapses = race ? collapsesAt(race.great, race.tick - 1 + part) : [];
  spray.level = (x, z) => waterAt(falls, x, z, 9);
  // The ground shakes when ice hits the water near by.
  for (const f of falls) if (f.t > (f.big ? -1.5 : 0) && f.t < (f.big ? 1.5 : 0.12)) chase.shake((f.big && f.t < 0 ? 0.6 : 1.1) - Math.hypot(f.spot.x - camera.position.x, f.spot.z - camera.position.z) / 70);
  if (race && pilot) {
    draw(race, room!.grid, part, seconds);
    const watch = watchedBoat(race, mine), b = race.boats[watch]!, own = race.boats[mine]; if (watch !== watched) { watched = watch; chase.cut(); } const p = pilot.pose(watch, part), speed = speedOf(b);
    const others = race.boats.flatMap((_, n) => { const v = views.get(room!.grid[n]!); if (n === watch && v?.there) v.there.value = 1; return n === watch || !v?.there ? [] : [{ x: v.root.position.x, z: v.root.position.z, yaw: v.root.rotation.y, there: v.there }]; });
    chase.follow({ course, pose: p, boat: b, lift: views.get(room!.grid[watch]!)?.lift ?? 0, others, falls, tick: race.tick - 1 + part, finished: own === b && !!b.finish, results: !racing, snow: stage?.snow ?? null }, seconds); focus.set(p.x + Math.sin(chase.heading) * 14, 0, p.z + Math.cos(chase.heading) * 14);
    const tow = racing && own === b ? slipstream(race, watch) : 0;
    sound.drive(racing && own === b && !b.finish, gas(), speed, course.rules ? isFlying(course, b) : p.y > 0.3, own === b && drifts(course, b, keys()), course.rules ? (course as SnowCourse).snow.ice(b.x, b.z) : null);
    sound.around(racing ? rivals(race.boats, watch, own && !own.finish ? mine : -1, chase.heading) : [], !!course.rules);
    // Wind along the boat in the slipstream of another one.
    if (tow > 0.25) { const s = Math.sin(p.yaw), c = Math.cos(p.yaw); spray.jet({ kind: DROP, count: tow * seconds * 260, x: p.x + s * 5, y: (course.rules ? p.y : spray.level(p.x, p.z)) + 0.7, z: p.z + c * 5, ax: s * 3, az: c * 3, tall: 1.5, ox: -c * 0.3, oz: s * 0.3, apart: 1.75, wide: 0.9, mx: b.vx, mz: b.vz, carry: 0.45, up: 1.6, loose: 0.3, size: 0.02, life: 0.45 }); }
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
    draw(ids.length ? newRace(course, ids.length) : null, ids, 0, seconds); around(now); for (const v of views.values()) if (v.there) v.there.value = 1; focus.copy(camera.position); const p = course.pointAt(-7); focus.set(p.x, 0, p.z); sound.drive(false, 0, 0); sound.around([], !!course.rules);
  }
  spreadNames(views.values(), camera, seconds);
  stage?.shoal?.update(race, part, seconds, camera.position, falls);
  if (bigUntil && now > bigUntil) big('');
  if (!racing && said) big('');
  const menu = !racing; if (get('menu').hidden === menu) { get('menu').hidden = !menu; get('hud').hidden = menu; }
  showLoading(stage?.open || captureMode ? null : course, !!failure);
  spray.update(seconds, camera.position); BREATH.update(now);
  if (!stage || !graphics || failure) return;
  const { world } = stage;
  try {
    world.update(now, camera.position, focus, graphics.canvas.height, falls, collapses, seconds, { tick: race ? race.tick - 1 + part : 0, boats: race?.boats ?? [], ...(race && watched >= 0 ? { own: watched } : {}) });
    if (!stage.open) return;
    const { renderer } = graphics; fleet.gather([...views.values()].flatMap((v) => (v instanceof BoatView ? [v.hull] : [])), camera); inOne(renderer, () => { comb(renderer, camera, now, seconds); world.draw(renderer, camera, [spray.root]); }); frames++;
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
function enterStage(s: Stage) { stage = s; s.world.scene.add(spray.root, BREATH.mesh, fleet.root); BREATH.clear(); spray.enter(graphics!.renderer, s.world.still, graphics!.backend === 'webgpu', s.course); if (note.waits) { note.waits = false; note(''); } }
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
    const props = new Group(), fish = over?.fish(m) ?? new Shoal(to, m, spray); props.add(fish.root); if (!over) props.add(m.floe, m.berg, distant(m), fleet.sample());
    for (const mine of [true, false]) { const v: Racer = over?.racer(m, 'Ice Race', 0, mine) ?? new BoatView(m, foam, 'Ice Race', 0, mine); props.add(v.root); if (v.wake) props.add(v.wake.mesh); }
    warm(g.renderer); await prepare(g.renderer, props, camera, w.scene);
    w.furnish(m, g.renderer); w.scene.add(fish.root); s.shoal = fish; models = m;
  });
  await Promise.all([landscape, furniture]);
}
/** Builds everything there is to see, while the race already runs. */
async function show(loading: Promise<Models | null>) {
  furnishing = loading;
  // Building the landscape holds up the page. Someone who comes back in a race first gets their boat again, as it is kept for only two seconds.
  if (connection) await Promise.race([welcome, new Promise((done) => setTimeout(done, 1500))]);
  const g = graphics = await opening; FUR.on = furry && g.backend === 'webgpu'; void g.lost.then((why) => lost(why)); resize();
  // Before the first picture there is still time for another way to draw.
  g.faults((what) => { fault ||= what; if (!drawn) lost(what, true); });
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
if (query.has('debug')) (window as unknown as { iceRace: unknown }).iceRace = { get pilot() { return pilot; }, get room() { return room; }, get ratio() { return ratio(); }, get renderer() { return graphics?.renderer; }, get graphics() { return { backend: null, requested, reason: '', gpu: '', ...(graphics && describe(graphics)), frames, failure, fault }; }, get course() { return course; }, courses: COURSES, pointAt: (s: number, side = 0) => course.pointAt(s, side), views, camera, falls: () => falls, collapses: () => collapses, leaps: (tick: number) => course.FISH.map((_, n) => leapAt(course, n, tick)) };

/** Fixed-camera, fixed-time evidence from the actual game renderer, with no menus or HUD. */
if (captureMode) {
  (window as unknown as { iceRaceCapture: unknown }).iceRaceCapture = {
    get ready() { return !!stage?.drawn; },
    async capture(position: [number, number, number], target: [number, number, number], fov: number, time: number, collapses: readonly number[] = []) {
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
      world.update(time, camera.position, focus, canvas.height, seaOf(course, time * RATE), collapses, 0, { tick: time * RATE, boats: [] });
      renderer.info.reset(); inOne(renderer, () => world.draw(renderer, camera, [spray.root])); frames++;
      // The picture has to be read in the same task, before the browser clears it.
      const png = canvas.toDataURL('image/png'), { drawCalls: draws, triangles } = renderer.info.render;
      return { png, width: canvas.width, height: canvas.height, backend, requested, reason, gpu, draws, triangles, land: world.land, mirror: MIRROR.on && world.mirror ? { ...world.mirror.cost } : null };
    },
  };
}
