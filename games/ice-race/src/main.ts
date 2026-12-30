import { ACESFilmicToneMapping, Group, MathUtils, PCFShadowMap, PerspectiveCamera, Vector3, WebGLRenderer } from 'three';
import { Connection, ticket } from './net/connection.ts';
import { Pilot, type Pose } from './net/pilot.ts';
import { cleanName, isCode, type FromServer } from './net/protocol.ts';
import { collapsesAt, fallsAt, swell, type Fall } from './sim/calving.ts';
import { FISH, leapAt } from './sim/fish.ts';
import { boostPower, drifts, DT, encode, lapOf, LAST_CALL, LAPS, MAX_PLAYERS, newRace, ranking, RATE, slipstream, speedOf, type Race } from './sim/race.ts';
import { pointAt } from './sim/track.ts';
import { Sound } from './sound.ts';
import './style.css';
import { gamepad } from './pad.ts';
import { get, ordinal, showLaps, showRace, showRoom, time as clock } from './ui.ts';
import { BoatView, spreadNames } from './view/boat.ts';
import { Shoal } from './view/fish.ts';
import { loadModels, type Models } from './view/models.ts';
import { prepare } from './view/prepare.ts';
import { foamTexture, Spray } from './view/spray.ts';
import { World } from './view/world.ts';

type Room = Extract<FromServer, { t: 'room' }>;
const note = (s: string) => { get('note').textContent = s; }, query = new URLSearchParams(location.search);
// Local-only, opt-in scenery capture. Never enables controls on a hosted game.
const captureMode = query.get('capture') === '1' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
let capturePaused = false;
const store = { read: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, write: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* The name is then asked again. */ } } };

let renderer: WebGLRenderer;
try { renderer = new WebGLRenderer({ canvas: get<HTMLCanvasElement>('view'), antialias: true, powerPreference: 'high-performance' }); }
catch (e) { note('This browser cannot draw the race. Turn on hardware acceleration, or use a current version of Edge, Chrome or Firefox.'); throw e; }
renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95; renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;

const spray = new Spray(), sound = new Sound(), camera = new PerspectiveCamera(58, 1, 0.3, 1500);

// ---- The room ----
let connection: Connection | null = null, me = 0, room: Room | null = null, pilot: Pilot | null = null, shoal: Shoal | null = null, models: Models | null = null, drawn = false;
/** Whether the landscape can be drawn without a long wait. */
let open = false;
const views = new Map<number, BoatView>(), looks = new Map<number, string>();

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
    const fresh = m.phase === 'race' && room?.phase !== 'race';
    room = m;
    if (fresh) { pilot = new Pilot(m.grid.indexOf(me)); for (const v of views.values()) v.wake.clear(); lap = 0; laps.last = laps.best = 0; showLaps(laps); done = false; shown = 9; watched = -1; camera.userData.fresh = true; (document.activeElement as HTMLElement | null)?.blur(); }
    if (m.phase === 'lobby') pilot = null;
    showRoom(m, me); greeted();
  } else if (m.t === 'state') pilot?.hear(m);
  else note(m.reason === 'full' ? 'This race already has eight players.' : 'There are too many races right now. Try again later.');
}
function status(s: 'open' | 'lost' | 'elsewhere' | 'refused') {
  if (s === 'open') note('');
  else if (s === 'lost') note(room ? 'Connection lost. Trying to get back to your boat.' : 'The race server does not answer. Trying again.');
  else if (s === 'elsewhere') note('This race is open in another tab. Reload this page to play here.');
}
/** Tells the server once everything is loaded and has been drawn. */
function ready() { if (drawn && me) connection?.send({ t: 'ready' }); }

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
get('start').addEventListener('click', () => { sound.start(); connection?.send({ t: 'start' }); });
get('copy').addEventListener('click', async () => {
  const link = get<HTMLInputElement>('link'), button = get('copy');
  // Browsers only have a clipboard on https and localhost.
  try { await navigator.clipboard.writeText(link.value); } catch { link.select(); if (!document.execCommand('copy')) return; }
  button.textContent = 'Copied'; setTimeout(() => { button.textContent = 'Copy link'; }, 1800);
});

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
let heading = 0, lap = 1, done = false, shown = 9, bigUntil = 0, wrong = 0, shake = 0, calm = 0, taught = false, soar = 0, stuck = 0, lapFrom = 0;
const laps = { last: 0, best: 0, record: Number(store.read('ice-race:lap')) || 0 };
const big = (s: string, seconds = 0, words = false) => { const e = get('big'); if (e.textContent !== s) e.textContent = s; e.classList.toggle('text', words); bigUntil = seconds ? now + seconds : 0; };

