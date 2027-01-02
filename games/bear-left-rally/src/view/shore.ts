/** Where the open sea of a stage meets the land, worked out once: how far off every place is, how deep, and how much of the swell gets there. The water, the spray and the ferries ask it. */
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RGBAFormat } from 'three';
import { distances } from '../../../../arctic-engine/core/distance.ts';
import { smooth } from '../../../../arctic-engine/core/rolling.ts';
import { depthOf, measured, SURVEY as ISLANDS } from '../sim/atlantic.ts';
import type { Stage } from '../sim/stage.ts';

/** Metres between two points. */ const STEP = 2;
/** Farther than this from land all water is the same. */ export const OFFING = 60;
/** Share of the swell that gets in behind the islands, and metres of open water in which it comes back. */ const SHELTERED = 0.16, AGAIN = 900; /** The same on a fjord that one sees from five hundred metres above it, from where waves in rows would look like a weave. */ const STILL = 0.03;
/** A place where waves break on rock: where, the way to the land there, and how much swell arrives. */
export interface Rock { readonly x: number; readonly z: number; readonly tx: number; readonly tz: number; readonly much: number }

export class Shore {
  readonly x: number; readonly z: number; /** Share of the swell beyond the map. */ readonly open: number; readonly w: number; readonly h: number; /** Red: metres to the land; green: share of the swell; blue: metres of water, below zero on land. */ readonly map: DataTexture; readonly rocks: readonly Rock[];
  private readonly least: number; private readonly wide: number; private readonly high: number; private readonly far: Float32Array; private readonly swell: Float32Array;
  /** `all`: the land beyond the stage is there as well, as the landscape of the Factory has it. */
  constructor(stage: Stage, all: boolean) {
    // A fjord has no swell, and its map is the land of the stage.
    const calm = !!stage.hills?.fjord, least = this.least = calm && stage.hills?.around ? STILL : SHELTERED, SURVEY = calm ? stage.land : ISLANDS; this.x = SURVEY.x; this.z = SURVEY.z; this.open = calm ? least : 1;
    const W = this.wide = Math.floor(SURVEY.w / STEP) + 1, H = this.high = Math.floor(SURVEY.h / STEP) + 1, { land, bed } = stage; this.w = W * STEP; this.h = H * STEP; const deep = new Float32Array(W * H);
    for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n++) {
      const x = this.x + i * STEP, z = this.z + j * STEP, inside = x > land.x + 2 && z > land.z + 2 && x < land.x + land.w - 2 && z < land.z + land.h - 2, own = inside ? bed.height(x, z) : -9;
      if (!all) { deep[n] = -own; continue; } const high = measured(x, z); deep[n] = -Math.max(own, high > 0.05 ? high : -depthOf(x, z));
    }
    const far = this.far = distances(W, H, (i, j) => deep[j * W + i]! <= 0); for (let n = 0; n < far.length; n++) far[n]! *= STEP;
    // The swell comes from the open sea at -x. Behind land it is gone, and it runs in again from both sides and with the wind.
    const swell = this.swell = new Float32Array(W * H).fill(calm ? 0 : 1), back = STEP / AGAIN;
    if (!calm) for (let i = 1; i < W; i++) for (let j = 0; j < H; j++) { const n = j * W + i; if (deep[n]! <= 0) { swell[n] = 0; continue; } const a = swell[Math.max(0, j - 1) * W + i - 1]!, b = swell[n - 1]!, c = swell[Math.min(H - 1, j + 1) * W + i - 1]!, m = a * 0.3 + b * 0.4 + c * 0.3; swell[n] = m + (1 - m) * back; }
    const data = new Uint16Array(W * H * 4), half = DataUtils.toHalfFloat, rocks: Rock[] = [];
    for (let n = 0; n < far.length; n++) { data[n * 4] = half(Math.min(OFFING, far[n]!)); data[n * 4 + 1] = half(least + (1 - least) * swell[n]!); data[n * 4 + 2] = half(deep[n]!); data[n * 4 + 3] = half(1); }
    for (let j = 5; j < H - 5; j += 4) for (let i = 5; i < W - 5; i += 1) { const n = j * W + i, d = far[n]!; if (d < 3 || d > 4.1 || swell[n]! < 0.35) continue; const tx = far[n - 2]! - far[n + 2]!, tz = far[n - 2 * W]! - far[n + 2 * W]!, l = Math.hypot(tx, tz) || 1; if (tx < -0.25 * l) continue; rocks.push({ x: this.x + i * STEP, z: this.z + j * STEP, tx: tx / l, tz: tz / l, much: swell[n]! }); }
    this.rocks = rocks;
    const t = this.map = new DataTexture(data, W, H, RGBAFormat, HalfFloatType); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
  }
  private read(list: Float32Array, x: number, z: number, outside: number) { const i = Math.round((x - this.x) / STEP), j = Math.round((z - this.z) / STEP); return i < 0 || j < 0 || i >= this.wide || j >= this.high ? outside : list[j * this.wide + i]!; }
  /** Metres to the nearest land. */
  away(x: number, z: number) { return this.read(this.far, x, z, OFFING); }
  /** How high the waves are at a place, as a share of those out at sea. The shader has the same. */
  much(x: number, z: number) { return (this.least + (1 - this.least) * this.read(this.swell, x, z, this.open < 1 ? 0 : 1)) * shoaling(this.away(x, z)); }
  dispose() { this.map.dispose(); }
}
/** Close to the land the waves get lower, and half of them still runs up it. */
export const FLATTENS = [0, 26] as const, LEFT = 0.5;
const shoaling = (far: number) => LEFT + (1 - LEFT) * smooth(...FLATTENS, far);
