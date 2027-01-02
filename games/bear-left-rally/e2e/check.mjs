/**
 * Opens the built game in a real browser, lets the car drive, and looks at the pictures. Usage:
 *   node e2e/check.mjs [folder] [--gpu] [--backend=webgpu|webgl2] [--build=dist] [--light=evening] [--stage=frozen-fjord] [--only=start,..] [--whole] [--far=512]
 * Software drawing shows which backend really runs, and nothing about speed. `--whole` also drives the stage to its finish, and, when no stage is named, opens and drives every other one.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { COURSES } from '../src/sim/courses.ts';
import { files, launch, listen, options, seen, witness } from '../../../arctic-engine/e2e/browser.ts';

const o = options({ gpu: true, backend: ['webgpu', 'webgl2'], build: 'text', light: ['day', 'evening', 'dusk', 'night'], stage: COURSES.map((c) => c.id), only: 'text', whole: true, size: 'text', far: 'text' }), out = o.words[0] ?? 'test-results/check', backend = o.backend ?? 'webgpu', [width, height] = (o.size ?? '1280x720').split('x').map(Number);
mkdirSync(out, { recursive: true });
const site = await files(o.build ?? 'dist'), browser = await launch(chromium, { gpu: o.gpu, backend }), page = await browser.newPage({ viewport: { width, height } }), errors = [];
/** Name, and what happens before the picture. */
const VIEWS = {
  start: () => { rally.begin(); rally.drive(182); },
  road: () => { rally.put(300, 25); rally.drive(200); },
  slide: () => { rally.put(900, 22); rally.drive(70); rally.drive(34, { given: { gas: 1, wheel: 1, hand: true } }); },
  car: () => { rally.put(520, 18); rally.drive(50); rally.look(4.2, 2.4, 0.5); },
  // The bear behind the wheel, in a turn.
  driver: () => { rally.put(520, 14); rally.drive(50); rally.drive(14, { given: { gas: 0.6, wheel: 1 } }); rally.look(1.7, -2.1, 0.75); },
  face: () => { rally.put(520, 14); rally.drive(50); rally.look(1.35, 2.3, 0.85); },
  // Paint, shut lines and handle of a door, and the lamps.
  door: () => { rally.put(520, 14); rally.drive(50); rally.look(2.3, 0.1, 0.5); },
  lamps: () => { rally.put(520, 14); rally.drive(50); rally.look(0.9, 3.1, 0.6); },
  tail: () => { rally.put(1400, 24); rally.drive(90); rally.look(-4.4, -2.2, 0.9); },
  tracks: () => { rally.put(1960, 15); rally.drive(90); rally.look(-9, 3.4, 2.4); },
  cabin: () => { const b = rally.stage.solid.all.find((o) => o.kind === 'cabin'); rally.put(b ? b.s - 34 : 600, 8); rally.drive(20); },
  rack: () => { const b = rally.stage.solid.all.find((o) => o.kind === 'rack'); rally.put(b ? b.s - 15 : 600, 8); rally.drive(20); },
  ship: () => { rally.put(1500, 24); rally.drive(60); },
  bend: () => { rally.put(3100, 20); rally.drive(130); },
  // Heaps of ice behind a bend, a car that runs over the signs into one, and one that lies on its roof.
  heap: () => { const b = rally.stage.solid.all.find((o) => (o.kind === 'ice' || o.kind === 'rock') && o.s > 1000 && Math.abs(o.side) < 11); rally.put(b.s - 26, 16); rally.drive(20); },
  crash: () => { const b = rally.stage.solid.all.find((o) => (o.kind === 'ice' || o.kind === 'rock') && o.s > 1000 && Math.abs(o.side) < 11), c = rally.run.car; rally.put(b.s - 5, 0); const x = b.x - c.x, z = b.z - c.z, l = Math.hypot(x, z); Object.assign(c, { yaw: Math.atan2(x, z), vx: (x / l) * 15, vz: (z / l) * 15 }); rally.drive(50, { given: { gas: 1 } }); },
  // What a hit leaves on the car: the nose into a heap of ice, seen from before it, and then from the side and behind.
  broken: () => { rally.put(520, 14); rally.drive(50); rally.hurt(0.6, 1.9, 11); rally.hurt(-0.8, -0.1, 7); rally.hurt(0.5, -1.86, 9); rally.look(4.2, 2.4, 0.5); },
  nose: () => rally.look(3.4, -1.3, 0.35),
  flank: () => rally.look(0.4, 4, 0.6),
  stern: () => rally.look(-4, -1.6, 0.5),
  roof: () => { rally.put(700, 14); Object.assign(rally.run.car, { wr: 6, vy: 3 }); rally.drive(110, { given: {} }); rally.look(5, 3.4, 1.4); },
  // The ghost is a little braver, so it is ahead after some seconds. The film shows the same run from beside the road.
  ghost: () => { rally.rival(0.74); rally.drive(182 + 560, { brave: 0.5, every: 30 }); },
  // The whole stage without pictures, and then the page with the result.
  result: async () => { rally.rival(0.6); rally.drive(182 + 60 * 300, { brave: 0.66, every: 60 * 60 }); rally.hold(false); await new Promise((go) => { const look = () => (rally.phase === 'done' ? go() : setTimeout(look, 100)); look(); }); rally.hold(true); },
  film: () => { rally.begin(); rally.drive(182 + 420, { every: 60 }); rally.film(); rally.drive(182 + 330, { every: 30 }); },
  // The car slides along a low wall: the road must stay in sight.
  rubbing: () => { rally.put(rally.stage.solid.all.find((o) => o.joined && o.s > 1600)?.s ?? 1600, 0); const c = rally.run.car, a = c.yaw + 0.3; Object.assign(c, { yaw: a, vx: Math.sin(a) * 18, vz: Math.cos(a) * 18 }); rally.drive(36, { every: 2, given: { gas: 1 } }); },
  // Far beside the road, where the snow is deep.
  deep: () => { rally.beside(2500, 16); rally.drive(150, { given: { gas: 1 } }); },
  // The highest bridge: before it, on its crest, and from below; only where there is one.
  approach: () => { const [from] = rally.stage.bridges.at(-2) ?? [0]; rally.put(from - 75, 24); rally.drive(30); },
  crest: () => { const [from, to] = rally.stage.bridges.at(-2) ?? [0, 400]; rally.put((from + to) / 2 - 25, 24); rally.drive(60); },
  bridge: () => { const [from, to] = rally.stage.bridges.at(-2) ?? [0, 400]; rally.put((from + to) / 2 - 20, 24); rally.drive(30); rally.look(-120, -60, 2 - rally.run.car.y); },
  low: () => { const [from] = rally.stage.bridges[0] ?? [300]; rally.put(from - 20, 24); rally.drive(40); },
  // The open sea, from beside the road: waves on the rocks, and the nearest ferry; only where there is one.
  ferry: () => { const { car } = rally.run, { ferries } = rally.world.sea; rally.put(1290, 0); const near = () => ferries.ships.reduce((a, b) => (Math.hypot(a.x - car.x, a.z - car.z) < Math.hypot(b.x - car.x, b.z - car.z) ? a : b)), s = near(); rally.from([s.x + s.fx * 95 + s.fz * 70, 16, s.z + s.fz * 95 - s.fx * 70], [s.x, 7, s.z]); },
  surf: () => { rally.put(1290, 0); const c = rally.run.car, r = rally.world.sea.shore.rocks.filter((k) => k.much > 0.75).reduce((a, b) => (Math.hypot(a.x - c.x, a.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? a : b)); rally.drive(120); rally.from([r.x - r.tx * 16 - r.tz * 34, 5, r.z - r.tz * 16 + r.tx * 34], [r.x, 1.5, r.z], 5); },
  // A strong gust over the highest bridge, just before it is there, in it from behind, and from beside over the sea; only where the wind blows.
  gust: () => { rally.gust(1.2); },
  blown: () => { rally.gust(-1.2); },
  squall: () => { rally.gust(-0.6); const c = rally.run.car, w = rally.stage.wind; rally.from([c.x + 26, c.y + 14, c.z + 46], [c.x - w.x * 60, 4, c.z - w.z * 60], 0, 62); },
  drift: () => { rally.gust(-0.9, 1, 490); },
  calm: () => { rally.gust(-1.2, 0); },
  // The tunnel: its mouth, in it, before the roundabout, around the pillar, and out again; only where there is one.
  portal: () => { rally.put(rally.stage.tunnel.from - 62, 18); rally.drive(40); },
  tunnel: () => { rally.put(rally.stage.tunnel.from + 60, 24); rally.drive(60); },
  giveway: () => { rally.put(window.ring() - 39, 12); rally.drive(20); },
  roundabout: () => { rally.put(window.ring() + 7, 9); rally.drive(50); },
  pillar: () => { rally.put(window.ring() + 35, 9); rally.drive(50); rally.look(-9, 5, 1.1, 62); },
  out: () => { rally.put(rally.stage.tunnel.to - 46, 20); rally.drive(40); },
  // Where the walls of the cavern were measured: across it, its ring of lamps, the far mouth of the tunnel over the bridge, the bridge and the fjord from the air, and the closed mouth at its end.
  cavity: () => { rally.put(window.ring() + 4, 9); rally.drive(20); const { x, z } = rally.stage.tunnel.cavern, c = rally.run.car, l = Math.hypot(c.x - x, c.z - z); rally.from([x + ((c.x - x) / l) * 21, c.y + 2.2, z + ((c.z - z) / l) * 21], [x, c.y + 2.6, z], 0, 84); },
  highmouth: () => { const { to } = rally.stage.tunnel; rally.put(to + 90, 15); rally.drive(20); const p = rally.stage.road.pointAt(to + 80, 2), q = rally.stage.road.pointAt(to - 10, 0); rally.from([p.x, rally.stage.level(to + 80) + 2.4, p.z], [q.x, rally.stage.level(to) + 9, q.z], 0, 62); },
  fjordwide: () => { const [from, to] = rally.stage.bridges[0], m = rally.stage.road.pointAt((from + to) / 2, 0), p = rally.stage.road.pointAt(from + 250, -700); rally.put((from + to) / 2, 24); rally.drive(20); rally.from([p.x, 170, p.z], [m.x, 60, m.z], 0, 68); },
  shutmouth: () => { const { length } = rally.stage.road; rally.put(length - 90, 10); rally.drive(20); },
  shoreroad: () => { rally.put(430, 20); rally.drive(40); },
  // The bridge that hangs on cables: out of the tunnel onto it, from beside it, and from the water; only where there is one.
  onto: () => { const [from] = rally.stage.bridges[0]; rally.put(from - 12, 22); rally.drive(50); },
  gate: () => { const [from] = rally.stage.bridges[0]; rally.put(from + 50, 15); rally.drive(20); const p = rally.stage.road.pointAt(from + 42, 2), q = rally.stage.road.pointAt(from - 15, 0), y = rally.stage.level(from + 42); rally.from([p.x, y + 2, p.z], [q.x - 2, y + 5.5, q.z], 0, 62); },
  tower: () => { const [from] = rally.stage.bridges[0]; rally.put(from + 60, 15); rally.drive(20); const q = rally.stage.road.pointAt(from + 11, 0), p = rally.stage.road.pointAt(from + 190, -95), y = rally.stage.level(from + 11); rally.from([p.x, y + 6, p.z], [q.x, y + 10, q.z], 0, 34); },
  hanging: () => { const [from, to] = rally.stage.bridges[0]; rally.put((from + to) / 2, 24); rally.drive(20); const c = rally.run.car; rally.from([c.x - 250, c.y + 12, c.z - 190], [c.x, c.y - 4, c.z + 20], 0, 62); },
  under: () => { const c = rally.run.car; rally.put(rally.stage.bridges[0][0] + 150, 24); rally.drive(20); rally.from([c.x + 120, 7, c.z + 60], [c.x - 10, 28, c.z - 20], 0, 66); },
  // The wall of Trollstigen: a hairpin, out of it, the road up to the bridge of stone, the bridge and the waterfall from beside it, the whole wall from the valley, and the view down; only where there is one.
  hairpin: () => { rally.put(1790, 14); rally.drive(60); },
  leg: () => { rally.put(2100, 16); rally.drive(60); },
  tostone: () => { const [from] = rally.stage.bridges[0]; rally.put(from - 60, 14); rally.drive(40); },
  onstone: () => { const [from] = rally.stage.bridges[0]; rally.put(from - 4, 14); rally.drive(30); },
  stone: () => { const [from, to] = rally.stage.bridges[0]; rally.put((from + to) / 2, 10); rally.drive(20); const c = rally.run.car; rally.from([c.x + 34, c.y + 3, c.z - 62], [c.x, c.y - 9, c.z], 0, 55); },
  falls: () => { const [from, to] = rally.stage.bridges[0]; rally.put((from + to) / 2, 10); rally.drive(20); const c = rally.run.car; rally.from([c.x + 130, c.y - 60, c.z - 330], [c.x + 20, c.y - 50, c.z - 40], 0, 55); },
  // Where the photograph of Stigfossen was taken that the picture is compared with, the arch from below, and a row of guard stones from behind the car.
  stigfossen: () => { const [from] = rally.stage.bridges[0]; rally.put(from - 190, 10); rally.drive(20); const p = rally.stage.road.pointAt(from - 150, 0.6), q = rally.stage.road.pointAt(from - 100, -14); rally.from([p.x, rally.stage.level(from - 150) + 1.7, p.z], [q.x, rally.stage.level(from - 100) + 8, q.z], 0, 53); },
  arch: () => { const [from, to] = rally.stage.bridges[0]; rally.put((from + to) / 2, 10); rally.drive(20); const c = rally.run.car; rally.from([c.x + 32, c.y - 17, c.z - 40], [c.x + 2, c.y - 2, c.z], 0, 48); },
  leaps: () => { rally.put(4020, 10); rally.drive(20); const c = rally.run.car, y = (x, z) => rally.stage.bed.height(x, z); rally.from([-30, y(-30, 745) + 22, 700], [-82, y(-82, 800) - 12, 800], 0, 58); },
  blocks: () => { rally.put(890, 14); rally.drive(40); },
  wall: () => { rally.put(900, 14); rally.drive(20); const c = rally.run.car; rally.from([c.x, c.y + 45, c.z], [-10, 270, 480], 0, 62); },
  down: () => { rally.put(4800, 14); rally.drive(20); const c = rally.run.car; rally.from([c.x, c.y + 25, c.z], [150, 130, -500], 0, 66); },
  // The islands of Lofoten: the first long bridge and out over it, cabins on posts from the water, the racks of cod, the houses beside the road, and the peaks over the bay; only where houses were measured.
  islands: () => { const [from] = rally.stage.bridges[0]; rally.put(from - 150, 22); rally.drive(40); },
  over: () => { const [from, to] = rally.stage.bridges[0]; rally.put((from + to) / 2 - 30, 24); rally.drive(40); },
  posts: () => { const h = rally.stage.hills.found.houses.filter((o) => o.deck && o.w < 17 && rally.stage.bed.height(o.x, o.z) < 0).reduce((a, b) => (b.far < a.far ? b : a)), p = rally.stage.road.pointAt(rally.stage.road.locate(h.x, h.z).s), l = Math.hypot(h.x - p.x, h.z - p.z), x = (h.x - p.x) / l, z = (h.z - p.z) / l; rally.put(rally.stage.road.locate(h.x, h.z).s, 10); rally.drive(20); rally.from([h.x + x * 26 - z * 14, 3, h.z + z * 26 + x * 14], [h.x, 4, h.z], 0, 62); },
  cod: () => { const b = rally.stage.solid.all.filter((o) => o.kind === 'rack').reduce((a, c) => (Math.abs(c.side) < Math.abs(a.side) ? c : a)); rally.put(b.s - 25, 12); rally.drive(20); },
  village: () => { rally.put(3830, 18); rally.drive(40); },
  harbour: () => { rally.put(700, 18); rally.drive(20); const c = rally.run.car; rally.from([c.x + 90, 9, c.z + 60], [c.x + 60, 8, c.z - 260], 0, 62); },
  bay: () => { rally.put(2250, 20); rally.drive(20); const c = rally.run.car; rally.from([c.x - 60, 14, c.z + 120], [c.x + 200, 40, c.z - 300], 0, 66); },
  // The water of Hamnøy: the harbour with Olstinden in it, near where a photograph of the Scenic Routes was taken; the floating quay; the quay of Sakrisøya; a footbridge at Reine; the hall beside the road; and Reinebringen.
  mirror: () => { rally.put(560, 10); rally.drive(10); rally.from([-250, 4, 1440], [60, 60, 1120], 0, 62); },
  floating: () => { rally.put(560, 10); rally.drive(10); rally.from([-262, 6, 1482], [-318, 1, 1452], 0, 62); },
  pier: () => { rally.put(1800, 10); rally.drive(10); rally.from([95, 6, 395], [30, 4, 335], 0, 62); },
  planks: () => { rally.put(4650, 10); rally.drive(10); const { from: a, to: b } = rally.stage.hills.found.footbridges[0], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, l = Math.hypot(b[0] - a[0], b[1] - a[1]); rally.from([x + ((b[1] - a[1]) / l) * 24, 4.5, z - ((b[0] - a[0]) / l) * 24], [x, 2, z], 0, 62); },
  reinebringen: () => { rally.put(3830, 18); rally.drive(20); const c = rally.run.car, p = rally.stage.road.pointAt(4150); rally.from([c.x, c.y + 9, c.z], [p.x - 40, 120, p.z - 300], 0, 50); },
  seamr: () => { const c = rally.run.car; rally.put(3830, 18); rally.drive(20); const q = rally.stage.land; rally.from([c.x, c.y + 9, c.z], [q.x + q.w, 170, c.z - 420], 0, 24); },
  // The Atlantic road: the café at the start, heath and rock beside the road, the mountains behind the high bridge as the photographs have them, the houses among the islands, the fishing village on Håholmen from the last bridge, and all from above; only there.
  cafe: () => { rally.put(8, 0); const p = rally.stage.road.pointAt(64, 2), h = rally.stage.hills.found.houses.reduce((a, b) => (b.far < a.far ? b : a)); rally.from([p.x, rally.stage.level(64) + 2.2, p.z], [h.x, 7, h.z], 0, 56); },
  heath: () => { rally.put(1700, 24); rally.drive(40); },
  slabs: () => { rally.put(1700, 0); const p = rally.stage.road.pointAt(1712, -7), q = rally.stage.road.pointAt(1735, -24); rally.from([p.x, rally.stage.ground.height(p.x, p.z) + 1.7, p.z], [q.x, rally.stage.ground.height(q.x, q.z), q.z], 0, 62); },
  romsdal: () => { const [from, to] = rally.stage.bridges[2]; rally.put((from + to) / 2, 10); rally.drive(10); const p = rally.stage.road.pointAt((from + to) / 2, -210); rally.from([p.x, 7, p.z - 120], [p.x + 600, 90, p.z + 420], 0, 50); },
  homes: () => { rally.put(2680, 22); rally.drive(40); },
  home: () => { const h = rally.stage.hills.found.houses.filter((o) => o.kind < 190 && o.far < 100).reduce((a, b) => (b.far < a.far ? b : a)), s = rally.stage.road.locate(h.x, h.z).s, q = rally.stage.road.pointAt(s, 0), l = Math.hypot(h.x - q.x, h.z - q.z), p = { x: h.x + ((q.x - h.x) / l) * 17 + 9, z: h.z + ((q.z - h.z) / l) * 17 + 12 }; rally.put(s - 10, 8); rally.drive(10); rally.from([p.x, Math.max(h.ridge, rally.stage.ground.height(p.x, p.z) + 2), p.z], [h.x, h.eaves - 1.5, h.z], 0, 60); },
  holm: () => { const p = rally.stage.road.pointAt(3110, 0); rally.put(3100, 10); rally.drive(10); rally.from([p.x - 30, 15, p.z], [-700, 9, -2110], 0, 16); },
  skerries: () => { rally.put(2450, 22); rally.drive(10); const p = rally.stage.road.pointAt(2450), q = rally.stage.road.pointAt(1500); rally.from([p.x - 90, 95, p.z - 120], [q.x + 200, 0, q.z], 0, 60); },
  // Ørnevegen: the viewpoint from the car; from above it up the fjord to the Seven Sisters and to Geiranger at its head; the wall with its bends from the water; the gorge, the bends from above, the shore and the village from the finish; only there.
  eagle: () => { rally.put(815, 14); rally.drive(40); },
  sisters: () => { rally.put(872, 6); rally.drive(10); const c = rally.run.car; rally.from([c.x - 4, c.y + 4, c.z + 2], [-4450, 250, 1480], 0, 62); },
  head: () => { rally.put(900, 6); rally.drive(10); const c = rally.run.car; rally.from([c.x - 9, c.y + 7, c.z + 9], [1000, 130, 2100], 0, 62); },
  bends: () => { rally.put(3000, 14); rally.drive(20); rally.from([-500, 160, 1050], [120, 250, 0], 0, 62); },
  below: () => { rally.put(3590, 12); rally.drive(20); const c = rally.run.car; rally.from([c.x, c.y + 14, c.z], [180, 60, 420], 0, 66); },
  gorge: () => { rally.put(3930, 14); rally.drive(40); },
  shore: () => { rally.put(6150, 20); rally.drive(60); },
  quay: () => { rally.put(6300, 20); rally.drive(40); const c = rally.run.car; rally.from([c.x, c.y + 6, c.z], [1250, 30, 2100], 0, 50); },
  geiranger: () => { rally.put(930, 6); rally.drive(10); const c = rally.run.car; rally.from([c.x, c.y + 9, c.z], [1450, 30, 2600], 0, 18); },
  sister: () => { rally.put(872, 6); rally.drive(10); const c = rally.run.car; rally.from([c.x - 4, c.y + 4, c.z + 2], [-4450, 190, 1480], 0, 16); },
  platform: () => { rally.put(880, 8); rally.drive(10); rally.from([-567, 524, -566], [-596, 513, -594], 0, 56); },
  cliff: () => { rally.put(872, 6); rally.drive(10); rally.from([-3700, 190, 1900], [-4560, 190, 1440], 0, 44); },
  grande: () => { rally.put(5800, 12); rally.drive(20); const p = rally.stage.road.pointAt(5810), y = rally.stage.level(5810); rally.from([p.x, y + 16, p.z], [262, 8, 610], 0, 62); },
  farm: () => { rally.put(4040, 14); rally.drive(20); const p = rally.stage.road.pointAt(4060), y = rally.stage.level(4060); rally.from([p.x, y + 7, p.z], [235, 201, 165], 0, 62); },
  delta: () => { rally.put(872, 6); rally.drive(10); rally.from([-60, 130, 240], [265, 5, 640], 0, 50); },
  // Bergsbotn on Senja: the double bend below the lake and the viewpoint from the car, the viewpoint from the slope, the fjord over it, the head of the fjord, the settlement, the shore, and the whole of it from high over the water; only there.
  lakeside: () => { rally.put(330, 20); rally.drive(40); },
  senja: () => { rally.put(1180, 20); rally.drive(40); },
  belvedere: () => { const [x, z] = rally.stage.hills.found.deck[0], [u, v, y] = rally.stage.hills.found.deck[3]; rally.put(rally.stage.road.locate(u, v).s, 8); rally.drive(10); rally.from([x + 20, y + 3, z - 4], [(x + u) / 2, y, (z + v) / 2], 0, 62); },
  fjordward: () => { const [x, z, y] = rally.stage.hills.found.deck[3]; rally.put(rally.stage.road.locate(x, z).s, 8); rally.drive(10); rally.from([x - 9, y + 5, z + 13], [x + 330, 30, z - 900], 0, 62); },
  sweep: () => { rally.put(2350, 24); rally.drive(40); },
  headwater: () => { rally.put(3290, 22); rally.drive(40); },
  hamlet: () => { rally.put(4430, 22); rally.drive(40); },
  strand: () => { rally.put(5650, 28); rally.drive(40); },
  overview: () => { rally.put(2350, 20); rally.drive(10); rally.from([-400, 190, 300], [900, 60, -700], 0, 62); },
  // Sognefjellet: where the two photographs of the walls were taken; between high walls; a wall from close by, and from above; the lake and the peaks; the lodge; only there.
  walls: () => { rally.put(700, 20); rally.drive(40); const p = rally.stage.road.pointAt(685, 0), q = rally.stage.road.pointAt(785, 0), y = rally.stage.level(685); rally.from([p.x, y + 2, p.z], [q.x, y + 4, q.z], 0, 50); },
  cutting: () => { rally.put(1160, 20); rally.drive(50); },
  snowface: () => { const w = rally.stage.walls; let s = 800; while (w.high(s, -1) < 3.2) s++; rally.put(s - 4, 6); rally.drive(20); const p = rally.stage.road.pointAt(s - 5, 2.5), q = rally.stage.road.pointAt(s + 3, -6), y = rally.stage.level(s); rally.from([p.x, y + 1.7, p.z], [q.x, y + 1.7, q.z], 0, 60); },
  plateau: () => { rally.put(1160, 20); rally.drive(20); const p = rally.stage.road.pointAt(1100, 12), q = rally.stage.road.pointAt(1500, 0), y = rally.stage.level(1100); rally.from([p.x, y + 22, p.z], [q.x, y, q.z], 0, 60); },
  smorstabb: () => { rally.put(1160, 20); rally.drive(20); const p = rally.stage.road.pointAt(1100, 0), y = rally.stage.level(1100); rally.from([p.x, y + 12, p.z], [2000, 720, -9000], 0, 26); },
  scrape: () => { const w = rally.stage.walls; let s = 800; while (w.high(s, -1) < 3 || w.high(s + 25, -1) < 2) s++; rally.put(s, 22); rally.drive(75, { given: { gas: 0.5, wheel: -0.35 } }); },
  lodge: () => { rally.put(rally.stage.finish - 290, 18); rally.drive(50); },
  hytta: () => { const [, h] = rally.stage.hills.lodge, { s } = rally.stage.road.locate(h.x, h.z), p = rally.stage.road.pointAt(s - 30, -6); rally.put(s - 60, 5); rally.drive(10); rally.from([p.x, rally.stage.level(s) + 4, p.z], [h.x, h.foot + 3, h.z + 14], 0, 62); },
  // Gamle Strynefjellsvegen: the gravel under the car and close by, the guard stones from the car and from beside, the wall of stones below them, the lakes, the dust behind the car, and the pass from above; only on gravel.
  grit: () => { rally.put(1250, 18); rally.drive(60); },
  pebbles: () => { rally.put(1250, 0); const p = rally.stage.road.pointAt(1262, -0.4), q = rally.stage.road.pointAt(1267, 1.2), y = rally.stage.level(1262); rally.from([p.x, y + 1.1, p.z], [q.x, y, q.z], 0, 62); },
  guards: () => { rally.put(760, 18); rally.drive(60); },
  guard: () => { rally.put(790, 10); rally.drive(20); const p = rally.stage.road.pointAt(840, 0.6), q = rally.stage.road.pointAt(852, -3.4), y = rally.stage.level(845); rally.from([p.x, y + 1.3, p.z], [q.x, y + 0.3, q.z], 0, 62); },
  drywall: () => { const b = rally.stage.solid.all.filter((o) => o.kind === 'guard').map((o) => { const p = rally.stage.road.pointAt(o.s, Math.sign(o.side) * 6.5); return { s: o.s, side: Math.sign(o.side), deep: rally.stage.level(o.s) - rally.stage.bed.height(p.x, p.z) }; }).reduce((a, c) => (c.deep > a.deep ? c : a)); rally.put(b.s - 3, 8); rally.drive(10); const p = rally.stage.road.pointAt(b.s + 9, b.side * 15), q = rally.stage.road.pointAt(b.s, b.side * 4), y = rally.stage.level(b.s); rally.from([p.x, Math.max(rally.stage.ground.height(p.x, p.z) + 1.6, y - 1.5), p.z], [q.x, y - 1, q.z], 0, 62); },
  tarn: () => { rally.put(880, 0); const q = rally.stage.road.pointAt(905), c = { x: q.x, y: rally.stage.level(905) + 0.4, z: q.z }, { land, hills } = rally.stage, { all, square } = hills.lakes; let best = [0, 0], near = 1e9; for (const l of all) for (const [j, i0, i1] of l.rows) { const x = land.x + ((i0 + i1) / 2) * square, z = land.z + j * square, d = Math.hypot(x - c.x, z - c.z); if (i1 - i0 > 12 && d < near) { near = d; best = [x, z]; } } rally.from([c.x, c.y + 2.5, c.z], [best[0], c.y - 2, best[1]], 0, 66); },
  dust: () => { rally.put(1180, 27); rally.drive(110); const c = rally.run.car, s = Math.sin(c.yaw), k = Math.cos(c.yaw); rally.from([c.x + s * 9 + k * 3, c.y + 1.6, c.z + k * 9 - s * 3], [c.x - s * 8, c.y + 0.8, c.z - k * 8], 0, 62); },
  pass: () => { rally.put(2100, 18); rally.drive(20); const c = rally.run.car, p = rally.stage.road.pointAt(2500); rally.from([c.x, c.y + 45, c.z], [p.x, c.y - 5, p.z], 0, 62); },
  // Trees: where most of them stand, from behind the car; one from close by; and a wood from above the road; only where there are trees.
  wood: () => { rally.put(thick(), 18); rally.drive(40); },
  tree: () => { const s = thick(), b = rally.stage.solid.all.filter((o) => o.kind === 'tree' && Math.abs(o.s - s) < 150 && Math.abs(o.side) < 26 && o.r > 0.19).reduce((a, c) => (Math.abs(c.s - s) < Math.abs(a.s - s) ? c : a)), p = rally.stage.road.pointAt(b.s), l = Math.hypot(p.x - b.x, p.z - b.z), y = b.top - (b.r - 0.1) / 0.014; rally.put(b.s - 40, 10); rally.drive(10); rally.from([b.x + ((p.x - b.x) / l) * 9, y + 2.2, b.z + ((p.z - b.z) / l) * 9], [b.x, y + 3.6, b.z], 0, 62); },
  woods: () => { const s = thick(); rally.put(s, 18); rally.drive(20); const a = rally.stage.road.pointAt(s), b = rally.stage.road.pointAt(s + 120), y = rally.stage.ground.height(a.x, a.z); rally.from([a.x, y + 16, a.z], [b.x, rally.stage.ground.height(b.x, b.z) + 2, b.z], 0, 62); },
  finish: () => { rally.put(rally.stage.finish - 190, 26); rally.drive(150); },
};
/** Waits for the graphics card first: in software it is far behind. */
const picture = async (name) => { await page.evaluate(() => rally.settle()); await page.screenshot({ path: join(out, `${name}.png`), timeout: 180_000 }); };
/** Opens the page on a stage. */
const open = async (stage) => { await page.goto(`${site.url}/?debug&backend=${backend}&still&light=${o.light ?? 'evening'}&stage=${stage}${o.far ? `&far=${o.far}` : ''}`); await page.waitForFunction(() => window.rally?.graphics.ready || window.rally?.graphics.failure, null, { timeout: 600_000, polling: 500 }); const opened = await page.evaluate(() => rally.graphics), there = await page.evaluate(() => rally.stage.id); if (opened.failure) throw new Error(opened.failure); if (opened.backend !== backend) fail(`drawn with ${opened.backend}`); if (there !== stage) fail(`${there} instead of ${stage}`); return opened; };
/** The car drives the whole stage, with a picture now and then. */
const whole = async () => { const end = await page.evaluate(() => { rally.begin(); return rally.drive(60 * 400, { every: 60 * 20 }); }); console.log('whole', end); if (!end.finish) fail('the stage was not finished'); return end; };
let bad = 0; const fail = (why) => { bad++; console.error(`WRONG  ${why}`); };
/** Metres along the road where the most trees stand close by; 300 where there are none. */
await page.addInitScript(() => { window.ring = () => { const { road, tunnel } = rally.stage, c = tunnel.cavern; for (let s = tunnel.from; s < tunnel.to; s++) { const p = road.pointAt(s); if (Math.hypot(p.x - c.x, p.z - c.z) < 32) return s; } return tunnel.from; }; window.thick = () => { const many = new Map(); for (const b of rally.stage.solid.all) if (b.kind === 'tree' && b.s > 200 && b.s < rally.stage.finish - 200 && Math.abs(b.side) < 45) { const k = Math.round(b.s / 60); many.set(k, (many.get(k) ?? 0) + 1); } let best = 5, most = 0; for (const [k, n] of many) if (n > most) { most = n; best = k; } return best * 60; }; });
try {
  await witness(page); listen(page, (p) => errors.push(p)); const first = o.stage ?? COURSES[0].id, opened = await open(first); console.log(`${first}: ${opened.backend} on ${opened.gpu}`);
  const bridged = await page.evaluate(() => rally.stage.bridges.length > 0), tunnelled = await page.evaluate(() => !!rally.stage.tunnel), measured = await page.evaluate(() => !!rally.stage.tunnel?.cavern.measured), hung = await page.evaluate(() => rally.stage.hung), stone = await page.evaluate(() => rally.stage.stone), windy = await page.evaluate(() => !!rally.stage.wind), found = await page.evaluate(() => !!rally.stage.hills?.found), eagle = await page.evaluate(() => rally.stage.id === 'ornevegen'), senja = await page.evaluate(() => rally.stage.id === 'bergsbotn'), cut = await page.evaluate(() => !!rally.stage.walls), loose = await page.evaluate(() => !!rally.stage.gravel), wooded = await page.evaluate(() => rally.stage.solid.all.some((o) => o.kind === 'tree')), receipt = { opened, land: await page.evaluate(() => rally.land), views: {} };
  if (!o.only) await picture('menu');
  // From the menu. In software the numbers mean nothing; that there are some does.
  if (!o.only || o.only.split(',').includes('speed')) {
    await page.setViewportSize({ width: 160, height: 90 }); receipt.speed = await page.evaluate(async () => { await rally.measure(4); return document.getElementById('speed-words').textContent; }); console.log(receipt.speed); if (backend === 'webgpu' && !/the snow takes/.test(receipt.speed)) fail('the speed was not measured'); await page.setViewportSize({ width, height }); await page.waitForFunction((w) => innerWidth === w && document.getElementById('view').width === w, width);
  }
  for (const [name, run] of Object.entries(VIEWS)) {
    if ((o.only && !o.only.split(',').includes(name)) || (['approach', 'crest', 'bridge', 'low', 'ferry', 'surf'].includes(name) && (!bridged || hung || stone)) || (['ferry', 'surf'].includes(name) && found) || (['islands', 'over', 'posts', 'cod', 'village', 'harbour', 'bay'].includes(name) && !(found && bridged)) || (['mirror', 'floating', 'pier', 'planks', 'reinebringen', 'seamr'].includes(name) && o.stage !== 'hamnoy') || (['hairpin', 'leg', 'tostone', 'onstone', 'stone', 'falls', 'stigfossen', 'arch', 'leaps', 'blocks', 'wall', 'down'].includes(name) && !(stone && bridged)) || (['eagle', 'sisters', 'head', 'bends', 'below', 'gorge', 'shore', 'quay', 'geiranger', 'sister', 'platform', 'cliff', 'grande', 'farm', 'delta'].includes(name) && !eagle) || (['lakeside', 'senja', 'belvedere', 'fjordward', 'sweep', 'headwater', 'hamlet', 'strand', 'overview'].includes(name) && !senja) || (['walls', 'cutting', 'snowface', 'plateau', 'smorstabb', 'scrape', 'lodge', 'hytta'].includes(name) && !cut) || (['wood', 'tree', 'woods'].includes(name) && !wooded) || (['grit', 'pebbles', 'guards', 'guard', 'drywall', 'tarn', 'dust', 'pass'].includes(name) && !loose) || (['gust', 'blown', 'squall', 'calm', 'drift'].includes(name) && !windy) || (['onto', 'gate', 'tower', 'hanging', 'under'].includes(name) && !hung) || (['cavity', 'highmouth', 'fjordwide', 'shutmouth', 'shoreroad'].includes(name) && !measured) || (name === 'pillar' && measured) || (['portal', 'tunnel', 'giveway', 'roundabout', 'pillar', 'out'].includes(name) && !tunnelled)) continue; const t = Date.now();
    if (name !== 'start') await page.evaluate(() => { if (rally.phase !== 'run') rally.begin(); }); await page.evaluate(run); await picture(name); receipt.views[name] = await page.evaluate(() => ({ s: rally.run.s, tick: rally.run.tick, x: rally.run.car.x, z: rally.run.car.z, resets: rally.run.resets })); console.log(name, JSON.stringify(receipt.views[name]), `${((Date.now() - t) / 1000).toFixed(1)} s`);
  }
  // With real keys and the clock of the page, in a small window and without the ground, which software draws too slowly to drive on.
  if (!o.only || o.only.split(',').includes('keys')) {
    await page.setViewportSize({ width: 160, height: 90 }); await page.evaluate(() => { rally.world.ground.root.visible = false; document.getElementById('menu').hidden = false; document.getElementById('start').focus(); }); await page.keyboard.press('Enter'); await page.evaluate(() => rally.hold(false)); await page.keyboard.down('KeyW');
    await page.waitForFunction(() => rally.run.tick > 90, null, { timeout: 360_000, polling: 300 }).catch(() => {}); const going = await page.evaluate(() => ({ phase: rally.phase, speed: Math.hypot(rally.run.car.vx, rally.run.car.vz), tick: rally.run.tick })); await page.keyboard.up('KeyW');
    await page.keyboard.press('Escape'); const paused = await page.evaluate(() => rally.phase); receipt.keys = { ...going, paused }; console.log('keys', JSON.stringify(receipt.keys)); if (going.phase !== 'run' || going.speed < 5 || paused !== 'paused') fail('the keys do not drive the car'); await page.evaluate(() => { rally.hold(true); rally.world.ground.root.visible = true; });
  }
  if (o.whole) receipt.whole = await whole();
  if (o.whole && !o.stage) { receipt.stages = {}; for (const { id } of COURSES.slice(1)) { const t = Date.now(); await open(id); await page.evaluate(VIEWS.start); await picture(`stage-${id}`); receipt.stages[id] = await whole(); console.log(id, `${((Date.now() - t) / 1000).toFixed(1)} s`); } }
  receipt.witness = await seen(page); receipt.errors = errors; if (errors.length) fail(errors.join('\n')); writeFileSync(join(out, 'receipt.json'), JSON.stringify(receipt, null, 1)); console.log(JSON.stringify(receipt.witness));
} finally { await browser.close(); site.stop(); }
if (bad) process.exitCode = 1; else console.log('Good');