function follow(p: Pose, slip: number, speed: number, boost: number, seconds: number) {
  if (camera.userData.fresh) { heading = p.yaw; camera.userData.fresh = false; }
  // In a drift it looks more along the way the boat goes than along the boat.
  const to = p.yaw - slip * 0.6 - heading; heading += Math.atan2(Math.sin(to), Math.cos(to)) * (1 - Math.exp(-5.5 * seconds));
  const s = Math.sin(heading), c = Math.cos(heading), back = 7.4 + speed * 0.045;
  // The camera goes up and down with the boat, and never into a wave.
  heave = damp(heave, Math.max(-0.4, (views.get(room!.grid[watched]!)?.lift ?? 0) * 0.8), 6, seconds);
  soar = damp(soar, p.y * 0.8, 7, seconds);
  const x = p.x - s * back, z = p.z - c * back; eye.set(x, Math.max(3.5 + heave + soar, swell(falls, x, z, 9).h + 1.6), z); aim.set(p.x + s * 5, 1.15 + heave + soar, p.z + c * 5);
  shake = Math.max(0, shake - seconds * 1.6); eye.y += Math.sin(now * 61) * shake * 0.12; eye.x += Math.sin(now * 47) * shake * 0.12;
  camera.position.copy(eye); camera.lookAt(aim);
  const fov = damp(camera.fov, 58 + clamp(speed / 30, 0, 1) * 13 + boost * 12, 4, seconds); if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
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
  const who = room.players.find((p) => p.id === room!.grid[watch])?.name ?? 'a boat', first = Math.min(...race.boats.map((b) => b.finish || Infinity)), left = Math.ceil((first + LAST_CALL - race.tick) / RATE);
  return `${mine < 0 ? 'You are in the next race. ' : ''}Watching ${who}.${left < 60 ? ` The race ends in ${Math.max(0, left)} seconds at the latest.` : ''}`;
}
function around(time: number) {
  const p = pointAt(8 + Math.sin(time * 0.05), Math.sin(time * 0.07) * 1.5);
  // The boats lie to the right of the menu.
  camera.position.set(p.x, 2.7 + Math.sin(time * 0.09) * 0.4, p.z); const q = pointAt(-8, 6); camera.lookAt(q.x, 0.4, q.z);
}

