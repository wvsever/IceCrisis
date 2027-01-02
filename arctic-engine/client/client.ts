/** Runs a game on foot: opens the graphics, keeps the steps and the pictures going, and ties the parts together. */
import { FACTORY_LAMP_EXPOSURE } from '../land/landscape.ts';
import type { LightState } from '../sky/state.ts';
import { DUSK, GOLDEN, NIGHT } from '../sky/states.ts';
import { MathUtils, PerspectiveCamera } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { recovery } from '../gpu/recovery.ts';
import { prepare } from '../gpu/prepare.ts';
import { openPicture, partsWithout } from '../picture/picture.ts';
import { describe, openGraphics, type Graphics, type Requested } from '../gpu/renderer.ts';
import { ticket } from '../net/connection.ts';
import type { Pose } from '../net/pilot.ts';
import { DT, floeOf, TOP } from '../sim/floes.ts';
import type { Walker } from '../sim/walker.ts';
import { loadModels, type Models } from './assets.ts';
import { BearView } from '../creatures/bear.ts';
import { Follow } from './follow.ts';
import type { Game, Scene, World } from './game.ts';
import { Hud } from './hud.ts';
import { Input } from './input.ts';
import { invited, Lobby } from './lobby.ts';
import { Pace } from '../debug/pace.ts';
import { build, get } from './page.ts';
import { Session } from './session.ts';
import { Sound } from './sound.ts';
import { Stage } from './stage.ts';
import { swellAt } from './swell.ts';
import './style.css';

/** Times of day that the address can ask for, to see the game in them: ?light=night. Without it, it is the clear day of the game. */
const TIMES: Partial<Record<string, LightState>> = { golden: GOLDEN, dusk: DUSK, night: NIGHT };

export type { Actor, Game, Meter, Scene } from './game.ts';
const { clamp } = MathUtils;
/** Where a development build keeps its landscape, seen from the page. */
const CONTENT = 'content/package/';

