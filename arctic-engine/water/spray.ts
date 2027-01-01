/** All water, mist and loose ice in the air. The game says what happened: a splash, a column of water, or a jet of its own. */
import { Group, type Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import type { Releasable } from '../contracts/memory.ts';
import type { Sea } from '../sim/sea.ts';
import { Drops, type Shadows, type SprayWorld } from './drops.ts';
import { Few, LESS } from './few-drops.ts';
import { CRUMB, DROP, MIST, SHEET, type Jet } from './jets.ts';

/** On WebGPU the graphics card keeps the drops; without compute passes there are fewer, moved here. */
export class Spray implements Releasable {
  readonly root = new Group(); /** To measure what it costs. */ on = true;
  private drops: Drops | null = null; private few: Few | null = null; private seconds = 0; private readonly world: SprayWorld;
  /** Height of the water, where drops come from and where they end. */
  level: (x: number, z: number) => number = () => 0;
  /** How much of the waves of the sea there is at a place, 0 to 1. Below zero there is no water that could take the drops. */
  open: (x: number, z: number) => number = () => 1;
  constructor(world: SprayWorld) { this.world = world; }

  /** Goes to a place with these shadows and waves, once there is something to draw with. Without shadows all of it is in the sun; that is chosen the first time. */
  under(renderer: WebGPURenderer, compute: boolean, shadows: Shadows | null, sea?: Sea) {
    if (compute) { if (!this.drops) { this.drops = new Drops(renderer, shadows, this.world); this.root.add(...this.drops.meshes); } this.drops.under(shadows, sea); }
    else if (!this.few) { this.few = new Few(this.world); this.root.add(this.few.points); }
  }

  jet(j: Jet) {
    if (!this.on) return;
    const count = Math.floor(j.count * (this.drops ? 1 : LESS[j.kind]!) + Math.random()); if (count <= 0) return;
    const open = this.open(j.x, j.z), level = open < 0 ? -99 : j.floor ?? this.level(j.x, j.z);
    if (this.drops) this.drops.add(j, count, level, open); else this.few?.add(j, count, this.seconds, level);
  }
  /** Water thrown up around something that comes down on it or leaps out of it. */
  splash(x: number, z: number, power: number, vx = 0, vz = 0) {
    const y = this.level(x, z), ring = 0.9 + power * 0.24, up = 1.6 + power * 0.27, wide = 0.5 + power * 0.05, at = { x, y: y + 0.1, z, wide, floor: y, mx: vx, mz: vz, carry: 0.5 };
    this.jet({ ...at, kind: DROP, count: 50 + power * 75, ring: ring * 1.2, up: up * 1.25, loose: 1 + power * 0.06, size: 0.033 + power * 0.0008, life: 0.7 + power * 0.045 });
    this.jet({ ...at, kind: SHEET, count: 5 + power * 1.6, ring, up: up * 0.8, loose: 0.6 + power * 0.04, size: 0.2 + power * 0.014, life: 0.4 + power * 0.012 });
    this.jet({ ...at, kind: MIST, count: power * 0.7, ring: ring * 0.6, up: up * 0.5, loose: 0.5, size: 0.5 + power * 0.05, life: 1.2 + power * 0.06 });
  }
  /** A column of water with mist around it, where something heavy fell in. */
  plume(x: number, z: number, power: number) {
    const y = this.level(x, z), at = { x, y: y + 0.2, z, floor: y };
    // First the ring that is pushed aside, then the column that closes over it.
    this.jet({ ...at, kind: DROP, count: 2600 * power, wide: 2.2, ring: 1 + power * 2.6, up: power * 5.6, loose: 1.6, size: 0.085, life: 3 });
    this.jet({ ...at, kind: DROP, count: 900 * power, wide: 1.4, ring: 0.8, up: power * 6.8, loose: 1.2, size: 0.07, life: 3 });
    this.jet({ ...at, kind: SHEET, count: 130 * power, wide: 2, ring: 0.8 + power * 1.9, up: power * 4.4, loose: 0.8, size: 0.75, life: 1.1 });
    this.jet({ ...at, kind: CRUMB, count: 110 * power, wide: 2, ring: 1 + power * 2.6, up: power * 5, loose: 1.5, size: 0.17, life: 3 });
    this.jet({ ...at, kind: MIST, count: 46 * power, wide: 2.4, ring: power * 1.7, up: power * 2.2, loose: 0.8, size: 1.7, life: 3.6 });
  }
  update(seconds: number, eye: Vector3) { this.drops?.update(seconds, eye); this.few?.update(seconds); this.seconds = seconds; }
  dispose() { this.drops?.dispose(); this.few?.dispose(); this.drops = this.few = null; this.root.removeFromParent(); }
}