function draw(race: Race | null, ids: number[], part: number, seconds: number) {
  if (!models) return;
  for (const [id, v] of views) if (!ids.includes(id)) { v.dispose(); views.delete(id); }
  ids.forEach((id, n) => {
    const player = room?.players.find((p) => p.id === id), boat = race!.boats[n];
    if (!boat) return;
    const look = `${player?.name}/${player?.color}`;
    // Someone who has left keeps the look they had.
    if (!views.has(id) || (player && looks.get(id) !== look)) { views.get(id)?.dispose(); const v = new BoatView(models!, foam, player?.name ?? 'Left the race', player?.color ?? 5, id === me); views.set(id, v); looks.set(id, look); world.scene.add(v.root, v.wake.mesh); }
    const pose = pilot?.race ? pilot.pose(n, part) : boat, v = views.get(id)!, speed = speedOf(boat);
    const own = n === (pilot?.mine ?? -1), is = v.update(pose, boat, now, seconds, camera.position, falls), slip = Math.abs(boat.vz * Math.sin(pose.yaw) - boat.vx * Math.cos(pose.yaw)), wet = pose.y < 0.3;
    if (is.caught) { spray.burst(pose.x, pose.z, 6); if (own) { sound.play('fish'); if (!taught) { taught = true; big('Tap space to boost', 1.8, true); } } }
    if (is.fired && own) sound.play('boost');
    if (is.landed) { spray.burst(pose.x, pose.z, 8 + is.landed * 7); if (own) { sound.play('splash', is.landed); shake = Math.min(1, is.landed * 0.35); } }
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

// Building the landscape holds up the page. Someone who comes back in a race first gets their boat again, as it is kept for only two seconds.
if (connection) await Promise.race([welcome, new Promise((done) => setTimeout(done, 1500))]);
const world = new World(renderer, spray, sound), foam = foamTexture(world.noise);
world.scene.add(spray.points);

let now = 0, last = performance.now(), due = 0, hudDue = 0, slow = 0, ratio = captureMode ? 1 : Math.min(devicePixelRatio, 1.5);
function resize() { document.documentElement.style.setProperty('--ui', String(clamp(Math.min(innerWidth / 1280, innerHeight / 720), 0.75, 2))); renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); spray.height = renderer.domElement.height; }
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
        if (b.power > 1.5) spray.burst(at.x, at.z, b.power);
        if (b.boat === mine && b.power > 1.5 && now - calm > 0.15) { calm = now; sound.play('bump', b.power); shake = Math.min(1, b.power * 0.08); }
      }
      const post = pilot.post(); if (post && racing) connection?.send({ t: 'keys', ...post });
    }
    pilot.settle(seconds);
  }
  const race = pilot?.race ?? null, part = due / DT;
  falls = race ? fallsAt(race.seed, race.tick - 1 + part, race.great) : []; collapses = race ? collapsesAt(race.great, race.tick - 1 + part) : [];
  // The ground shakes when ice hits the water near by.
  for (const f of falls) if (f.t > (f.big ? -1.5 : 0) && f.t < (f.big ? 1.5 : 0.12)) shake = Math.max(shake, (f.big && f.t < 0 ? 0.6 : 1.1) - Math.hypot(f.spot.x - camera.position.x, f.spot.z - camera.position.z) / 70);
  if (race && pilot) {
    draw(race, room!.grid, part, seconds);
    const watch = watchedBoat(race, mine), b = race.boats[watch]!, own = race.boats[mine]; if (watch !== watched) { watched = watch; camera.userData.fresh = true; } const p = pilot.pose(watch, part), speed = speedOf(b);
    follow(p, speed > 6 && b.vx * Math.sin(p.yaw) + b.vz * Math.cos(p.yaw) > 0 ? Math.atan2(Math.sin(p.yaw - Math.atan2(b.vx, b.vz)), Math.cos(p.yaw - Math.atan2(b.vx, b.vz))) : 0, speed, boostPower(b), seconds); focus.set(p.x + Math.sin(heading) * 14, 0, p.z + Math.cos(heading) * 14);
    const tow = racing && own === b ? slipstream(race, watch) : 0;
    sound.drive(racing && own === b && !b.finish, gas(), speed, p.y > 0.3, own === b && drifts(b, keys()));
    // Wind along the boat in the slipstream of another one.
    if (tow > 0.25) for (let k = 0; k < tow * seconds * 70; k++) { const s = Math.sin(p.yaw), c = Math.cos(p.yaw), out = (Math.random() < 0.5 ? -1 : 1) * (1.3 + Math.random() * 0.9), on = 5 + Math.random() * 3; spray.emit(p.x + s * on - c * out, 0.7 + Math.random() * 1.5, p.z + c * on + s * out, b.vx * 0.45, 1.6, b.vz * 0.45, 0.05 + Math.random() * 0.05, 0.4); }
    hudDue -= seconds; if (hudDue <= 0) { hudDue = 0.08; get('watch').textContent = telling(race, mine, watch); showRace(race, mine, watch, room!.grid.map((id) => room!.players.find((q) => q.id === id))); }
    if (racing) {
      const count = race.tick <= 0 ? Math.ceil(-race.tick / RATE) : 0;
      if (count !== shown) { if (count > 0 && count < 4) sound.play('ready'); if (count === 0 && shown < 5) { sound.play('go'); big('Go', 1); } shown = count; }
      if (count > 0) big(count > 3 ? 'Get ready' : String(count), 0, count > 3);
      if (own) {
        const b = own;
        if (b.finish && !done) { done = true; sound.play('finish'); big(`${ordinal(ranking(race.boats).indexOf(mine) + 1)} in ${clock(b.finish / RATE)}`, 5, true); }
        if (!lap) { lap = lapOf(b); lapFrom = race.tick > RATE ? -1 : 0; }
        const l = b.finish ? LAPS + 1 : lapOf(b);
        if (l > lap) {
          // Someone who came back in the middle of a lap has no time for it.
          const at = b.finish || race.tick, took = lapFrom < 0 ? 0 : (at - lapFrom) / RATE; lap = l; lapFrom = at;
          if (took > 10) { laps.last = took; laps.best = Math.min(laps.best || Infinity, took); if (!laps.record || took < laps.record) { laps.record = took; store.write('ice-race:lap', String(took)); } showLaps(laps); }
          if (!b.finish) { sound.play('lap'); big(`${l === LAPS ? 'Last lap' : `Lap ${l}`}${took > 10 ? ` · ${clock(took)}` : ''}`, 1.8, true); }
        }
        const way = pointAt(b.progress); wrong = !b.finish && race.tick > 0 && b.vx * way.tx + b.vz * way.tz < -2 && Math.sin(b.yaw) * way.tx + Math.cos(b.yaw) * way.tz < -0.3 ? wrong + seconds : 0;
        stuck = !b.finish && race.tick > 2 * RATE && gas() > 0 && speedOf(b) < 3 ? stuck + seconds : 0;
        if (wrong > 0.8) big('Wrong way. R puts you back', 0.3, true); else if (stuck > 1.5) big('Stuck? R puts you back', 0.3, true);
      }
    }
  } else {
    const ids = room?.players.filter((p) => p.online).map((p) => p.id) ?? [];
    draw(ids.length ? newRace(ids.length) : null, ids, 0, seconds); around(now); focus.copy(camera.position); const p = pointAt(-7); focus.set(p.x, 0, p.z); sound.drive(false, 0, 0);
  }
  spreadNames(views.values(), camera, seconds);
  shoal?.update(race, part, seconds, camera.position, falls);
  if (bigUntil && now > bigUntil) big('');
  if (!racing && get('big').textContent) big('');
  const menu = !racing; get('menu').hidden = !menu; get('hud').hidden = menu;
  spray.update(seconds); world.update(now, camera.position, focus, renderer.domElement.height, falls, collapses, seconds);
  if (open) renderer.render(world.scene, camera);
  if (open && models && !drawn) { drawn = true; ready(); }
}
requestAnimationFrame(frame);