export function run<W extends World, T, S, R>(game: Game<W, T, S, R>) {
  const query = new URLSearchParams(location.search), debug = query.has('debug'), sound = new Sound(), calmly = matchMedia('(prefers-reduced-motion: reduce)');
  const asked = debug ? query.get('backend') : null, requested: Requested = asked === 'webgpu' || asked === 'webgl2' ? asked : 'auto';
  build(game);
  let graphics: Graphics | null = null, stage: Stage | null = null, models: Models | null = null, frames = 0, failure = '', fault = '', land: unknown = null, now = 0;
  const camera = new PerspectiveCamera(58, 1, 0.1, 2200), views = new Map<string, BearView>(), demo = game.demo(), { openLand } = game, follow = new Follow(camera), hud = new Hud(camera, sound);

  const session: Session<W, T, S, R> = new Session(game, {
    note: (s) => lobby.note(s), entered: (code) => { get('code').textContent = code; lobby.note(''); }, seated: (mine) => follow.watch(Math.max(0, mine)),
    phase: (before) => { hud.renew(); lobby.aside(false); lobby.phase(before, (good) => sound.play(good ? 'win' : 'lose')); }, room: () => lobby.draw(),
    ping: (from, what, x, z) => hud.ping(from, what, x, z, session.player(from)?.name ?? '', now), net: (text) => { get('net').textContent = text; }, ended: quit,
  });
  const lobby = new Lobby(game, session, {
    enter, quit, retry: () => { forget(); location.reload(); }, release: () => input.held.clear(), touched: () => sound.start(), volume: (part) => { sound.level = part; },
  });
  const input = new Input(() => get('view'), {
    playing: () => session.playing, away: () => lobby.away, aside: (on) => lobby.aside(on), touched: () => sound.start(), ping: (what) => session.send({ t: 'ping', what }),
    mute: () => { sound.mute(!sound.muted); hud.say(sound.muted ? 'Sound off' : 'Sound on'); }, watch: (step) => { if (!isOut()) return false; watch(step); return true; }, skip: () => { if (alone()) session.send({ t: 'skip' }); }, turn: (x, y) => { follow.turn(x, y); follow.free = 2.5; },
  });
  function quit() { session.leave(); lobby.closed(); }
  function enter(code: string | null) { if (failure) return; const name = lobby.name(); quit(); lobby.note('Connecting…'); session.join(code, name); }
  const actors = () => (session.pilot?.world ? game.actors(session.pilot.world) : []), watch = (step: number) => follow.next(step, actors(), session.room?.slots.length ?? 0);
  /** No player is left in the game, and this one is the host. */
  const alone = () => { const { room } = session, all = actors(); return !!room && session.playing && room.host === session.me && room.slots.every((id, n) => id < 0 || !!all[n]?.hidden); };
  const isOut = () => { const mine = session.pilot?.mine ?? -1; return mine < 0 || !!actors()[mine]?.hidden; };

  // Graphics that go away: a reload brings everything back, the bear as well, as the server keeps it.
  const { lost, avoid, forget } = recovery({ key: 'graphics-losses', memory: 60_000, requested, backend: () => graphics?.backend ?? null, stopped(why, reload) {
    if (failure) return; failure = why; console.warn(`Graphics lost: ${why}`);
    if (reload) { location.reload(); return; }
    graphics?.close(); lobby.trouble = 'The graphics stopped working. Close other programs and try again.'; lobby.note(''); get('menu').hidden = get('retry').hidden = false;
  } });
  // The last pass, or without some of it to measure what that costs. It gets no air, so it has no rays: those need the shadows of clouds.
  const off = (part: string) => debug && query.get(part) === '0', lastPass = off('picture') ? {} : { smooth: false, opened: (r: WebGPURenderer) => { openPicture(r, { over: !off('over'), parts: partsWithout(off), apart: debug && query.has('apart'), fine: debug && query.has('fine') }); } };
  const opening = openGraphics(get('view') as HTMLCanvasElement, requested, avoid, lastPass);

  /** On which side of the camera a place lies; less so when it is very near, where ears can hardly tell. */
  const side = (x: number, z: number) => { const e = camera.matrixWorld.elements, dx = x - camera.position.x, dz = z - camera.position.z; return clamp((dx * e[0]! + dz * e[2]!) / (Math.hypot(dx, dz) + 2), -1, 1) * 0.85; };

  // The picture.
  /** Pictures that may be on their way to the screen at once, how many are, and the time since the last one was begun. */
  const AHEAD = 3; let waiting = 0, undrawn = 0;
  let last = performance.now(), due = 0, wet: boolean[] = [], flying: boolean[] = [], pulls: number[] = [], shownFor: object | null = null;
  const pace = new Pace(), ratio = () => Math.max(0.6, Math.min(devicePixelRatio, 1.5) * 0.8 ** pace.level), quality = () => 0.75 ** pace.level;
  function resize() { hud.resize(); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (graphics) { graphics.renderer.setPixelRatio(ratio()); graphics.renderer.setSize(innerWidth, innerHeight, false); } }
  addEventListener('resize', resize); resize();

  /** For pictures to compare: a world, a moment and a place to look from, held still. */
  let still: { world: W; now: number; eye: [number, number, number]; at: [number, number, number]; fov?: number } | null = null;
  function frame(stamp: number) {
    requestAnimationFrame(frame);
    const real = Math.min(0.25, Math.max(0, (stamp - last) / 1000)), { pilot, room } = session; last = stamp; now += real;
    input.poll(real);
    if (pilot) { due += real; for (; due >= DT; due -= DT) session.tick(input.keys(follow.yaw)); pilot.settle(real); }
    if (!stage || !graphics || !models || failure) return;
    // Pictures that the graphics card has not begun yet would only come later and later. The game itself goes on without them, and so does the page.
    undrawn += real; if (waiting >= AHEAD) return; const seconds = Math.min(0.25, undrawn); undrawn = 0;
    // A graphics card that cannot keep up draws fewer pixels and less snow, never less ice.
    if (document.hasFocus() && seconds && pace.feed(seconds)) resize();
    if (still) now = still.now; const live = still ? null : pilot?.world ?? null, world = live ?? still?.world ?? demo, part = live ? due / DT : 1, all = game.actors(world), field = game.field(world), mine = live ? pilot!.mine : -1, tick = world.tick - 1 + part, calm = calmly.matches;
    if (live && all[follow.watched]?.hidden && isOut()) watch(1);
    const lift = (w: Walker) => { const f = w.on ? floeOf(field, w.on) : null, sea = swellAt(w.x, w.z, now); return f ? (w.mode === 'climb' ? stage!.ice.bob(field, f, tick, now) * clamp((w.y + 0.4) / 0.9, 0, 1) + sea * clamp((TOP - w.y) / 0.9, 0, 1) : stage!.ice.bob(field, f, tick, now)) : w.mode === 'air' ? 0 : sea; };
    const poseOf = (n: number): Pose => (live ? pilot!.pose(n, part) : all[n]!.walker);
    all.forEach((a, n) => {
      const id = `${n}:${a.size}:${n === mine}`; let v = views.get(id); if (!v) { for (const [k, o] of views) if (k.startsWith(`${n}:`)) { stage!.scene.remove(o.root); o.dispose(); views.delete(k); } v = new BearView((a.cub && models!.cub) || models!.bear, a.size, n === mine || (!live && n === 0)); views.set(id, v); stage!.scene.add(v.root); }
      v.root.visible = !a.hidden; if (a.hidden) return; const w = a.walker, p = poseOf(n), near = clamp(1.2 - Math.hypot(p.x - camera.position.x, p.z - camera.position.z) / 34, 0, 1);
      v.update(w, p, lift(w), a.climbs, seconds);
      // The others are softer than your own bear, and on their side.
      const heard = (name: 'step' | 'land' | 'stroke') => (n === mine ? sound.play(name, near) : sound.play(name, near ** 2 * 0.6, side(p.x, p.z)));
      stage!.tracks.follow(v, w, a.size, stage!.ice, field, tick, seconds);
      if (v.stepped && w.mode === 'ground') { heard('step'); if (Math.hypot(w.vx, w.vz) > 4 && near > 0.3) stage!.bursts.add(p.x, TOP + 0.03, p.z, 0.22, true); }
      const inWater = w.mode === 'swim' || w.mode === 'out'; if (inWater && wet[n] === false) { stage!.splash(p.x, 0, p.z, 0.95 * a.size); sound.play('splash', near, side(p.x, p.z)); } wet[n] = inWater;
      if (flying[n] && w.mode === 'ground') { heard('land'); stage!.bursts.add(p.x, TOP + 0.03, p.z, 0.3, true); } flying[n] = w.mode === 'air';
      if (w.mode === 'swim' && now > (pulls[n] ?? 0)) { pulls[n] = now + 0.75; if (Math.hypot(w.vx, w.vz) > 0.5) heard('stroke'); }
    });
    for (const [k, v] of views) if (Number(k.split(':')[0]) >= all.length) { stage.scene.remove(v.root); v.dispose(); views.delete(k); }

    const { watched } = follow; if (live && all[watched]) follow.behind(poseOf(watched), all[watched].walker, watched === mine, input.held, seconds); else follow.around(game.look, now, calm);
    if (still) follow.hold(still.eye, still.at, still.fov);
    camera.updateMatrixWorld();
    const wide = get('menu').hidden || innerWidth < 900 ? 0 : get('menu').clientWidth; if (wide) camera.setViewOffset(innerWidth + wide, innerHeight, 0, 0, innerWidth, innerHeight); else if (camera.view?.enabled) { camera.aspect = innerWidth / innerHeight; camera.clearViewOffset(); } // The offset had changed the shape of the picture.

    // Another match has other ice, though its floes may have the same numbers.
    const owner = live ? pilot : still; if (owner !== shownFor) { stage.ice.clear(); stage.tracks.clear(); shownFor = owner; }
    stage.ice.update(field, tick, now, seconds, calm); stage.tracks.update(field, stage.ice, tick, now, camera.position); stage.water.shore.update(field, tick, camera.position); stage.update(now, seconds, camera, follow.focus, game.storm(world), quality()); sound.storm(game.storm(world));
    hud.begin(now); const player: Scene<W, R>['player'] = (n) => (room ? session.player(room.slots[n]) : undefined), scene: Scene<W, R> = { world, room, mine, watched, models, stage, sound, seconds, now, pose: poseOf, player, lift, side, alone: alone(), tag: hud.tag, big: hud.big };
    game.draw(scene);
    if (live && session.playing) { hud.match(world.tick, field, all, mine, poseOf, player); hud.show(seconds, () => game.hud(scene), isOut); }
    hud.end();
    try { stage.render(camera); frames++; const { queue } = (graphics.renderer.backend as { device?: GPUDevice }).device ?? {}; if (queue) { waiting++; const done = () => { waiting--; }; queue.onSubmittedWorkDone().then(done, done); } } catch (e) { console.error(e); lost('The game could not be drawn.'); }
    if (frames === 3) { lobby.settled = true; lobby.draw(); if (!session.room) lobby.note(''); }
  }

  async function show() {
    // Someone who comes back is announced first: getting everything ready can keep the page busy for longer than the server keeps a bear.
    if (invited() && ticket(game.id, invited()!)) await Promise.race([session.welcome, new Promise((done) => setTimeout(done, 3000))]);
    lobby.note('Loading…'); const loading = loadModels(game.models); loading.catch(() => {});
    const g = graphics = await opening; void g.lost.then((why) => lost(why)); g.faults((what) => { fault ||= what; if (frames < 3) lost(what); }); resize();
    const hour = TIMES[query.get('light') ?? ''], s = new Stage(g.renderer, (openLand && game.land.sun) || game.sun, { night: !!hour }), m = await loading; if (hour) s.become(hour); await game.furnish(s, m);
    if (openLand) { lobby.note('Loading the landscape…'); const l = await openLand(new URL(CONTENT, document.baseURI).href, { at: game.land.at, eyes: game.land.eyes, keep: game.land.keep, far: game.land.far, scale: g.backend === 'webgpu' ? 1 : 2, structures: { lampExposure: FACTORY_LAMP_EXPOSURE, castShadows: true }, shadows: 90 }); s.wide(l, camera, game.land.middle, (query.has('debug') && Number(query.get('far'))) || undefined); land = l.receipt; }
    s.ice.onBreak = (x, z, r) => { const d = Math.hypot(x - camera.position.x, z - camera.position.z); sound.play('break', clamp(1.1 - d / 60, 0, 1), side(x, z)); if (d < 60) for (let k = 0; k < 3; k++) s.splash(x + (Math.random() - 0.5) * r, 0.1, z + (Math.random() - 0.5) * r, 1.6, true); };
    s.ice.onCrack = (x, z) => sound.play('crack', clamp(1 - Math.hypot(x - camera.position.x, z - camera.position.z) / 45, 0, 1) * 0.8, side(x, z));
    // Everything that may appear is made ready first, so nothing holds up the game later.
    const bears = game.actors(demo).slice(0, 2).map((a, n) => { const v = new BearView((a.cub && m.cub) || m.bear, a.size, n === 0); s.scene.add(v.root); return v; }); s.ice.update(game.field(demo), 0, 0, 0, true); s.tracks.update(game.field(demo), s.ice, 0, 0, camera.position); s.water.shore.update(game.field(demo), 0, camera.position); s.update(0, 0, camera, follow.focus, 0.5, 1); s.bursts.add(0, 0, 0, 1);
    await prepare(g.renderer, s.scene, camera, s.scene); for (const v of bears) { s.scene.remove(v.root); v.dispose(); }
    stage = s; models = m;
  }
  requestAnimationFrame(frame);
  show().catch((e: unknown) => { if (failure) return; console.error(e); failure = e instanceof Error ? e.message : String(e); lobby.trouble = graphics && openLand ? `The landscape of this development build could not be used: ${failure}` : graphics ? 'The game could not be loaded. Reload the page to try again.' : 'This browser cannot draw the game. Turn on hardware acceleration, or use a current version of Chrome, Edge or Firefox.'; lobby.note(''); quit(); for (const id of ['enter', 'fresh']) (get(id) as HTMLButtonElement).disabled = true; });
  // Back after a reload: straight to the bear that is waiting.
  const back = invited(); if (back && ticket(game.id, back)) enter(back);
  if (debug) (window as unknown as { game: unknown }).game = {
    get room() { return session.room; }, get still() { return still; }, set still(v: typeof still) { still = v; frames = 0; }, get me() { return session.me; }, get pilot() { return session.pilot; }, get camera() { return camera; }, turn: (x: number, y: number) => follow.turn(x, y), get stage() { return stage; }, get renderer() { return graphics?.renderer; },
    get graphics() { return { backend: null, requested, reason: '', gpu: '', ...(graphics && describe(graphics)), frames, failure, fault, ratio: ratio(), quality: quality(), land }; },
    /** Plays by itself, for checks. */ press: (codes: string[]) => { input.held.clear(); for (const c of codes) input.held.press(c); }, face: (a: number) => { follow.yaw = a; follow.free = 9; }, get pitch() { return follow.pitch; }, set pitch(v: number) { follow.pitch = v; },
  };
}
