/** The landscape of Harbour Run: quays with a village on the slope behind them, a freight quay, jetties, and the open sea of ice outside. */
import { BoxGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HARBOUR } from '../sim/harbour.ts';
import { swell } from '../sim/calving.ts';
import { Air, type Flight } from './air.ts';
import { hung } from './banner.ts';
import { rough } from './calving.ts';
import { box, lighthouse, pole } from './coast.ts';
import { openObjects, type Objects } from './harbour-objects.ts';
import { SIZES, SPOTS, type Thing } from './harbour-plan.ts';
import { isHouse, settlement, type Kind, type Plot } from './houses.ts';
import { iceMaterial } from './ice.ts';
import { mountains, surface } from './land.ts';
import { NOISE } from './noise.ts';
import type { Setting } from './setting.ts';

const { bank, between, LENGTH, nearest, pointAt } = HARBOUR;
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 1 in a part of the lap, which may lie across the start, 0 outside it, with soft ends. */
const within = (s: number, from: number, to: number, soft = 6) => { const half = ((to - from) * LENGTH) / 2; return 1 - smooth(half - soft, half, Math.abs(between(((from + to) / 2) * LENGTH, s))); };
/** Built quays: from and to on the lap, and the side. */
const QUAYS = [[-0.115, 0.165, 1], [-0.105, 0.16, -1], [0.39, 0.447, 1], [0.385, 0.447, -1]] as const;
const quay = (s: number, side: number) => QUAYS.reduce((most, [from, to, way]) => (way === side ? Math.max(most, within(s, from, to, 1)) : most), 0);
/** Out here the harbour is open to the ice. */
const outside = (s: number, side: number) => (side > 0 ? within(s, 0.465, 0.6, 12) : 0);
const LIGHT = { x: 52, z: -104 } as const;

let objects: Objects | null = null;