void prepare(renderer, world.scene, camera, world.scene).then(() => { open = true; });
loadModels(() => {}).then(async (m) => {
  // One boat of each kind stays behind the scenes, so the programs for boats are kept.
  const stage = new Group(), fish = new Shoal(m, spray); stage.add(m.floe, m.berg, fish.root);
  for (const mine of [true, false]) { const v = new BoatView(m, foam, 'Ice Race', 0, mine); stage.add(v.root, v.wake.mesh); }
  await prepare(renderer, stage, camera, world.scene);
  world.furnish(m); shoal = fish; world.scene.add(shoal.root); models = m;
}).catch( (e: unknown) => { console.error(e); note('The bears could not be loaded. Reload the page to try again.'); });
if (query.has('debug')) (window as unknown as { iceRace: unknown }).iceRace = { get pilot() { return pilot; }, get room() { return room; }, get ratio() { return ratio; }, renderer, pointAt, views, camera, falls: () => falls, collapses: () => collapses, leaps: (tick: number) => FISH.map((_, n) => leapAt(n, tick)) };

/** Fixed-camera, fixed-time evidence from the actual game renderer, with no menus or HUD. */
if (captureMode) {
  (window as unknown as { iceRaceCapture: unknown }).iceRaceCapture = {
    get ready() { return drawn && !!models; },
    capture(position: [number, number, number], target: [number, number, number], fov: number, time: number) {
      if (!drawn || !models || connection) throw new Error('Capture requires loaded models and an offline menu scene');
      if (![...position, ...target, fov, time].every(Number.isFinite) || fov < 25 || fov > 100 || time < 0) throw new Error('Invalid capture camera');
      capturePaused = true;
      camera.position.set(...position); camera.lookAt(...target);
      camera.fov = fov; camera.updateProjectionMatrix();
      focus.copy(camera.position).lerp(new Vector3(...target), 0.5);
      world.update(time, camera.position, focus, renderer.domElement.height, [], [], 0);
      renderer.render(world.scene, camera);
      const gl = renderer.getContext();
      if (gl.isContextLost() || !(gl instanceof WebGL2RenderingContext)) throw new Error('WebGL 2 capture unavailable');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      // Read the real framebuffer immediately after rendering, before the browser clears it.
      return {
        png: renderer.domElement.toDataURL('image/png'),
        width: renderer.domElement.width, height: renderer.domElement.height,
        backend: 'webgl2', version: gl.getParameter(gl.VERSION),
        gpu: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        draws: renderer.info.render.calls, triangles: renderer.info.render.triangles,
      };
    },
  };
}
