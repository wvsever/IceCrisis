/// <reference path="./development-content.d.ts" />
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { prepare } from '../../ice-race/src/view/prepare.ts';
import { openPicture, partsWithout } from '../../ice-race/src/view/picture.ts';
import { openGraphics, type Graphics, type Requested } from '../../ice-race/src/view/renderer.ts';
import type { LightState } from '../../../arctic-engine/sky/state.ts';
import { DUSK, GOLDEN, NIGHT } from '../../../arctic-engine/sky/states.ts';
import { Connection, ticket, type Status } from '../net/connection.ts';
import { Pilot, type Model, type Pose } from '../net/pilot.ts';
import { openLand, type Afloat } from 'virtual:development-content';
import { cleanName, isCode, MARKS, NAME_LENGTH, PINGS, type FromServer, type Ping, type Player } from '../net/protocol.ts';
import { DT, floeOf, RATE, TOP, type Field } from '../sim/floes.ts';
import { encode, type Walker } from '../sim/walker.ts';
import { loadModels, type Models } from './assets.ts';
import { BearView } from './bear.ts';
import { secondsLeft } from './ice.ts';
import { Pace } from './pace.ts';
import { Sound } from './sound.ts';
import { Stage } from './stage.ts';
import { swellAt } from './swell.ts';
import './style.css';

const { clamp, damp } = MathUtils;
/** Times of day that the address can ask for, to see the game in them: ?light=night. Without it, it is the clear day of the game. */
const TIMES: Partial<Record<string, LightState>> = { golden: GOLDEN, dusk: DUSK, night: NIGHT };
type Room<R> = Extract<FromServer<unknown, unknown, R>, { t: 'room' }>;
interface World { tick: number; field: Field }
export interface Actor { walker: Walker; size: number; /** Ticks for a climb. */ climbs: number; hidden: boolean }
/** What a game gets to draw with, once for each picture. */
export interface Scene<W, R> {
  world: W; room: Room<R> | null; /** The player's own bear, or -1. */ mine: number; /** The bear that is watched. */ watched: number; models: Models; stage: Stage; sound: Sound;
  seconds: number; now: number; pose(n: number): Pose; player(n: number): Player | undefined; lift(w: Walker): number;
  /** A word at a place in the world; `keep` holds it on the screen when the place is not. */ tag(id: string, text: string, x: number, y: number, z: number, look?: 'goal' | 'alarm' | '', keep?: boolean, /** Of the player it is about. */ color?: string): void;
  big(text: string, seconds: number, less?: boolean, alarm?: boolean): void;
}
export interface Meter { name: string; value: number; low: boolean }
export interface Game<W extends World, T, S, R> {
  id: string; title: string; lead: string; /** Key and what it does, besides moving. */ keys: readonly (readonly [string, string])[]; least: number; most: number; model: Model<W, T, S>;
  sun: Vector3; field(w: W): Field;
  /** Bears of players first, in their order, then others. */ actors(w: W): Actor[]; storm(w: W): number;
  /** The scene behind the menu. */ demo(): W; look: { at: Vector3; far: number; high: number };
  furnish(stage: Stage, models: Models): void | Promise<void>;
  /** Where the game lies in the landscape of a development build, and which loose ice may stand around it. */ land: { at: readonly [number, number]; /** Where the sun stands there, if mountains would hide it. */ sun?: Vector3; eyes: readonly (readonly [number, number, number])[]; keep(kind: Afloat, x: number, z: number, radius: number): boolean };
  draw(s: Scene<W, R>): void;
  hud(s: Scene<W, R>): { phase: string; clock: string; side: string[]; meters: Meter[]; prompt: string; part: number };
  /** Heading, and what stands under it. */ results(r: R, room: Room<R>, me: number): { title: string; lines: string[]; table: { player: Player | undefined; text: string }[]; good: boolean };
}
const SAY: Record<Ping, string> = { regroup: 'Regroup here', help: 'Help me', danger: 'Danger here', safe: 'Safe way', found: 'Found something' };
const LOSSES = 'graphics-losses', MEMORY = 60_000;
const element = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', name = '') => { const e = document.createElement(tag); if (text) e.textContent = text; if (name) e.className = name; return e; };
const get = (id: string) => document.getElementById(id)!;
const store = { read(k: string, s: () => Storage = () => localStorage) { try { return s().getItem(k); } catch { return null; } }, write(k: string, v: string, s: () => Storage = () => localStorage) { try { s().setItem(k, v); } catch { /* Not kept then. */ } } };