export const HARBOUR_SETTING: Setting = {
  course: HARBOUR, quay,
  stony: (s, side) => 0.9 - 0.35 * quay(s, side) - 0.75 * outside(s, side),
  level: (s, side) => 1 - outside(s, side), deepIce: () => 0,
  // The village stands on a slope, so its rows show above each other.
  raise: (s, side, inland) => (1 - outside(s, side)) * (1 + (side > 0 ? 4.5 * within(s, -0.14, 0.19, 14) * smooth(17, 42, inland) : 0)),
  isOpen: (s, side) => outside(s, side) < 0.5,
  isTaken: (x, z) => Math.hypot(x - LIGHT.x, z - LIGHT.z) < 16 || SPOTS.some((p) => Math.hypot(p.x - x, p.z - z) < Math.max(...SIZES[p.thing]) + 4),
  isBuilt: (x, z) => nearest(x, z).far < 46,
  async load() { objects ??= await openObjects(NOISE); },
  build({ noise, height, banner }) {
    const root = new Group(), show = (g: BufferGeometry, m: Material, shadow = true) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = shadow; root.add(o); return o; };
    const many = (g: BufferGeometry, m: Material, at: readonly Matrix4[]) => { const o = new InstancedMesh(g, m, at.length); at.forEach((p, n) => o.setMatrixAt(n, p)); o.castShadow = o.receiveShadow = true; root.add(o); };
    const up = new Vector3(0, 1, 0), stood = (x: number, y: number, z: number, turn: number, w = 1, h = w, d = w) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(up, turn), new Vector3(w, h, d));
    let seed = 17; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    show(mountains(), iceMaterial(noise, { light: 0x66717d, deep: 0x343e48, glow: 0, rough: 0.7, snow: 1, scale: 0.16, geology: 'rock' }), false);

    // Everything of the plan. Buoys are on their own, as they move.
    const things = new Map<Thing, Matrix4[]>(), buoys: { root: Group; x: number; z: number; turn: number }[] = [];
    for (const p of SPOTS) {
      if (p.thing === 'buoy') { const g = new Group(); g.add(objects!.place('buoy', [new Matrix4()])); g.position.set(p.x, 0, p.z); g.rotation.order = 'YXZ'; root.add(g); buoys.push({ root: g, x: p.x, z: p.z, turn: p.turn }); continue; }
      things.set(p.thing, [...(things.get(p.thing) ?? []), stood(p.x, p.afloat ? 0 : height(p.x, p.z), p.z, p.turn)]);
    }
    for (const [thing, at] of things) if (!isHouse(thing)) root.add(objects!.place(thing, at));
    // Every house is one of a kind: the number says which form of its kind it has.
    const met = new Map<Thing, number>(), plots = SPOTS.flatMap(({ thing, x, z, turn }): Plot[] => { if (!isHouse(thing)) return []; const n = met.get(thing) ?? 0; met.set(thing, n + 1); return [{ what: thing satisfies Kind, x, z, turn, n }]; }); root.add(settlement(noise, plots, height).root);

    // The quays: a wall with a coping, timber fenders and bollards.
    const concrete = iceMaterial(noise, { light: 0x8b8a85, deep: 0x4a4b4a, glow: 0, rough: 0.85, snow: 0.35 }), timber = new MeshStandardMaterial({ color: 0x4d4032, roughness: 0.9 }), iron = new MeshStandardMaterial({ color: 0x25292c, roughness: 0.6 }), walls: BufferGeometry[] = [], posts: Matrix4[] = [], bollards: Matrix4[] = [];
    concrete.side = DoubleSide;
    for (const [from, to, side] of QUAYS) {
      const s0 = from * LENGTH, long = Math.round((to - from) * LENGTH), at: number[] = [], profile = [[4, -1.6], [-0.12, -1.6], [-0.12, 1.62], [-0.3, 1.62], [-0.3, 2], [0.75, 2], [0.75, 1.3]] as const;
      for (let n = 0; n <= long; n++) for (const [off, y] of profile) { const p = pointAt(s0 + n, side * (bank(s0 + n, side).edge + off)); at.push(p.x, y, p.z); }
      walls.push(surface(at, profile.length - 1, long, true));
      // The ends are closed.
      for (const n of [0, long]) { const ring = at.slice(n * profile.length * 3, (n + 1) * profile.length * 3); walls.push(surface([...ring.slice(3, 6), ...ring.slice(0, 3), ...ring.slice(12, 15), ...ring.slice(18, 21)], 1, 1, true)); }
      for (let n = 1; n < long; n += 3) { const p = pointAt(s0 + n, side * (bank(s0 + n, side).edge - 0.32)); posts.push(stood(p.x, 0.3, p.z, Math.atan2(p.tx, p.tz))); if (n % 9 === 1) { const b = pointAt(s0 + n, side * (bank(s0 + n, side).edge + 0.25)); bollards.push(stood(b.x, 2.22, b.z, 0)); } }
    }
    show(mergeGeometries(walls)!, concrete); many(new BoxGeometry(0.3, 2.9, 0.34), timber, posts); many(new CylinderGeometry(0.24, 0.17, 0.5, 14), iron, bollards);

    // Boulders on the shores between them.
    const rock = iceMaterial(noise, { light: 0x6b6762, deep: 0x26292b, glow: 0, rough: 0.6, snow: 0.95, geology: 'rock' }), stones: Matrix4[][] = [[], [], []];
    for (let s = 0; s < LENGTH; s += 0.7) for (const side of [1, -1]) {
      if (quay(s, side) > 0 || random() > 0.95 - 0.6 * outside(s, side)) continue;
      const size = 0.3 + random() ** 2 * 1.1, p = pointAt(s, side * (bank(s, side).edge + 0.4 + size * 0.9 + random() * 2.2)), here = nearest(p.x, p.z);
      if (here.far - bank(here.s, here.side).edge < 0.3 + size * 0.9 || SPOTS.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < SIZES[o.thing][0] + size && o.thing !== 'buoy')) continue;
      stones[Math.floor(random() * 3)]!.push(stood(p.x, height(p.x, p.z) + size * 0.1, p.z, random() * 6, size * 1.1, size * (0.55 + random() * 0.4), size));
    }
    [2, 9, 15].forEach((n, k) => many(rough(new IcosahedronGeometry(1, 1), 0.2, n), rock, stones[k]!));

    // The start: a gantry over the water between the quays, with the banner.
    const start = pointAt(0), gantry = new Group(), red = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), steel: BufferGeometry[] = [], at = (x: number, y: number, z: number) => new Vector3(x, y, z), RED = 0x9c2f22;
    for (const k of [-1, 1]) for (const z of [-0.8, 0.8]) { steel.push(pole(0.16, at(k * 17.2, 1.4, z), at(k * 17.2, 10.4, z), RED), pole(0.16, at(k * 18.8, 1.4, z), at(k * 18.8, 10.4, z), RED)); for (let n = 0; n < 4; n++) steel.push(pole(0.07, at(k * 17.2, 1.8 + n * 2.1, z), at(k * 18.8, 3.9 + n * 2.1, z), RED)); }
    for (const y of [9, 10.4]) for (const z of [-0.8, 0.8]) steel.push(box(38, 0.2, 0.2, 0, y, z, RED));
    for (let n = 0; n < 24; n++) for (const z of [-0.8, 0.8]) steel.push(pole(0.06, at(-18.8 + n * 1.567, n % 2 ? 10.4 : 9, z), at(-17.233 + n * 1.567, n % 2 ? 9 : 10.4, z), RED));
    const frame = new Mesh(mergeGeometries(steel.map((g) => { g.deleteAttribute('uv'); return g; }))!, red); frame.castShadow = frame.receiveShadow = true;
    gantry.add(frame, hung(banner)); gantry.position.set(start.x, 0, start.z); gantry.rotation.y = Math.atan2(start.tx, start.tz); root.add(gantry);

    // The lighthouse where the harbour opens to the sea.
    const foot = height(LIGHT.x, LIGHT.z), base = show(rough(new IcosahedronGeometry(1, 2), 0.13, 5), rock), lamp = new MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffd98a, emissiveIntensity: 1 });
    base.position.set(LIGHT.x, foot, LIGHT.z); base.scale.set(6, 2.3, 5.4);
    const tower = show(lighthouse(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })), light = show(new CylinderGeometry(0.62, 0.62, 1.4, 16).translate(0, 11.8, 0), lamp, false); for (const o of [tower, light]) o.position.set(LIGHT.x, foot + 1.6, LIGHT.z);

    const flights: Flight[] = [];
    for (const [part, side, count, high] of [[0.1, 14, 9, 13], [0.61, 10, 6, 10], [0.72, 22, 7, 9], [0.95, 26, 7, 16], [0.5, 30, 6, 16]] as const) for (let n = 0; n < count; n++) { const p = pointAt(part * LENGTH, side); flights.push({ x: p.x + (random() - 0.5) * 20, z: p.z + (random() - 0.5) * 20, r: 6 + random() * 13, y: high + (random() - 0.5) * 7, speed: (random() < 0.5 ? -1 : 1) * (6 + random() * 3), phase: random() * 6.3 }); }
    const air = new Air(flights); root.add(air.root);

    return { root, update(time, eye, tall, falls) {
      air.update(time, eye, tall); objects!.update?.(eye, tall); lamp.emissiveIntensity = 0.5 + 5 * Math.max(0, Math.sin(time * 1.5)) ** 16;
      buoys.forEach(({ root, x, z, turn }, n) => { root.position.y = Math.sin(time * 1.1 + n * 2) * 0.07 + swell(falls, x, z, 6).h; root.rotation.set(Math.sin(time * 0.9 + n) * 0.06, turn, Math.sin(time * 1.2 + n * 1.7) * 0.07); });
    } };
  },
};
