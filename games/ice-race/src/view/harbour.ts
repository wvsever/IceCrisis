/** The landscape of Harbour Run: quays with a village on the slope behind them, a freight quay, jetties, and the open sea of ice outside. */
import { CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { HARBOUR } from '../sim/harbour.ts';
import { waterAt } from '../sim/calving.ts';
import { Air, type Flight } from './air.ts';
import { breathe } from '../../../../arctic-engine/gpu/breathe.ts';
import { hung } from './banner.ts';
import { lighthouse } from './coast.ts';
import { GEAR } from './harbour-gear.ts';
import { openObjects, type Objects } from './harbour-objects.ts';
import { SIZES, SPOTS, type Spot, type Thing } from './harbour-plan.ts';
import { isHouse, settlement, type Kind, type Plot } from '../../../../arctic-engine/built/houses.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { bar, joined, Kit, ring, rod, rope, Yard } from '../../../../arctic-engine/built/kit.ts';
import { BANK, kindOf, rockyShore, small } from './shore-rock.ts';
import { bedded, rockSurface, seated, skerry } from '../../../../arctic-engine/land/rocks.ts';
import { SLOPES } from './slopes.ts';
import { bent, bollard, gantry, quay } from './quays.ts';
import type { Setting } from './setting.ts';

const { bank, between, LENGTH, nearest, pointAt } = HARBOUR;
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 1 in a part of the lap, which may lie across the start, 0 outside it, with soft ends. */
const within = (s: number, from: number, to: number, soft = 6) => { const half = ((to - from) * LENGTH) / 2; return 1 - smooth(half - soft, half, Math.abs(between(((from + to) / 2) * LENGTH, s))); };
/** Built quays: from and to on the lap, and the side. */
const QUAYS = [[-0.115, 0.165, 1], [-0.105, 0.16, -1], [0.39, 0.447, 1], [0.385, 0.447, -1]] as const;
const quayAt = (s: number, side: number) => QUAYS.reduce((most, [from, to, way]) => (way === side ? Math.max(most, within(s, from, to, 1)) : most), 0);
/** Out here the harbour is open to the ice. */
const outside = (s: number, side: number) => (side > 0 ? within(s, 0.465, 0.6, 12) : 0);
/** The ground that each thing takes up. This is asked for every place in the snow. */
const ROOM = SPOTS.map(({ x, z, thing }) => ({ x, z, r2: (Math.max(...SIZES[thing]) + 4) ** 2 }));
const LIGHT = { x: 52, z: -104 } as const;

let objects: Objects | null = null;

export const HARBOUR_SETTING: Setting = {
  course: HARBOUR, quay: quayAt,
  stony: (s, side) => 0.9 - 0.35 * quayAt(s, side) - 0.75 * outside(s, side),
  level: (s, side) => 1 - outside(s, side), deepIce: () => 0,
  // The village stands on a slope, so its rows show above each other.
  raise: (s, side, inland) => (1 - outside(s, side)) * (1 + (side > 0 ? 4.5 * within(s, -0.14, 0.19, 14) * smooth(17, 42, inland) : 0)),
  isOpen: (s, side) => outside(s, side) < 0.5,
  isTaken: (x, z) => Math.hypot(x - LIGHT.x, z - LIGHT.z) < 16 || ROOM.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < p.r2),
  isBuilt: (x, z) => nearest(x, z).far < 46,
  async load() { objects ??= await openObjects(SLOPES); },
  async build({ noise, height, banner, mountains }) {
    const root = new Group(), show = (g: BufferGeometry, m: Material, shadow = true) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = shadow; root.add(o); return o; };
    const many = (g: BufferGeometry, m: Material, at: readonly Matrix4[]) => { const o = new InstancedMesh(g, m, at.length); at.forEach((p, n) => o.setMatrixAt(n, p)); o.castShadow = o.receiveShadow = true; root.add(o); };
    const up = new Vector3(0, 1, 0), stood = (x: number, y: number, z: number, turn: number, w = 1, h = w, d = w) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(up, turn), new Vector3(w, h, d));
    let seed = 17; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    root.add(mountains()); await breathe();

    // Everything of the plan. Houses stand by kind; the rest is gathered and drawn by what it is made of. Buoys are on their own, as they move.
    const things = new Map<Thing, Matrix4[]>(), count = new Map<Thing, number>(), yard = new Yard(), moored: { spot: Spot; at: Matrix4; lines: readonly Vector3[] }[] = [], floats = new Yard(), buoys: { root: Group; x: number; z: number; turn: number }[] = [];
    floats.add(GEAR.buoy!(0).kit); const float = await floats.build(noise);
    for (const p of SPOTS) {
      await breathe();
      if (p.thing === 'buoy') { const g = new Group(); g.add(objects!.place?.('buoy', [new Matrix4()]) ?? float.clone()); g.position.set(p.x, 0, p.z); g.rotation.order = 'YXZ'; root.add(g); buoys.push({ root: g, x: p.x, z: p.z, turn: p.turn }); continue; }
      const at = stood(p.x, p.afloat ? 0 : height(p.x, p.z), p.z, p.turn), make = objects!.place ? undefined : GEAR[p.thing], n = count.get(p.thing) ?? 0;
      if (!make) { things.set(p.thing, [...(things.get(p.thing) ?? []), at]); continue; }
      count.set(p.thing, n + 1); const { kit, lines } = make(n); yard.add(kit.move(at)); if (lines) moored.push({ spot: p, at, lines });
    }
    if (objects!.place) for (const [thing, at] of things) root.add(objects!.place(thing, at));
    // Every house is one of a kind: the number says which form of its kind it has.
    const met = new Map<Thing, number>(), plots = objects!.place ? [] : SPOTS.flatMap(({ thing, x, z, turn }): Plot[] => { if (!isHouse(thing)) return []; const n = met.get(thing) ?? 0; met.set(thing, n + 1); return [{ what: thing satisfies Kind, x, z, turn, n }]; }); await breathe(); root.add(joined(settlement(noise, plots, height).root)); await breathe();

    // The quays, two kinds of wall in turn.
    for (const [n, [from, to, side]] of QUAYS.entries()) {
      const s0 = from * LENGTH, long = (to - from) * LENGTH, along = (x: number) => (side > 0 ? s0 + long - x : s0 + x), on = (x: number, out: number) => { const s = along(x); return pointAt(s, side * (bank(s, side).edge - out)); };
      const clear = (x: number, inland: number, room: number) => { const p = on(x, -inland); return Math.abs(between(0, along(x))) > 4.5 && SPOTS.every((o) => o.afloat || Math.hypot(o.x - p.x, o.z - p.z) > Math.min(SIZES[o.thing][0], SIZES[o.thing][1]) + room); };
      yard.add(bent(quay(long, n === 0 || n === 3 ? 'panels' : 'piles', n, clear), (x) => { const p = on(x, 0), a = on(x - 0.3, 0), b = on(x + 0.3, 0), l = Math.hypot(b.x - a.x, b.z - a.z); return { x: p.x, z: p.z, ox: -(b.z - a.z) / l, oz: (b.x - a.x) / l }; }));
      await breathe();
    }
    // Ropes from the ships to bollards on the quay, or to posts on the shore, and a gangway to the trawler.
    for (const { spot, at, lines } of moored) {
      const kit = new Kit(), here = nearest(spot.x, spot.z), way = here.side, out = (s: number, off: number, y: number) => { const p = pointAt(s, way * (bank(s, way).edge + off)); return new Vector3(p.x, y, p.z); };
      const fast = new Map<number, Vector3>(), post = (s: number) => { s = Math.round(s * 2) / 2; let p = fast.get(s); if (!p) { const built = quayAt(s, way) > 0.5, g = new Kit(); p = built ? out(s, 0.32, 0) : out(s, 1.7, 0); const y = built ? 2 : height(p.x, p.z) - 0.05; if (built) bollard(g, 0, 0, 0); else g.add('timber', rod(0.17, new Vector3(0, -0.8, 0), new Vector3(0.05, 0.85, 0), 0x4b3e30, 9, 0.15, true)); yard.add(g.root(9).move(stood(p.x, y, p.z, 0))); p = new Vector3(p.x, y + (built ? 0.3 : 0.6), p.z); fast.set(s, p); kit.add('plain', ring(0.17, 0.03, 0x9c8a63, 10, 5).rotateX(Math.PI / 2).translate(p.x, p.y - 0.03, p.z)); } return p; };
      lines.forEach((l, n) => { const p = l.clone(); p.x *= -1; if (way < 0) p.x *= -1; p.applyMatrix4(at); const reach = spot.thing === 'trawler' ? [-5, 7, 5.5, -6][n]! : [-2.8, 2.6][n]!, end = post(nearest(p.x, p.z).s + reach); for (let k = 0; k < (n % 2 ? 1 : 2); k++) kit.add('plain', rope(p.clone().add(new Vector3(0, k * 0.05, 0)), end.clone().add(new Vector3(k * 0.06, k * 0.05, 0)), 0.18 + k * 0.12 + p.distanceTo(end) * 0.025, spot.thing === 'trawler' ? 0.034 : 0.022, 0x9c8a63, 10)); });
      if (spot.thing === 'trawler') { const from = new Vector3(-5.3, 3.15, -3.2).applyMatrix4(at), s = nearest(from.x, from.z).s, to = out(s, 0.9, 2.16), dir = to.clone().sub(from), flat = Math.hypot(dir.x, dir.z), side = new Vector3(-dir.z / flat, 0, dir.x / flat); kit.add('steel', bar(0.75, 0.05, from, to, 0x9aa1a3)); for (const k of [0.38, -0.38]) { const a = from.clone().addScaledVector(side, k), b = to.clone().addScaledVector(side, k); kit.add('steel', bar(0.05, 0.16, a, b, 0x9aa1a3)); kit.rail([a, b], 1, 0xb9bebd, 'steel', 1.2, 2); } }
      yard.add(kit.root(9)); await breathe();
    }

    // Boulders on the shores between them.
    const rock = iceMaterial(noise, { light: 0x8d867d, deep: 0x3a3837, glow: 0, rough: 0.6, snow: 0.95, geology: rockSurface }), stones: Matrix4[][] = [[], [], []];
    for (let s = 0; s < LENGTH; s += 0.7) for (const side of [1, -1]) {
      if (quayAt(s, side) > 0 || random() > 0.95 - 0.6 * outside(s, side)) continue;
      const size = 0.3 + random() ** 2 * 1.1, off = bank(s, side).edge + 0.4 + size * 0.9 + random() * 2.2, kept = stones[kindOf(size, random())]!, turn = random() * 6, tall = size * (0.55 + random() * 0.4);
      // On a bank that is too steep a stone would have rolled away, so it lies a little further inland, or not at all.
      for (let k = 0; k < 6; k++) {
        const p = pointAt(s, side * (off + k * 0.6)), here = nearest(p.x, p.z);
        if (here.far - bank(here.s, here.side).edge < 0.3 + size * 0.9 || SPOTS.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < SIZES[o.thing][0] + size && o.thing !== 'buoy')) continue;
        const y = seated(height, p.x, p.z, size * 1.1, tall); if (y === null) continue;
        kept.push(stood(p.x, y, p.z, turn, size * 1.1, tall, size)); break;
      }
    }
    [bedded(2), bedded(9), small(15)].forEach((g, k) => many(g, rock, stones[k]!));
    show(rockyShore(HARBOUR, (s, side) => (1 - outside(s, side)) * (1 - quayAt(s, side)), height), iceMaterial(noise, BANK)); await breathe();

    // The start: a gantry over the water between the quays, with the banner.
    const start = pointAt(0), gate = new Group(); gate.add(hung(banner)); gate.position.set(start.x, 0, start.z); gate.rotation.y = Math.atan2(start.tx, start.tz); root.add(gate); yard.add(gantry().move(stood(start.x, 0, start.z, gate.rotation.y)));
    await yard.build(noise, root);

    // The lighthouse where the harbour opens to the sea.
    const foot = height(LIGHT.x, LIGHT.z), base = show(skerry((x, z) => height(LIGHT.x + x, LIGHT.z + z) - foot), rock), lamp = new MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffd98a, emissiveIntensity: 1 });
    base.position.set(LIGHT.x, foot, LIGHT.z);
    const tower = show(lighthouse(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })), light = show(new CylinderGeometry(0.62, 0.62, 1.4, 16).translate(0, 11.8, 0), lamp, false); for (const o of [tower, light]) o.position.set(LIGHT.x, foot + 1.6, LIGHT.z);

    const flights: Flight[] = [];
    for (const [part, side, count, high] of [[0.1, 14, 9, 13], [0.61, 10, 6, 10], [0.72, 22, 7, 9], [0.95, 26, 7, 16], [0.5, 30, 6, 16]] as const) for (let n = 0; n < count; n++) { const p = pointAt(part * LENGTH, side); flights.push({ x: p.x + (random() - 0.5) * 20, z: p.z + (random() - 0.5) * 20, r: 6 + random() * 13, y: high + (random() - 0.5) * 7, speed: (random() < 0.5 ? -1 : 1) * (6 + random() * 3), phase: random() * 6.3 }); }
    const air = new Air(flights, HARBOUR, height); root.add(air.root);

    return { root, update(time, eye, tall, falls) {
      air.update(time, eye, tall); objects!.update?.(eye, tall); lamp.emissiveIntensity = 0.5 + 5 * Math.max(0, Math.sin(time * 1.5)) ** 16;
      buoys.forEach(({ root, x, z, turn }, n) => { root.position.y = Math.sin(time * 1.1 + n * 2) * 0.07 + waterAt(falls, x, z, 6); root.rotation.set(Math.sin(time * 0.9 + n) * 0.06, turn, Math.sin(time * 1.2 + n * 1.7) * 0.07); });
    } };
  },
};
