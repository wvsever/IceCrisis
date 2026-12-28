import type { BufferGeometry, Mesh, Object3D } from 'three';
import type { Bear } from '../simulation/simulation';

/** Distance between two known heights, in metres, and how many there are along each side. */
const STEP = 0.08, SIDE = 84, HALF = (STEP * (SIDE - 1)) / 2;

/** How high the snow that one sees lies on a floe, in the floe's own directions. The game itself uses a flat top; this only serves to draw the bear on the snow instead of in or above it. */
export class SnowLevel {
  private readonly heights = new Float32Array(SIDE * SIDE).fill(-Infinity);

  constructor(floe: Object3D) {
    floe.updateMatrixWorld(true);
    const from = floe.matrixWorld.clone().invert();
    floe.traverse((o) => {
      const { geometry, isMesh } = o as Mesh;
      if (isMesh) this.add(geometry, from.clone().multiply(o.matrixWorld).elements);
    });
  }

  private add(geometry: BufferGeometry, m: ArrayLike<number>) {
    const { position } = geometry.attributes, index = geometry.index, count = index?.count ?? position!.count;
    const corner = (i: number) => {
      const v = index ? index.getX(i) : i, x = position!.getX(v), y = position!.getY(v), z = position!.getZ(v);
      return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!] as const;
    };
    const cell = (v: number) => (v + HALF) / STEP;
    for (let i = 0; i < count; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)], area = (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
      // Walls have no height to stand at.
      if (Math.abs(area) < 1e-9) continue;
      const x1 = Math.min(SIDE - 1, Math.floor(cell(Math.max(a[0], b[0], c[0])))), z1 = Math.min(SIDE - 1, Math.floor(cell(Math.max(a[2], b[2], c[2]))));
      for (let zi = Math.max(0, Math.ceil(cell(Math.min(a[2], b[2], c[2])))); zi <= z1; zi++) {
        for (let xi = Math.max(0, Math.ceil(cell(Math.min(a[0], b[0], c[0])))); xi <= x1; xi++) {
          const x = xi * STEP - HALF, z = zi * STEP - HALF;
          const v = ((x - a[0]) * (c[2] - a[2]) - (z - a[2]) * (c[0] - a[0])) / area, w = ((b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0])) / area;
          if (v < -1e-6 || w < -1e-6 || v + w > 1 + 1e-6) continue;
          const at = zi * SIDE + xi;
          this.heights[at] = Math.max(this.heights[at]!, a[1] + v * (b[1] - a[1]) + w * (c[1] - a[1]));
        }
      }
    }
  }

  /** Height at a place, or null beside the floe. */
  at(x: number, z: number): number | null {
    const u = (x + HALF) / STEP, v = (z + HALF) / STEP, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= SIDE - 1 || j >= SIDE - 1) return null;
    const h = (di: number, dj: number) => this.heights[(j + dj) * SIDE + i + di]!, s = u - i, t = v - j;
    const height = (h(0, 0) * (1 - s) + h(1, 0) * s) * (1 - t) + (h(0, 1) * (1 - s) + h(1, 1) * s) * t;
    return Number.isFinite(height) ? height : null;
  }
}

/** Where the paws stand around the middle of the bear, in metres: to the side and ahead. */
const PAWS = [[0.1, 0.2], [-0.1, 0.2], [0.12, -0.26], [-0.12, -0.26]] as const;
/** Farther from the flat top than this, in metres, is a crack or a rim and not a place for a paw. */
const MOST = 0.06;

/** How much higher than the flat top the snow lies at a place on the floe. */
export const snowAbove = (level: SnowLevel, x: number, z: number, top: number) => Math.min(MOST, Math.max(-MOST, (level.at(x, z) ?? top) - top));

/** A paw is this wide from its middle, in metres, and spans what drops away under it by more than this. */
const PAW = 0.07, GAP = 0.02;

/** How much higher than the flat top a paw rests at a place: on the snow under it, or over a crack on the higher side. */
export function pawAbove(level: SnowLevel, x: number, z: number, top: number): number {
  const under = snowAbove(level, x, z, top), rim = Math.max(snowAbove(level, x - PAW, z, top), snowAbove(level, x + PAW, z, top), snowAbove(level, x, z - PAW, top), snowAbove(level, x, z + PAW, top));
  // Without a step between a slope and a crack.
  return Math.max(under, rim - GAP);
}

/** While it climbs out, the ice takes over the weight of the bear between these seconds. */
const WEIGHT = [0.85, 1.4] as const;

/** How much of its weight the bear has on the ice: 0 in the water and in the air, 1 when it stands. Its body comes down to the snow with it, so that nothing is left to drop when the climb ends. */
export function weightOnIce({ mode, climb }: Pick<Bear, 'mode' | 'climb'>): number {
  if (mode !== 'climb') return mode === 'ice' ? 1 : 0;
  const t = Math.min(1, Math.max(0, (climb.time - WEIGHT[0]) / (WEIGHT[1] - WEIGHT[0])));
  return t * t * (3 - 2 * t);
}

/** How much higher than the flat top the snow lies under a bear at this place on the floe, on average under its paws. */
export function snowUnder(level: SnowLevel, x: number, z: number, heading: number, top: number): number {
  const s = Math.sin(heading), c = Math.cos(heading);
  let sum = 0;
  for (const [side, ahead] of PAWS) {
    sum += snowAbove(level, x + side * c + ahead * s, z - side * s + ahead * c, top);
  }
  return sum / PAWS.length;
}