export function run<W extends World, T, S, R>(game: Game<W, T, S, R>) {
  const query = new URLSearchParams(location.search), debug = query.has('debug'), sound = new Sound(), calmly = matchMedia('(prefers-reduced-motion: reduce)');
  const asked = debug ? query.get('backend') : null, requested: Requested = asked === 'webgpu' || asked === 'webgl2' ? asked : 'auto';
  build(game);
  let room: Room<R> | null = null, era = 0, me = 0, connection: Connection | null = null, pilot: Pilot<W, T, S> | null = null, slots = '', trouble = '', settled = false;
  let graphics: Graphics | null = null, stage: Stage | null = null, models: Models | null = null, frames = 0, failure = '', fault = '', leaving = false, land: unknown = null;
  const camera = new PerspectiveCamera(58, 1, 0.1, 2200), views = new Map<string, BearView>(), demo = game.demo(), pings: { from: number; what: Ping; x: number; z: number; until: number }[] = [];
  const note = (s: string) => { get('note').textContent = trouble || s; };

  let welcomed = () => {}; const welcome = new Promise<void>((done) => { welcomed = done; });
  // The connection.
  const hear = (m: FromServer) => {
    if (m.t === 'you') { me = m.id; welcomed(); history.replaceState(null, '', `${location.pathname}${location.search}#${m.code}`); get('code').textContent = m.code; note(''); }
    else if (m.t === 'room') {
      const before = room?.phase; room = m as Room<R>; if (m.era !== era) { era = m.era; pilot?.renew(); }
      const mine = room.slots.indexOf(me), key = `${room.slots.join()}|${mine}`;
      if (room.phase === 'lobby') { pilot = null; slots = ''; } else if (key !== slots || (room.phase === 'active' && before === 'results')) { pilot = new Pilot(game.model, mine); slots = key; watched = Math.max(0, mine); fresh = true; }
      if (before !== room.phase) { pings.length = 0; phase(before); } lobby();
    } else if (m.t === 'shapes') pilot?.shape(m.rev, m.w as T);
    else if (m.t === 'state') pilot?.hear(m as Extract<FromServer<T, S, R>, { t: 'state' }>);
    else if (m.t === 'ping') { pings.push({ ...m, until: now + 6 }); sound.play('ping'); const p = room?.players.find((o) => o.id === m.from); get('said').textContent = `${p?.name ?? ''}: ${SAY[m.what]}`; }
    else { note(m.reason === 'full' ? 'This room is full.' : m.reason === 'busy' ? 'The server has no room left. Try again later.' : m.reason === 'removed' ? 'The host took you out of the room.' : 'The game was updated. Reload the page.'); quit(); }
  };
  const status = (s: Status) => {
    get('net').textContent = s === 'lost' ? 'Connection lost. Trying to get back to your bear…' : '';
    if (s === 'lost') note(room ? 'Connection lost. Trying again…' : 'The game server does not answer. Trying again…'); else if (s === 'elsewhere') { note('Your bear is played in another tab now.'); quit(); }
  };
  function quit() { connection?.close(); connection = null; room = null; pilot = null; slots = ''; get('join').hidden = false; get('lobby').hidden = get('results').hidden = true; aside(false); get('menu').hidden = false; get('hud').hidden = true; }
  function enter(code: string | null) { if (failure) return; const name = cleanName((get('name') as HTMLInputElement).value); store.write('bear-name', name); quit(); note('Connecting…'); connection = new Connection(game.id, code, name, hear, status); }

  // The menu. During a match it opens over the game, which goes on.
  let away = false;
  function aside(on: boolean) {
    away = on; get('pause').hidden = !on; held.clear(); if (on && document.pointerLockElement) document.exitPointerLock();
    if (room?.phase === 'active') { get('menu').hidden = !on; if (on) get('back').focus(); else if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); }
  }
  function lobby() {
    if (!room) return; const host = room.host === me, idle = room.phase !== 'active', self = room.players.find((p) => p.id === me), people = room.players.filter((p) => !p.bot);
    if (!get('join').hidden) { get('join').hidden = true; (get('controls') as HTMLDetailsElement).open = false; } get('lobby').hidden = room.phase !== 'lobby'; get('results').hidden = room.phase !== 'results'; get('menu').hidden = !idle && !away; get('hud').hidden = idle;
    get('players').replaceChildren(...room.players.map((p) => { const li = element('li'), sign = element('span', MARKS[p.mark]!.sign, 'sign'); sign.style.color = MARKS[p.mark]!.color; sign.ariaHidden = 'true'; const what = p.bot ? 'computer' : !p.online ? 'connection lost' : p.watching ? 'watches' : p.id === room!.host ? 'host' : p.ready ? 'ready' : 'not ready'; li.append(sign, element('span', p.name + (p.id === me ? ' (you)' : '')), element('small', what)); if (host && !p.bot && p.id !== me) { const b = element('button', 'Remove', 'plain'); b.type = 'button'; b.ariaLabel = `Remove ${p.name}`; b.addEventListener('click', () => connection?.send({ t: 'remove', id: p.id })); li.append(b); } return li; }));
    get('bots').textContent = String(room.bots); for (const id of ['less', 'more']) get(id).hidden = !host; (get('less') as HTMLButtonElement).disabled = room.bots <= 0; (get('more') as HTMLButtonElement).disabled = room.bots >= game.most - 1;
    const waits = people.filter((p) => p.online && !p.watching && p.id !== room!.host && !p.ready).length, count = room.players.filter((p) => p.online && !p.watching).length, start = get('start') as HTMLButtonElement, ready = get('ready') as HTMLButtonElement;
    start.hidden = !host; start.disabled = waits > 0 || count < game.least || !settled; ready.hidden = host; ready.disabled = !settled; ready.textContent = self?.ready ? 'Not ready after all' : 'Ready'; ready.ariaPressed = String(!!self?.ready);
    get('wait').textContent = !settled ? 'Loading the bears…' : host ? (count < game.least ? `You need at least ${game.least} bears. Invite someone or add a computer bear.` : waits ? `Waiting for ${waits} ${waits === 1 ? 'player' : 'players'} to be ready.` : '') : self?.ready ? 'The host starts the game.' : '';
    get('again').hidden = !host; get('again-wait').hidden = host;
  }
  function phase(before: string | undefined) {
    aside(false);
    held.clear(); act = false; shown = 99; get('big').textContent = '';
    if (room!.phase === 'active') { get('view-text').textContent = 'The game has started.'; if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); }
    else {
      if (document.pointerLockElement) document.exitPointerLock();
      if (room!.phase === 'results' && room!.result) {
        const r = game.results(room!.result, room!, me); get('result-title').textContent = r.title; get('result-lines').replaceChildren(...r.lines.map((l) => element('p', l)));
        get('result-table').replaceChildren(...r.table.map(({ player, text }) => { const li = element('li'), m = player && MARKS[player.mark]!, sign = element('span', m?.sign ?? '', 'sign'); if (m) sign.style.color = m.color; sign.ariaHidden = 'true'; li.append(sign, element('span', player ? player.name + (player.id === me ? ' (you)' : '') : 'Left the game'), element('small', text)); return li; }));
        if (before === 'active') sound.play(r.good ? 'win' : 'lose');
      }
      // Not onto a button: Space is still held from the last jump and would press it.
      setTimeout(() => { get(room?.phase === 'results' ? 'result-title' : 'lobby').focus({ preventScroll: true }); get('menu').scrollTop = 0; }, 0);
    }
  }
  (get('name') as HTMLInputElement).value = store.read('bear-name') ?? '';
  const invited = () => { const c = location.hash.slice(1).toUpperCase(); return isCode(c) ? c : null; };
  if (invited()) { get('enter').textContent = `Join room ${invited()}`; get('fresh').hidden = false; }
  get('join').addEventListener('submit', (e) => { e.preventDefault(); sound.start(); enter(invited()); });
  get('fresh').addEventListener('click', () => { sound.start(); enter(null); });
  get('start').addEventListener('click', () => { sound.start(); connection?.send({ t: 'start' }); }); get('ready').addEventListener('click', () => { sound.start(); connection?.send({ t: 'ready', on: !room?.players.find((p) => p.id === me)?.ready }); });
  get('less').addEventListener('click', () => connection?.send({ t: 'bots', count: (room?.bots ?? 0) - 1 })); get('more').addEventListener('click', () => connection?.send({ t: 'bots', count: (room?.bots ?? 0) + 1 })); get('again').addEventListener('click', () => connection?.send({ t: 'lobby' }));
  get('copy').addEventListener('click', () => { void navigator.clipboard?.writeText(location.origin + location.pathname + location.hash).then(() => { get('copy').textContent = 'Copied'; }, () => {}); });
  get('back').addEventListener('click', () => aside(false)); get('leave').addEventListener('click', () => { quit(); note('You left the room. Your bear waits a while for you.'); get('name').focus(); });
  get('retry').addEventListener('click', () => { store.write(LOSSES, '[]', session); location.reload(); });
  (get('volume') as HTMLInputElement).addEventListener('input', (e) => { sound.level = Number((e.target as HTMLInputElement).value) / 100; });

  // Keys and the camera.
  let shownFor: object | null = null;
  const held = new Set<string>(); let act = false, yaw = 0, pitch = 0.32, free = 0, watched = 0, fresh = true;
  const playing = () => room?.phase === 'active' && !!pilot;
  // Escape first lets go of the mouse: the browser keeps that press for itself, but tells that the mouse is free.
  let locked = false; document.addEventListener('pointerlockchange', () => { const on = !!document.pointerLockElement; if (locked && !on && playing() && !away && document.hasFocus()) aside(true); locked = on; });
  addEventListener('keydown', (e) => {
    if ((e.code === 'Escape' || (e.code === 'KeyP' && !(e.target instanceof HTMLInputElement))) && !e.repeat && playing()) { aside(!away); e.preventDefault(); return; }
    if (away || !playing() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM' && !e.repeat) { sound.mute(!sound.muted); get('said').textContent = sound.muted ? 'Sound off' : 'Sound on'; }
    const ping = PINGS[Number(/^Digit([1-5])$/.exec(e.code)?.[1] ?? 0) - 1]; if (ping && !e.repeat) connection?.send({ t: 'ping', what: ping });
    if (e.code === 'Tab' && isOut()) { watch(e.shiftKey ? -1 : 1); e.preventDefault(); }
    if (/^(Key[WASDEC]|Arrow|Space|Shift)/.test(e.code)) { held.add(e.code); e.preventDefault(); sound.start(); }
  });
  addEventListener('keyup', (e) => held.delete(e.code)); addEventListener('blur', () => held.clear());
  const turnBy = (x: number, y: number) => { yaw -= x; pitch = clamp(pitch + y, -0.05, 1.2); };
  addEventListener('mousemove', (e) => { if (playing() && (document.pointerLockElement || e.buttons & 1)) { turnBy(e.movementX * 0.0032, e.movementY * 0.0026); free = 2.5; } });
  document.addEventListener('click', (e) => { if (playing() && (e.target as HTMLElement).id === 'view') { sound.start(); (e.target as HTMLElement).requestPointerLock?.(); } });
  const actors = () => (pilot?.world ? game.actors(pilot.world) : []);
  const isOut = () => { const mine = pilot?.mine ?? -1; return mine < 0 || !!actors()[mine]?.hidden; };
  function watch(step: number) { const a = actors(), count = room?.slots.length ?? 0; for (let k = 1; k <= count; k++) { const n = (watched + step * k + count * k) % count; if (a[n] && !a[n]!.hidden) { watched = n; fresh = true; return; } } }
  function key(): number {
    const on = (...codes: string[]) => codes.some((c) => held.has(c)), x = Number(on('KeyD')) - Number(on('KeyA')), z = Number(on('KeyW')) - Number(on('KeyS'));
    act = on('KeyE'); return encode({ heading: x || z ? yaw + Math.atan2(-x, z) : null, jump: on('Space'), act, walk: on('ShiftLeft', 'ShiftRight') });
  }

  // Graphics that go away: a reload brings everything back, the bear as well, as the server keeps it.
  const session = () => sessionStorage, losses = (): number[] => { try { const v = JSON.parse(store.read(LOSSES, session) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((t) => typeof t === 'number' && Date.now() - t < MEMORY) : []; } catch { return []; } };
  addEventListener('pagehide', () => { leaving = true; });
  function lost(why: string) {
    if (failure || leaving) return; failure = why; console.warn(`Graphics lost: ${why}`);
    const all = [...losses(), Date.now()]; store.write(LOSSES, JSON.stringify(all), session);
    if (losses().length && all.length <= (requested === 'webgpu' ? 1 : 2)) { store.write('graphics-return', '1', session); location.reload(); return; }
    graphics?.close(); trouble = 'The graphics stopped working. Close other programs and try again.'; note(''); get('menu').hidden = get('retry').hidden = false;
  }
  // The last pass, or without some of it to measure what that costs. It gets no air, so it has no rays: those need the shadows of clouds.
  const off = (part: string) => debug && query.get(part) === '0', lastPass = off('picture') ? {} : { smooth: false, opened: (r: WebGPURenderer) => { openPicture(r, { parts: partsWithout(off), apart: debug && query.has('apart') }); } };
  const opening = openGraphics(get('view') as HTMLCanvasElement, requested, requested === 'auto' && losses().length >= 2 ? 'repeated-loss' : '', lastPass);

  // The picture.
  let placed: { x: number; y: number; wide: number }[] = [], boxes: DOMRect[] = [], boxesDue = 0;
  const tags = new Map<string, { root: HTMLElement; text: HTMLElement; used: boolean; /** Half its width on the screen, or 0 when that is not known. */ wide: number }>(), at = new Vector3(), focus = new Vector3(), eye = new Vector3(), aim = new Vector3();
  const tag: Scene<W, R>['tag'] = (id, text, x, y, z, look = '', keep = false, color = '') => {
    at.set(x, y, z).project(camera); const behind = at.z > 1; if (!keep && (behind || Math.abs(at.x) > 1 || Math.abs(at.y) > 1)) return;
    let t = tags.get(id); if (!t) { const root = element('div'), span = element('span'); root.append(span); get('tags').append(root); if (color) span.style.borderLeft = `.3rem solid ${color}`; if (look === 'alarm') aloud(text); tags.set(id, t = { root, text: span, used: true, wide: 0 }); }
    let px = behind ? -at.x : at.x, py = behind ? -1 : at.y; const over = Math.max(Math.abs(px) / 0.9, Math.abs(py) / 0.82); if (keep && (over > 1 || behind)) { const k = Math.max(over, 0.001); px /= k; py /= k; }
    t.root.className = `tag ${look}`; if (t.text.textContent !== text) { t.text.textContent = text; t.wide = 0; } const wide = t.wide ||= t.text.offsetWidth / 2 + 8;
    let sx = ((px + 1) / 2) * innerWidth, sy = ((1 - py) / 2) * innerHeight; if (keep) sx = clamp(sx, wide, Math.max(wide, innerWidth - wide));
    // Words that would lie on each other move up.
    for (let n = 0; n < 6; n++) { const o = placed.find((q) => Math.abs(q.x - sx) < q.wide + wide && Math.abs(q.y - sy) < 21); if (!o) break; sy = o.y - 22; }
    // Nor over the clock and the meters: under what is at the top, over what is at the bottom.
    for (const b of boxes) if (sx + wide > b.left && sx - wide < b.right && sy + 24 > b.top && sy - 24 < b.bottom) sy = b.top > innerHeight / 2 ? b.top - 26 : b.bottom + 26;
    placed.push({ x: sx, y: sy, wide });
    t.used = true; t.root.style.transform = `translate(${sx}px, ${sy}px)`;
  };
  let bigUntil = 0; const big: Scene<W, R>['big'] = (text, seconds, less = false, alarm = false) => { const b = get('big'); if (b.textContent !== text) b.textContent = text; b.className = `${less ? 'less' : ''} ${alarm ? 'alarm' : ''}`; bigUntil = now + seconds; };
  /** Pictures that may be on their way to the screen at once, how many are, and the time since the last one was begun. */
  const AHEAD = 3; let waiting = 0, undrawn = 0;
  let now = 0, last = performance.now(), due = 0, shown = 99, hudDue = 0, wet: boolean[] = [], crackNote = 0;
  const pace = new Pace(), ratio = () => Math.max(0.6, Math.min(devicePixelRatio, 1.5) * 0.8 ** pace.level), quality = () => 0.75 ** pace.level;
  function resize() { for (const t of tags.values()) t.wide = 0; document.documentElement.style.setProperty('--ui', String(clamp(Math.min(innerWidth / 1280, innerHeight / 720), 0.8, 1.7))); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (graphics) { graphics.renderer.setPixelRatio(ratio()); graphics.renderer.setSize(innerWidth, innerHeight, false); } }
  addEventListener('resize', resize); resize();

  /** For pictures to compare: a world, a moment and a place to look from, held still. */
  let still: { world: W; now: number; eye: [number, number, number]; at: [number, number, number]; fov?: number } | null = null;
  function frame(stamp: number) {
    requestAnimationFrame(frame);
    const real = Math.min(0.25, Math.max(0, (stamp - last) / 1000)); last = stamp; now += real;
    if (pilot) { due += real; for (; due >= DT; due -= DT) { pilot.tick(playing() ? key() : 0); const post = pilot.post(); if (post && playing()) connection?.send({ t: 'keys', era, ...post }); } pilot.settle(real); }
    if (!stage || !graphics || !models || failure) return;
    // Pictures that the graphics card has not begun yet would only come later and later. The game itself goes on without them, and so does the page.
    undrawn += real; if (waiting >= AHEAD) return; const seconds = Math.min(0.25, undrawn); undrawn = 0;
    // A graphics card that cannot keep up draws fewer pixels and less snow, never less ice.
    if (document.hasFocus() && seconds && pace.feed(seconds)) resize();
    if (still) now = still.now; const live = still ? null : pilot?.world ?? null, world = live ?? still?.world ?? demo, part = live ? due / DT : 1, all = game.actors(world), field = game.field(world), mine = live ? pilot!.mine : -1, tick = world.tick - 1 + part, calm = calmly.matches;
    if (live && all[watched]?.hidden && isOut()) watch(1);
    const lift = (w: Walker) => { const f = w.on ? floeOf(field, w.on) : null, sea = swellAt(w.x, w.z, now); return f ? (w.mode === 'climb' ? stage!.ice.bob(field, f, tick, now) * clamp((w.y + 0.4) / 0.9, 0, 1) + sea * clamp((TOP - w.y) / 0.9, 0, 1) : stage!.ice.bob(field, f, tick, now)) : w.mode === 'air' ? 0 : sea; };
    const poseOf = (n: number): Pose => (live ? pilot!.pose(n, part) : all[n]!.walker);
    all.forEach((a, n) => {
      const id = `${n}:${a.size}:${n === mine}`; let v = views.get(id); if (!v) { for (const [k, o] of views) if (k.startsWith(`${n}:`)) { stage!.scene.remove(o.root); o.dispose(); views.delete(k); } v = new BearView(models!.bear, a.size, n === mine || (!live && n === 0)); views.set(id, v); stage!.scene.add(v.root); }
      v.root.visible = !a.hidden; if (a.hidden) return; const w = a.walker, p = poseOf(n), near = clamp(1.2 - Math.hypot(p.x - camera.position.x, p.z - camera.position.z) / 34, 0, 1);
      v.update(w, p, lift(w), a.climbs, seconds);
      stage!.tracks.follow(v, w, a.size, stage!.ice, field, tick, seconds);
      if (v.stepped && w.mode === 'ground') { if (n === mine) sound.play('step', near); if (Math.hypot(w.vx, w.vz) > 4 && near > 0.3) stage!.bursts.add(p.x, TOP + 0.03, p.z, 0.22, true); }
      const inWater = w.mode === 'swim' || w.mode === 'out'; if (inWater && wet[n] === false) { stage!.splash(p.x, 0, p.z, 1.3); sound.play('splash', near); } wet[n] = inWater;
    });
    for (const [k, v] of views) if (Number(k.split(':')[0]) >= all.length) { stage.scene.remove(v.root); v.dispose(); views.delete(k); }

    // The camera stays behind the bear, and turns after it only when nobody turns it.
    if (live && all[watched]) {
      const p = poseOf(watched), w = all[watched]!.walker, rate = (Number(held.has('ArrowLeft')) - Number(held.has('ArrowRight'))) * 2.1 * seconds, up = (Number(held.has('ArrowUp')) - Number(held.has('ArrowDown'))) * 1.1 * seconds; if (rate || up) { yaw += rate; pitch = clamp(pitch + up, -0.05, 1.2); free = 1.2; } free -= seconds;
      if (fresh) { yaw = p.yaw; pitch = 0.32; }
      if (held.has('KeyC') || (watched !== mine)) yaw += Math.atan2(Math.sin(p.yaw - yaw), Math.cos(p.yaw - yaw)) * (1 - Math.exp(-4 * seconds)); else if (free < 0 && Math.hypot(w.vx, w.vz) > 1.5) { const d = Math.atan2(Math.sin(p.yaw - yaw), Math.cos(p.yaw - yaw)); if (Math.abs(d) < 2.2) yaw += d * (1 - Math.exp(-0.8 * seconds)); }
      aim.set(p.x, Math.max(0.2, p.y * 0.45 + 0.3) + 1.05, p.z); const far = 7.4; eye.set(aim.x - Math.sin(yaw) * Math.cos(pitch) * far, Math.max(0.75, aim.y + Math.sin(pitch) * far), aim.z - Math.cos(yaw) * Math.cos(pitch) * far);
      if (fresh || focus.distanceTo(aim) > 30) { camera.position.copy(eye); focus.copy(aim); fresh = false; } else { const k = 1 - Math.exp(-14 * seconds); focus.lerp(aim, k); camera.position.lerp(eye, k); camera.position.y = damp(camera.position.y, eye.y, 8, seconds); }
      camera.lookAt(focus.x + Math.sin(yaw) * 1.5, focus.y, focus.z + Math.cos(yaw) * 1.5); camera.rotateY(0);
    } else { const l = game.look, a = 0.6 + (calm ? 0 : now * 0.03); camera.position.set(l.at.x + Math.sin(a) * l.far, l.high, l.at.z + Math.cos(a) * l.far); camera.lookAt(l.at); focus.copy(l.at); fresh = true; }
    if (still) { camera.position.set(...still.eye); focus.set(...still.at); camera.lookAt(focus); camera.fov = still.fov ?? 58; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    const wide = get('menu').hidden || innerWidth < 900 ? 0 : get('menu').clientWidth; if (wide) camera.setViewOffset(innerWidth + wide, innerHeight, 0, 0, innerWidth, innerHeight); else if (camera.view?.enabled) { camera.aspect = innerWidth / innerHeight; camera.clearViewOffset(); } // The offset had changed the shape of the picture.

    // Another match has other ice, though its floes may have the same numbers.
    const owner = live ? pilot : still; if (owner !== shownFor) { stage.ice.clear(); stage.tracks.clear(); shownFor = owner; }
    stage.ice.update(field, tick, now, seconds, calm); stage.tracks.update(field, stage.ice, tick, now, camera.position); stage.water.shore.update(field, tick, camera.position); stage.update(now, seconds, camera, focus, game.storm(world), quality()); sound.storm(game.storm(world));
    for (const t of tags.values()) t.used = false; placed = [];
    if (now > boxesDue) { boxesDue = now + 0.5; boxes = ['top', 'side', 'low'].map((id) => get(id).getBoundingClientRect()).filter((b) => b.width > 0); }
    const scene: Scene<W, R> = { world, room, mine, watched, models, stage, sound, seconds, now, pose: poseOf, player: (n) => room?.players.find((p) => p.id === room!.slots[n]), lift, tag, big };
    game.draw(scene);
    if (live && playing()) {
      all.forEach((a, n) => { const p = scene.player(n); if (!p || a.hidden || n === mine) return; const q = poseOf(n), m = MARKS[p.mark]!; tag(`bear${n}`, `${m.sign} ${p.name}${p.online ? '' : ' (away)'}`, q.x, q.y + 1.75, q.z, '', false, m.color); });
      for (let n = pings.length - 1; n >= 0; n--) { const p = pings[n]!; if (now > p.until) pings.splice(n, 1); else tag(`ping${p.from}`, `${{ regroup: '⦿', help: '✋', danger: '⚠', safe: '➜', found: '◎' }[p.what]} ${SAY[p.what]}`, p.x, 2.4, p.z, p.what === 'danger' || p.what === 'help' ? 'alarm' : 'goal', true); }
      const count = world.tick < 0 ? Math.ceil(-world.tick / RATE) : 0; if (count !== shown) { if (count > 0 && count < 4) sound.play('count'); if (count === 0 && shown < 9) { sound.play('go'); big('Go', 1); } shown = count; } if (count > 0) big(count > 3 ? 'Get ready' : String(count), 0.2);
      const own = all[mine]?.walker, f = own?.on ? floeOf(field, own.on) : null; if (f?.crack && !all[mine]!.hidden) { big(`⚠ This ice breaks in ${Math.max(1, Math.ceil(secondsLeft(f, world.tick)))}`, 0.2, true, true); if (now > crackNote) { crackNote = now + 1; sound.play('crack', 0.6); } }
      hudDue -= seconds; if (hudDue <= 0) { hudDue = 0.09; hud(game.hud(scene), isOut()); }
    }
    for (const [id, t] of tags) if (!t.used) { t.root.remove(); tags.delete(id); }
    if (bigUntil && now > bigUntil) { get('big').textContent = ''; bigUntil = 0; }
    try { stage.render(camera); frames++; const { queue } = (graphics.renderer.backend as { device?: GPUDevice }).device ?? {}; if (queue) { waiting++; const done = () => { waiting--; }; queue.onSubmittedWorkDone().then(done, done); } } catch (e) { console.error(e); lost('The game could not be drawn.'); }
    if (frames === 3) { settled = true; lobby(); if (!room) note(''); }
  }
  // Read out once, not again for each second that is counted down in it.
  let spoken = ''; function aloud(text: string) { const plain = text.replace(/\d+/g, ''); if (plain === spoken) return; spoken = plain; get('view-text').textContent = text; }
  const put = (id: string, text: string) => { const e = get(id); if (e.textContent !== text) e.textContent = text; };
  function hud(h: ReturnType<typeof game.hud>, out: boolean) {
    put('phase', h.phase); put('clock', h.clock); put('side', ''); get('side').replaceChildren(...h.side.map((s) => element('span', s)));
    get('meters').hidden = out; h.meters.forEach((m, n) => { let e = get('meters').children[n] as HTMLElement | undefined; if (!e) { e = element('div', '', 'meter'); const i = element('i'); i.append(element('b')); e.append(element('span', m.name), i); get('meters').append(e); } e.classList.toggle('low', m.low); (e.lastElementChild!.firstElementChild as HTMLElement).style.transform = `scaleX(${clamp(m.value, 0, 1)})`; e.role = 'meter'; e.ariaLabel = m.name; e.ariaValueNow = String(Math.round(m.value * 100)); });
    get('prompt').hidden = !h.prompt; put('prompt-text', h.prompt); if (h.prompt) aloud(h.prompt); (get('prompt').lastElementChild as HTMLElement).hidden = h.part <= 0; (get('prompt').lastElementChild!.firstElementChild as HTMLElement).style.transform = `scaleX(${h.part})`;
  }

  async function show() {
    // Someone who comes back is announced first: getting everything ready can keep the page busy for longer than the server keeps a bear.
    if (invited() && ticket(game.id, invited()!)) await Promise.race([welcome, new Promise((done) => setTimeout(done, 3000))]);
    note('Loading…'); const loading = loadModels(); loading.catch(() => {});
    const g = graphics = await opening; void g.lost.then(lost); void g.fault.then((what) => { fault = what; if (frames < 3) lost(what); }); resize();
    const hour = TIMES[query.get('light') ?? ''], s = new Stage(g.renderer, (openLand && game.land.sun) || game.sun, { night: !!hour }), m = await loading; if (hour) s.become(hour); await game.furnish(s, m);
    if (openLand) { note('Loading the landscape…'); const l = await openLand(new URL('content/package/', document.baseURI).href, { at: game.land.at, eyes: game.land.eyes, keep: game.land.keep, scale: g.backend === 'webgpu' ? 1 : 2 }); s.wide(l.root, camera); land = l.receipt; }
    s.ice.onBreak = (x, z, r) => { const d = Math.hypot(x - camera.position.x, z - camera.position.z); sound.play('break', clamp(1.1 - d / 60, 0, 1)); if (d < 60) for (let k = 0; k < 3; k++) s.splash(x + (Math.random() - 0.5) * r, 0.1, z + (Math.random() - 0.5) * r, 1.6); };
    s.ice.onCrack = (x, z) => sound.play('crack', clamp(1 - Math.hypot(x - camera.position.x, z - camera.position.z) / 45, 0, 1) * 0.8);
    // Everything that may appear is made ready first, so nothing holds up the game later.
    const bears = game.actors(demo).slice(0, 2).map((a, n) => { const v = new BearView(m.bear, a.size, n === 0); s.scene.add(v.root); return v; }); s.ice.update(game.field(demo), 0, 0, 0, true); s.tracks.update(game.field(demo), s.ice, 0, 0, camera.position); s.water.shore.update(game.field(demo), 0, camera.position); s.update(0, 0, camera, focus, 0.5, 1); s.bursts.add(0, 0, 0, 1);
    await prepare(g.renderer, s.scene, camera, s.scene); for (const v of bears) { s.scene.remove(v.root); v.dispose(); }
    stage = s; models = m;
  }
  requestAnimationFrame(frame);
  show().catch((e: unknown) => { if (failure) return; console.error(e); failure = e instanceof Error ? e.message : String(e); trouble = graphics && openLand ? `The landscape of this development build could not be used: ${failure}` : graphics ? 'The game could not be loaded. Reload the page to try again.' : 'This browser cannot draw the game. Turn on hardware acceleration, or use a current version of Chrome, Edge or Firefox.'; note(''); quit(); for (const id of ['enter', 'fresh']) (get(id) as HTMLButtonElement).disabled = true; });
  // Back after a reload: straight to the bear that is waiting.
  const back = invited(); if (back && ticket(game.id, back)) enter(back);
  if (debug) (window as unknown as { game: unknown }).game = {
    get room() { return room; }, get still() { return still; }, set still(v: typeof still) { still = v; frames = 0; }, get me() { return me; }, get pilot() { return pilot; }, get camera() { return camera; }, turn: turnBy, get stage() { return stage; }, get renderer() { return graphics?.renderer; },
    get graphics() { return { backend: graphics?.backend ?? null, requested, reason: graphics?.reason ?? '', gpu: graphics?.gpu ?? '', frames, failure, fault, ratio: ratio(), quality: quality(), land }; },
    /** Plays by itself, for checks. */ press: (codes: string[]) => { held.clear(); for (const c of codes) held.add(c); }, face: (a: number) => { yaw = a; free = 9; }, get pitch() { return pitch; }, set pitch(v: number) { pitch = v; },
  };
}

/** The page itself is the same for each game but for its words. */
function build(game: { title: string; lead: string; keys: readonly (readonly [string, string])[] }) {
  document.body.innerHTML = `
    <canvas id="view" aria-label="The game"></canvas>
    <div id="hud" hidden><div id="tags"></div><div id="top"><div id="clock"></div><div id="phase"></div></div><div id="side"></div><div id="net" role="status"></div>
      <div id="big" aria-live="assertive"></div><div id="prompt" hidden><span id="prompt-text"></span><i><b></b></i></div><div id="low"><div id="said" role="status" style="text-align:center;font-weight:600"></div><div id="meters" class="stack" style="gap:.45rem"></div></div></div>
    <main id="menu"><h1 id="title"></h1><p id="lead"></p><p id="note" role="status"></p>
      <form id="join"><label>Your name<input type="text" id="name" maxlength="${NAME_LENGTH}" autocomplete="nickname" spellcheck="false"></label><button class="main" id="enter">Open a room</button><button type="button" class="plain" id="fresh" hidden>Open a room of your own instead</button></form>
      <section id="lobby" class="stack" tabindex="-1" aria-label="Room" hidden><div class="row"><span>Room <span class="code" id="code"></span></span><button type="button" class="plain" id="copy">Copy invite link</button></div><ul id="players" class="players"></ul>
        <div class="row"><span>Computer bears</span><button type="button" id="less" aria-label="One computer bear less">−</button><span class="count" id="bots" aria-live="polite"></span><button type="button" id="more" aria-label="One computer bear more">+</button></div><button class="main" id="start" type="button">Start</button><button class="main" id="ready" type="button">Ready</button><p id="wait" role="status"></p></section>
      <section id="results" class="stack" hidden><h2 id="result-title" tabindex="-1"></h2><div id="result-lines" class="stack"></div><ul id="result-table" class="players"></ul><button class="main" id="again" type="button">Back to the lobby</button><p id="again-wait">The host opens the next round.</p></section>
      <section id="pause" class="stack" aria-label="Menu" hidden><p>The game goes on without you.</p><button class="main" id="back" type="button">Back to the game</button><button type="button" id="leave">Leave the room</button></section><button class="main" id="retry" type="button" hidden>Try again</button>
      <details id="controls" open><summary>Controls</summary><dl id="keys"></dl></details><label>Sound volume<input type="range" id="volume" min="0" max="100" value="70"></label></main><div id="view-text" role="status" style="position:absolute;clip-path:inset(50%)"></div>`;
  if (openLand) get('lead').after(element('p', 'Development build. The landscape is still under review and not for release.', 'under-review'));
  get('title').textContent = game.title; get('lead').textContent = game.lead;
  for (const [k, what] of [['W A S D', 'Move'], ['Space', 'Jump; in the water, climb out'], ['Shift', 'Walk'], ['Mouse or arrows', 'Look around'], ['C', 'Look ahead'], ...game.keys, ['M', 'Sound on or off'], ['Esc or P', 'Menu, with the volume and the way out']] as const) { const dt = element('dt'), kbd = element('kbd', k); dt.append(kbd); get('keys').append(dt, element('dd', what)); }
}
