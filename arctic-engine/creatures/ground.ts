import { Mesh, type BufferGeometry, type Object3D } from 'three';

/** The upper side of a shape, sorted into squares, so that its height at a place is found without looking at every triangle. */
class Top {
  private readonly corners: Float32Array;
  private readonly start: Uint32Array;
  private readonly list: Uint32Array;
  private readonly x0: number; private readonly z0: number; private readonly wide: number; private readonly deep: number; private readonly cell: number;

  constructor(g: BufferGeometry) {
    const p = g.getAttribute('position'), index = g.index, many = (index ? index.count : p.count) / 3, corners: number[] = [];
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let t = 0; t < many; t++) {
      const [a, b, c] = [0, 1, 2].map((k) => (index ? index.getX(t * 3 + k) : t * 3 + k)) as [number, number, number];
      const ax = p.getX(a), az = p.getZ(a), bx = p.getX(b), bz = p.getZ(b), cx = p.getX(c), cz = p.getZ(c);
      // Only what faces up can be stood on.
      if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) <= 1e-10) continue;
      corners.push(ax, p.getY(a), az, bx, p.getY(b), bz, cx, p.getY(c), cz);
      x0 = Math.min(x0, ax, bx, cx); x1 = Math.max(x1, ax, bx, cx); z0 = Math.min(z0, az, bz, cz); z1 = Math.max(z1, az, bz, cz);
    }
    this.corners = new Float32Array(corners); this.x0 = x0; this.z0 = z0;
    const count = corners.length / 9;
    this.cell = count ? Math.max(1e-3, Math.sqrt(((x1 - x0) * (z1 - z0)) / count)) : 1;
    this.wide = count ? Math.floor((x1 - x0) / this.cell) + 1 : 0; this.deep = count ? Math.floor((z1 - z0) / this.cell) + 1 : 0;
    // Counted first and filled in after, so there is one list instead of one for each square.
    this.start = new Uint32Array(this.wide * this.deep + 1);
    this.each(count, (n) => { this.start[n + 1]!++; });
    for (let n = 0; n < this.wide * this.deep; n++) this.start[n + 1]! += this.start[n]!;
    const next = this.start.slice(); this.list = new Uint32Array(this.start[this.wide * this.deep]!);
    this.each(count, (n, t) => { this.list[next[n]!++] = t; });
  }

  private each(count: number, tell: (square: number, triangle: number) => void) {
    const c = this.corners, { x0, z0, cell } = this;
    for (let t = 0; t < count; t++) {
      const o = t * 9, x = [c[o]!, c[o + 3]!, c[o + 6]!], z = [c[o + 2]!, c[o + 5]!, c[o + 8]!];
      const i1 = Math.floor((Math.max(...x) - x0) / cell), j1 = Math.floor((Math.max(...z) - z0) / cell);
      for (let j = Math.floor((Math.min(...z) - z0) / cell); j <= j1; j++) for (let i = Math.floor((Math.min(...x) - x0) / cell); i <= i1; i++) tell(j * this.wide + i, t);
    }
  }

  /** Height of the highest upper side at a place, or -Infinity beside the shape. */
  at(x: number, z: number): number {
    const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); let best = -Infinity;
    if (!(i >= 0 && j >= 0 && i < this.wide && j < this.deep)) return best;
    const n = j * this.wide + i, c = this.corners;
    for (let k = this.start[n]!; k < this.start[n + 1]!; k++) {
      const o = this.list[k]! * 9, ax = c[o]!, az = c[o + 2]!, ux = c[o + 3]! - ax, uz = c[o + 5]! - az, vx = c[o + 6]! - ax, vz = c[o + 8]! - az, px = x - ax, pz = z - az;
      const all = ux * vz - uz * vx, u = (px * vz - pz * vx) / all, v = (ux * pz - uz * px) / all;
      if (u < -1e-5 || v < -1e-5 || u + v > 1 + 1e-5) continue;
      const y = c[o + 1]!; best = Math.max(best, y + u * (c[o + 4]! - y) + v * (c[o + 7]! - y));
    }
    return best;
  }
}

/** Shapes that are gone take theirs along. */
const tops = new WeakMap<BufferGeometry, Top>();
const topOf = (g: BufferGeometry) => { let top = tops.get(g); if (!top) tops.set(g, top = new Top(g)); return top; };

/**
 * How high the drawn ground lies at a place in the world, over the origin of the thing that carries it, so its bobbing does not count; null where there is none.
 * Looks at the direct children of `root` that receive shadow, in the shape in which they are drawn now. They may be moved, turned about the upright and scaled; what has tipped over is left out.
 * Shapes must not change after they were first asked about.
 */
export function groundAt(root: Object3D, x: number, z: number): number | null {
  let height: number | null = null, highest = -Infinity;
  for (const o of root.children) {
    if (!(o instanceof Mesh) || !o.visible || !o.receiveShadow) continue;
    const m = o.matrixWorld.elements, a = m[0]!, b = m[8]!, c = m[2]!, d = m[10]!, all = a * d - b * c; if (Math.abs(m[1]!) + Math.abs(m[9]!) > 1e-6 || !all) continue;
    const g = (o as Mesh).geometry, px = x - m[12]!, pz = z - m[14]!; if (!g.boundingSphere) g.computeBoundingSphere();
    const lx = (d * px - b * pz) / all, lz = (a * pz - c * px) / all, { center, radius } = g.boundingSphere!; if ((lx - center.x) ** 2 + (lz - center.z) ** 2 > radius * radius) continue;
    const y = topOf(g).at(lx, lz), world = y * m[5]! + m[13]!; if (world > highest) { highest = world; height = y; }
  }
  return height;
}
