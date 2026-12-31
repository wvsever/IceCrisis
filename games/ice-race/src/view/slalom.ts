/** The landscape of Platform Slalom: an open sea with oil platforms and ships, and mountains far away. */
import { Group, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import { SLALOM } from '../sim/slalom.ts';
import { swell, type Fall } from '../sim/calving.ts';
import { Air, type Flight } from './air.ts';
import { breathe } from './breathe.ts';
import { mountains } from './mountain.ts';
import type { Setting } from './setting.ts';
import { openObjects, type Objects } from './slalom-objects.ts';
import { boom, flare, Legs, startWire } from './slalom-gear.ts';
import { AFLOAT, FIXED, SIZES, type Spot } from './slalom-plan.ts';

const { nearest } = SLALOM, UP = new Vector3(0, 1, 0);
let objects: Objects | null = null;

/** Something that rides the waves: a long hull bridges the short ones, so it feels the water at its ends and its sides. */
export class Rider {
  private readonly root: Object3D; private readonly long: number; private readonly wide: number; private readonly s: number; private readonly c: number;
  constructor(root: Object3D, long: number, wide: number, turn: number) { this.root = root; this.long = long * 0.7; this.wide = wide * 0.8; this.s = Math.sin(turn); this.c = Math.cos(turn); root.rotation.set(0, turn, 0, 'YXZ'); }
  update(falls: readonly Fall[]) {
    const { root, long, wide, s, c } = this, { x, z } = root.position, at = (a: number, b: number) => swell(falls, x + s * a + c * b, z + c * a - s * b, 9).h, bow = at(long, 0), stern = at(-long, 0), left = at(0, wide), right = at(0, -wide);
    root.position.y = (bow + stern + left + right) / 4; root.rotation.x = -Math.atan((bow - stern) / (2 * long)); root.rotation.z = Math.atan((left - right) / (2 * wide)) * 0.8;
  }
}

/** The outline of a hull at the water, pointed at the bow. */
function outline({ thing, x, z, turn }: Spot) {
  const [l, w] = SIZES[thing], s = Math.sin(turn), c = Math.cos(turn), round = ([[-w * 0.8, -l], [w * 0.8, -l], [w, -l * 0.5], [w, l * 0.35], [0, l], [-w, l * 0.35], [-w, -l * 0.5]] as const).map(([a, b]) => [x + a * c + b * s, z - a * s + b * c] as const);
  return round.map(([a, b], n) => { const [d, e] = round[(n + 1) % round.length]!; return [a, b, d, e] as const; });
}

export const SLALOM_SETTING: Setting = {
  course: SLALOM, openSea: true, stony: () => 0, level: () => 0, deepIce: () => 0, quay: () => 0, raise: () => 0, isOpen: () => true,
  isTaken: (x, z) => FIXED.some((p) => Math.hypot(p.x - x, p.z - z) < Math.max(...SIZES[p.thing]) + 9) || AFLOAT.some((p) => Math.hypot(p.x - x, p.z - z) < SIZES[p.thing][0] + 6),
  isBuilt: (x, z) => nearest(x, z).far < 34,
  async load() { objects ??= await openObjects(); },
  async build({ banner, spray, noise }) {
    const root = new Group(), riders: Rider[] = [], turned = new Quaternion(), one = new Vector3(1, 1, 1);
    root.add(mountains()); await breathe();
    for (const { thing, x, z, turn } of FIXED) root.add(objects!.place(thing, [new Matrix4().compose(new Vector3(x, 0, z), turned.setFromAxisAngle(UP, turn), one)]));
    for (const { thing, x, z, turn } of AFLOAT) { const g = new Group(); g.add(objects!.place(thing, [new Matrix4()])); g.position.set(x, 0, z); g.userData.moves = true; root.add(g); riders.push(new Rider(g, SIZES[thing][0], SIZES[thing][1], turn)); }
    await breathe();

    root.add(boom()); const wire = startWire(banner); root.add(wire.root);
    // The gas that burns off at the end of the long arm of the largest platform.
    const big = FIXED.find((p) => p.thing === 'gravity')!, fire = flare(noise, big.x - 91.5 * Math.cos(big.turn) - 19 * Math.sin(big.turn), 88, big.z + 91.5 * Math.sin(big.turn) - 19 * Math.cos(big.turn)); root.add(fire.root);
    const legs = new Legs(spray); await breathe();

    // Gulls around the platforms, where fish gather.
    let seed = 23; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, flights: Flight[] = [];
    for (const { thing, x, z } of FIXED) for (let n = 0; n < 6; n++) flights.push({ x: x + (random() - 0.5) * 40, z: z + (random() - 0.5) * 40, r: SIZES[thing][1] * 0.6 + 8 + random() * 14, y: 9 + random() * 16, speed: (random() < 0.5 ? -1 : 1) * (6 + random() * 3), phase: random() * 6.3 });
    const air = new Air(flights); root.add(air.root);
    return { root, hulls: AFLOAT.flatMap(outline), update(time, eye, tall, falls, _collapses, seconds) { for (const r of riders) r.update(falls); wire.update(falls); fire.update(time, eye); legs.update(falls, eye, seconds); air.update(time, eye, tall); objects!.update?.(eye, tall); } };
  },
};
