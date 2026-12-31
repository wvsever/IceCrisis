/** The landscape of Icebreaker Passage: pack ice at dusk, a ship under way in the lead with a camp beside it, and drifting ice, old ice and a settlement on the way back. */
import { CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { PASSAGE } from '../sim/passage.ts';
import { Air, type Flight } from './air.ts';
import { hung } from './banner.ts';
import { breathe } from '../../../../arctic-engine/gpu/breathe.ts';
import { lighthouse } from './coast.ts';
import { Floes } from './floes.ts';
import { chunk, plate } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { Kit, shade, slab, TAR, Yard } from '../../../../arctic-engine/built/kit.ts';
import { lampBodies } from './lamp-bodies.ts';
import { DUSK } from '../../../../arctic-engine/sky/states.ts';
import { Lamps, type Lamp as Shine } from './lamps.ts';
import { mountains } from '../../../../arctic-engine/land/mountain.ts';
import { SLOPES } from './slopes.ts';
import { openObjects, type Objects } from './passage-objects.ts';
import { CAMP, HAVEN, isFloe, isShip, LAMPS, LIGHT, OLD_ICE, SETTLEMENT, SHIP_LAMPS, SIZES, SPOTS, type Lamp, type Spot, type Thing, WINTER } from './passage-plan.ts';
import { gantry } from './quays.ts';
import { bedded, rockSurface, seated, skerry } from '../../../../arctic-engine/land/rocks.ts';
import type { Setting } from './setting.ts';
import { Brash } from './brash.ts';
import { Smoke } from './smoke.ts';
import { Wash } from './wash.ts';

const { bank, between, LENGTH, movingAt, nearest, pointAt } = PASSAGE;
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 1 in a part of the lap, which may lie across the start, 0 outside it, with soft ends. */
const within = (s: number, from: number, to: number, soft = 9) => { const half = ((to - from) * LENGTH) / 2; return 1 - smooth(half - soft, half + soft, Math.abs(between(((from + to) / 2) * LENGTH, s))); };
const inPart = (s: number, side: number, [from, to, way]: readonly [number, number, number]) => (side === way ? within(s, from, to) : 0);
/** What each thing takes up, as a line with room around it. */
const ROOM = SPOTS.map(({ thing, x, z, turn }) => { const [w, a, b] = SIZES[thing], long = Math.max(a, b), half = Math.max(0, long - w); return { x, z, ax: Math.sin(turn), az: Math.cos(turn), half, r2: (Math.min(w, long) + 3) ** 2 }; });
const covers = (o: (typeof ROOM)[number], x: number, z: number, r2: number) => { const dx = x - o.x, dz = z - o.z, k = Math.max(-o.half, Math.min(o.half, dx * o.ax + dz * o.az)); return (dx - o.ax * k) ** 2 + (dz - o.az * k) ** 2 < r2; };
/** Here loose ice makes room: for the feet of the gate and the landing place of the settlement. */
const OPEN = [[0, 1, 5], [0, -1, 5], [0.75, -1, 6]] as const;

/** The light of a lamp of the plan. The narrow beams show in the cold air; those of the ship look slowly around, and that of the lighthouse goes round. */
const lightOf = (l: Lamp, n: number): Shine => ({
  at: [l.x, l.y, l.z], colour: l.colour, strength: l.strength, reach: l.reach, ...(l.to ? { aim: l.to, cone: l.cone ?? 0.85 } : {}),
  // A lamp on a flag pole would burn a hole in the flag beside it, so it is only seen.
  ...(l.kind === 'ramp' ? { faint: true, halo: 1.1 } : l.kind === 'search' ? { beam: 1.7, sweep: [0.2, 17 + (n % 2) * 6, (n % 2) * 0.5] as const, halo: 5 } : l.kind === 'beacon' ? { aim: [1, -0.03, 0] as const, cone: 0.05, beam: 1.2, turns: 12, halo: 5 } : l.kind === 'flood' ? {} : { halo: 0.5 + l.size * 4 }),
});

let objects: Objects | null = null;
export const PASSAGE_SETTING: Setting = {
  course: PASSAGE, light: DUSK, quay: () => 0,
  // The settlement stands on a low shore, not on ice.
  stony: (s, side) => 0.62 * inPart(s, side, SETTLEMENT),
  level: (s, side) => Math.max(inPart(s, side, CAMP), inPart(s, side, SETTLEMENT), 0.9 * inPart(s, side, HAVEN), ...WINTER.map((o) => 0.45 * inPart(s, side, o))),
  deepIce: (s) => Math.max(0.3, within(s, ...OLD_ICE, 6)),
  // Its second row stands higher than the first.
  raise: (s, side, inland) => inPart(s, side, SETTLEMENT) * (0.5 * smooth(3, 9, inland) + 1.9 * smooth(13, 38, inland)),
  isOpen: (s, side) => OPEN.some(([part, way, room]) => way === side && Math.abs(between(part * LENGTH, s)) < room),
  isTaken: (x, z) => Math.hypot(x - LIGHT.x, z - LIGHT.z) < 13 || ROOM.some((o) => covers(o, x, z, o.r2)),
  isBuilt: (x, z) => { const p = nearest(x, z); return p.far < 30 || (p.far < 58 && inPart(p.s, p.side, CAMP) + inPart(p.s, p.side, SETTLEMENT) > 0.1) || Math.hypot(x - LIGHT.x, z - LIGHT.z) < 34 || ROOM.some((o) => covers(o, x, z, (Math.sqrt(o.r2) + 14) ** 2)); },
  async load() { objects ??= await openObjects(SLOPES); },
  async build({ noise, height, banner, renderer, spray, waves }) {
    const root = new Group(), show = (g: BufferGeometry, m: Material, shadow = true) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = shadow; root.add(o); return o; };
    const many = (g: BufferGeometry, m: Material, at: readonly Matrix4[]) => { if (!at.length) return; const o = new InstancedMesh(g, m, at.length); at.forEach((p, n) => o.setMatrixAt(n, p)); o.castShadow = o.receiveShadow = true; root.add(o); };
    const up = new Vector3(0, 1, 0), stood = (x: number, y: number, z: number, turn: number, w = 1, h = w, d = w) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(up, turn), new Vector3(w, h, d));
    let seed = 41; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    root.add(mountains({ sun: DUSK.sun, open: Math.atan2(DUSK.sun.z, DUSK.sun.x) })); await breathe();

    // Everything of the plan, by kind.
    const kinds = new Map<Thing, Spot[]>(); for (const p of SPOTS) kinds.set(p.thing, [...(kinds.get(p.thing) ?? []), p]);
    for (const [thing, spots] of kinds) { root.add(await objects!.place(thing, spots.map((p) => stood(p.x, p.y ?? height(p.x, p.z), p.z, p.turn)), height)); await breathe(); }
    // Broken ice that the winter pushed up around the ships that lie fast.
    const slabs: Matrix4[][] = [[], [], []], lean = new Quaternion(), axis = new Vector3();
    for (const p of SPOTS) if (p.y !== undefined) {
      const [w, front, back] = SIZES[p.thing], n = Math.round((front + back) * 2.4), c = Math.cos(p.turn), i = Math.sin(p.turn);
      for (let k = 0; k < n; k++) {
        // The hull narrows towards the bow, and the ice follows it.
        const side = k % 2 ? 1 : -1, t = random(), long = -back + (front + back) * t, size = (0.5 + random() ** 1.7 * 1.9) * Math.min(1, w / 6), wide = w * 0.93 * (t > 0.68 ? Math.sqrt(Math.max(0, 1 - ((t - 0.68) / 0.32) ** 2)) : 1), out = side * (wide + size * 0.32 + random() ** 2 * 1.6), x = p.x + out * c + long * i, z = p.z - out * i + long * c;
        lean.setFromAxisAngle(axis.set(Math.cos(k * 2.4), 0, Math.sin(k * 2.4)), 0.2 + random() * 0.8); slabs[k % 3]!.push(new Matrix4().compose(new Vector3(x, height(x, z) + size * 0.1, z), lean, new Vector3(size, 0.7 + size * 0.4, size)));
      }
    }
    [plate(12, 8, 0.24), plate(41, 9, 0.44), chunk(14)].forEach((g, n) => many(g, iceMaterial(noise, { light: 0xc8dfe6, deep: 0x5597b6, glow: 0.07 }), slabs[n]!)); await breathe();

    // Boulders on the shore of the settlement.
    const rock = iceMaterial(noise, { light: 0x8d867d, deep: 0x3a3837, glow: 0, rough: 0.6, snow: 0.95, geology: rockSurface }), stones: Matrix4[][] = [[], [], []];
    for (let s = (SETTLEMENT[0] - 0.01) * LENGTH; s < (SETTLEMENT[1] + 0.01) * LENGTH; s += 0.8) {
      if (random() > 0.75) continue; const size = 0.3 + random() ** 2 * 1.2, off = 0.6 + size * 0.9 + random() ** 2 * 5, tall = size * (0.55 + random() * 0.4), p = pointAt(s, -(bank(s, -1).edge + off)), here = nearest(p.x, p.z);
      if (here.far - bank(here.s, here.side).edge < 0.3 + size || ROOM.some((o) => covers(o, p.x, p.z, (Math.sqrt(o.r2) - 2 + size) ** 2))) continue;
      const y = seated(height, p.x, p.z, size * 1.1, tall); if (y !== null) stones[Math.floor(random() * 3)]!.push(stood(p.x, y, p.z, random() * 6, size * 1.1, tall, size));
    }
    [2, 9, 15].forEach((n, k) => many(bedded(n), rock, stones[k]!));

    // The gate over the start: the gantry of the race, here on beams that spread its weight on the ice. The banner hangs high, so that the ship is seen below it.
    const start = pointAt(0), gate = new Group(), turn = Math.atan2(start.tx, start.tz), yard = new Yard(400), crib = new Kit(), way = start.tx; gate.add(hung(banner, 1.55)); gate.position.set(start.x, 0, start.z); gate.rotation.y = turn; root.add(gate);
    for (const k of [-1, 1]) {
      const g = Math.min(...[-1.4, 0, 1.4].flatMap((a) => [16.9, 18, 19.2].map((b) => height(start.x + a * way, start.z - k * b * way))));
      for (let n = 0, y = 0.86; y > g - 0.25; y -= 0.24, n++) for (let j = -2; j <= 2; j++) crib.add('timber', n % 2 ? slab(0.27, 0.235, 3.3 + n * 0.25, k * 18 + j * 0.62, y, 0, shade(TAR, 1.05 + 0.16 * Math.sin(j * 5 + n))) : slab(3.1 + n * 0.2, 0.235, 0.27, k * 18, y, j * 0.66, shade(TAR, 1.05 + 0.16 * Math.sin(j * 3 + n * 2))));
      crib.snow(k * 18.2, 0.96, 1.5, 2.6, 0.5, 0.1, k + 3); crib.snow(k * 17.9, 0.96, -1.52, 2.4, 0.5, 0.12, k + 6);
    }
    yard.add(gantry().join(crib.root(9)).move(stood(start.x, 0, start.z, turn))); await yard.build(noise, root); await breathe();

    // The lighthouse beyond the first bends, on a rock in the ice.
    const foot = height(LIGHT.x, LIGHT.z), base = show(skerry((x, z) => height(LIGHT.x + x, LIGHT.z + z) - foot), rock); base.position.set(LIGHT.x, foot, LIGHT.z);
    const tower = show(lighthouse(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })); tower.position.set(LIGHT.x, LIGHT.lamp - 11.8, LIGHT.z);
    const lantern = new MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffc060, roughness: 0.2 }), light = show(new CylinderGeometry(0.62, 0.62, 1.4, 16).translate(0, 11.8, 0), lantern, false); light.position.copy(tower.position);

    // Every lamp gets its body. The light that they throw is made elsewhere, from the same lists.
    root.add(await lampBodies(LAMPS, noise, height)); await breathe();

    // The ship under way. It is a thing of its own that moves, with its reflection.
    const ship = new Group(); ship.name = 'icebreaker'; ship.rotation.order = 'YXZ'; ship.userData.moves = ship.userData.mirrors = true;
    ship.add(await objects!.place('icebreaker', [new Matrix4()], () => 0), await lampBodies(SHIP_LAMPS, noise)); root.add(ship); await breathe();
    const floes = new Floes(noise, movingAt(0).filter(isFloe)); root.add(floes.root);
    const sail = (time: number, tick: number) => {
      const o = movingAt(tick).find(isShip)!;
      // So large a ship hardly feels these waves: a few centimetres, and a roll that only the mast shows.
      ship.position.set(o.x, Math.sin(time * 0.5) * 0.04, o.z); ship.rotation.set(Math.sin(time * 0.43 + 1) * 0.0022, Math.atan2(o.ax, o.az), Math.sin(time * 0.61) * 0.006);
    };
    sail(0, 0);
    const lamps = new Lamps(renderer, { standing: LAMPS.map(lightOf), ship: SHIP_LAMPS.map(lightOf) }); root.add(lamps.root);
    // What it leaves behind: loose ice that makes way and closes again, white water, and smoke.
    const brash = await Brash.open({ renderer, waves }, PASSAGE), wash = new Wash({ spray, waves }), smoke = await Smoke.open({ renderer }, PASSAGE), trail = [brash, wash, smoke]; root.add(brash.root, wash.root, smoke.root); await breathe();

    // A few late gulls: behind the ship, and over the settlement and the old ice.
    const flights: Flight[] = [];
    for (const [part, side, count, high] of [[0.05, -4, 5, 15], [0.765, -22, 4, 13], [0.58, 20, 3, 14]] as const) for (let n = 0; n < count; n++) { const p = pointAt(part * LENGTH, side); flights.push({ x: p.x + (random() - 0.5) * 22, z: p.z + (random() - 0.5) * 18, r: 7 + random() * 13, y: high + (random() - 0.5) * 7, speed: (random() < 0.5 ? -1 : 1) * (6 + random() * 3), phase: random() * 6.3 }); }
    const air = new Air(flights); root.add(air.root);

    return { root, lamps, veil: smoke.veil, update(time, eye, tall, falls, _collapses, seconds, traffic) {
      sail(time, traffic.tick); const o = movingAt(traffic.tick).find(isShip)!; for (const e of trail) e.update(time, seconds, eye, tall, traffic, o);
      ship.updateMatrix(); lamps.update(time, eye, traffic, ship.matrix);
      floes.update(time, falls, movingAt(traffic.tick).filter(isFloe)); air.update(time, eye, tall); objects!.update?.(eye, tall);
      // The lantern is bright when its beam comes by.
      { const a = (time / 12) * Math.PI * 2, dx = eye.x - LIGHT.x, dz = eye.z - LIGHT.z, on = (dx * Math.cos(a) - dz * Math.sin(a)) / (Math.hypot(dx, dz) || 1); lantern.emissiveIntensity = 0.9 + 8 * Math.max(0, on) ** 60; }
    } };
  },
};
