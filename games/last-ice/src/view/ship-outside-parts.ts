import { BoxGeometry, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Matrix4, PlaneGeometry, Path, Shape, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry, type Group, type Material } from 'three';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { lip } from './ship-outside-ice';
import { room, type Paint } from './ship-outside-paint';

const LAY = new Matrix4().makeRotationX(Math.PI / 2);

const rings = new Map<string, BufferGeometry>();
export function rounded(p: Shape | Path, w: number, h: number, r: number) { const a = w / 2, b = h / 2; p.moveTo(-a + r, -b); p.lineTo(a - r, -b); p.absarc(a - r, -b + r, r, -Math.PI / 2, 0, false); p.lineTo(a, b - r); p.absarc(a - r, b - r, r, 0, Math.PI / 2, false); p.lineTo(-a + r, b); p.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI, false); p.lineTo(-a, -b + r); p.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5, false); return p; }
/** A frame with round corners around an opening of w by h, or a plate when `wide` is 0. */
export function frame(w: number, h: number, wide: number, deep: number, r = 0.12): BufferGeometry {
  const key = [w, h, wide, deep, r].map((n) => n.toFixed(3)).join(); let g = rings.get(key);
  if (!g) { const s = rounded(new Shape(), w + wide * 2, h + wide * 2, r + wide) as Shape; if (wide) s.holes.push(rounded(new Path(), w, h, r) as Path); rings.set(key, g = new ExtrudeGeometry(s, { depth: deep, bevelEnabled: false, curveSegments: wide > 0 && wide < 0.05 ? 1 : 3 })); }
  return g;
}

/** A batch cut across the ship in one place, before the bridge building, and never along her middle: half as many calls. */
export class ShipBatch extends Batch {
  private static readonly shift = new Matrix4().makeTranslation(22.5, 0, 9);
  constructor() { super(45); }
  override put(m: Material, g: BufferGeometry, matrix?: Matrix4): this { return super.put(m, g, matrix ? ShipBatch.shift.clone().multiply(matrix) : ShipBatch.shift); }
  override build(shadows = true): Group { const g = super.build(shadows); g.position.set(-22.5, 0, -9); return g; }
}

/** A place on a wall: X to the right for who looks at it, Y up, Z out of the wall. */
export class Spot {
  readonly matrix: Matrix4;
  private get out(): V3 { const e = this.matrix.elements; return [e[8]!, e[9]!, e[10]!]; }
  constructor(readonly batch: Batch, readonly paint: Paint, at: V3, turn: number) { this.matrix = new Matrix4().makeRotationY(turn).setPosition(...at); }
  to(p: V3): V3 { return new Vector3(...p).applyMatrix4(this.matrix).toArray(); }
  put(m: Material, g: BufferGeometry, at: V3 = [0, 0, 0], spin?: Matrix4): this { const t = new Matrix4().makeTranslation(...at); if (spin) t.multiply(spin); this.batch.put(m, g, this.matrix.clone().multiply(t)); return this; }
  box(m: Material, size: V3, at: V3): this { return this.put(m, new BoxGeometry(...size), at); }
  rod(m: Material, from: V3, to: V3, r: number, sides = 8, end = r): this { this.batch.rod(m, this.to(from), this.to(to), r, sides, end); return this; }
  beam(m: Material, from: V3, to: V3, wide: number, high = wide): this { this.batch.beam(m, this.to(from), this.to(to), wide, high); return this; }

  /** What runs down from here; and icicles below an edge, if this part of the ship has them. */
  drip(at: V3, wide: number, long: number, kind: 'rust' | 'dirt' | 'ice' = 'rust', strong = 1): this { this.paint.grime.drip(this.to(at), wide, long, kind, strong); return this; }
  hang(from: V3, to: V3, long: number, many = 7): this { this.paint.drops?.hang(this.to(from), this.to(to), long, many); return this; }
  /** Snow on a ledge that runs along X. */
  ledge(x: number, y: number, z: number, wide: number, deep: number, high = 0.06, bare = 0.36): this { lip(this.batch, this.paint.snow, this.to([x - wide / 2, y, z]), this.to([x + wide / 2, y, z]), deep, high, bare); return this; }

  /** A window with a rounded steel frame, bolted on, with a rain hood and a sill; `n` picks the room behind it. */
  window(w: number, h: number, n: number, m: Material = this.paint.white): this {
    const { steel, dark, rubber, glass } = this.paint;
    this.put(m, frame(w, h, 0.09, 0.035)).put(m, frame(w - 0.02, h - 0.02, 0.05, 0.075)).put(rubber, frame(w - 0.06, h - 0.06, 0.03, 0.05)).put(glass, room(new PlaneGeometry(w, h), n), [0, 0, 0.02]);
    for (const y of [-1, 1]) this.batch.bolts(steel, this.to([-w / 2 + 0.1, (y * h) / 2 + y * 0.068, 0.036]), this.to([w / 2 - 0.1, (y * h) / 2 + y * 0.068, 0.036]), Math.round(w / 0.17), this.out, 0.011); for (const x of [-1, 1]) this.batch.bolts(steel, this.to([(x * w) / 2 + x * 0.068, -h / 2 + 0.1, 0.036]), this.to([(x * w) / 2 + x * 0.068, h / 2 - 0.1, 0.036]), Math.round(h / 0.17), this.out, 0.011);
    this.put(m, new BoxGeometry(w + 0.26, 0.018, 0.15), [0, h / 2 + 0.13, 0.07], new Matrix4().makeRotationX(0.28)).box(m, [w + 0.18, 0.02, 0.1], [0, -h / 2 - 0.11, 0.045]);
    for (const x of [-1, 1]) this.drip([(x * w) / 2 + x * 0.05, -h / 2 - 0.1, 0], 0.1, 1.5, 'rust', 0.9); this.drip([0, -h / 2 - 0.12, 0], w, 1.1, 'dirt', 0.55).drip([0, -h / 2 - 0.12, 0], w, 0.6, 'ice', 0.4);
    if (n > 4 && w > 1) { const x = w * 0.22, y = -h / 2 + 0.06, a = 0.5 + Math.abs(Math.sin(this.matrix.elements[14]! * 3)) * 0.5; this.rod(dark, [x, y, 0.05], [x, y, 0.09], 0.03, 8).beam(dark, [x, y, 0.085], [x - Math.sin(a) * h * 0.62, y + Math.cos(a) * h * 0.62, 0.075], 0.022, 0.012).beam(rubber, [x - Math.sin(a) * h * 0.62 - 0.1, y + Math.cos(a) * h * 0.62 - 0.22, 0.062], [x - Math.sin(a) * h * 0.62 + 0.06, y + Math.cos(a) * h * 0.62 + 0.2, 0.062], 0.02, 0.014); }
    return this.ledge(0, h / 2 + 0.145, 0.085, w + 0.2, 0.13, 0.075, 0.38).ledge(0, -h / 2 - 0.1, 0.055, w, 0.08, 0.05, 0.42).hang([-w / 2 - 0.1, h / 2 + 0.11, 0.13], [w / 2 + 0.1, h / 2 + 0.11, 0.13], 0.2, 8).hang([-w / 2, -h / 2 - 0.12, 0.08], [w / 2, -h / 2 - 0.12, 0.08], 0.32, 7);
  }
  porthole(n: number, m: Material = this.paint.white, r = 0.23): this {
    this.put(m, new CylinderGeometry(r + 0.12, r + 0.13, 0.03, 28), [0, 0, 0.012], LAY).put(m, new TorusGeometry(r + 0.035, 0.04, 8, 28), [0, 0, 0.035]).put(this.paint.rubber, new TorusGeometry(r, 0.014, 6, 28), [0, 0, 0.045]).put(this.paint.glass, room(new CircleGeometry(r, 28), n), [0, 0, 0.038]);
    for (let k = 0; k < 8; k++) { const a = k * 0.7854 + 0.39; this.rod(this.paint.steel, [Math.cos(a) * (r + 0.092), Math.sin(a) * (r + 0.092), 0.02], [Math.cos(a) * (r + 0.092), Math.sin(a) * (r + 0.092), 0.045], 0.016, 6); }
    // The eyebrow that keeps water off the glass, and what ran past it.
    this.drip([0, -r - 0.1, 0], r * 1.5, 1.4, 'rust', 0.9).drip([0, -r - 0.1, 0], r * 2, 0.9, 'dirt', 0.5).hang([-r, r * 0.75, 0.1], [r, r * 0.75, 0.1], 0.12, 9).hang([-r * 0.6, -r - 0.09, 0.05], [r * 0.6, -r - 0.09, 0.05], 0.3, 9);
    return this.put(m, new TorusGeometry(r + 0.15, 0.02, 5, 18, 2.2).scale(1, 1, 3.2), [0, 0, 0.06], new Matrix4().makeRotationZ(0.47));
  }
  /** A weathertight door with dogs, hinges, hand wheel, sill, handrails and a hood. Stands on the spot. */
  door(m: Material = this.paint.white, port = 5): this {
    const { steel, dark, glass, rubber, yellow } = this.paint;
    this.put(m, frame(0.84, 1.83, 0.13, 0.03, 0.2), [0, 1.12, 0]).put(m, frame(0.88, 1.87, 0.035, 0.09, 0.2), [0, 1.12, 0]).put(m, frame(0.84, 1.83, 0, 0.055, 0.18), [0, 1.12, 0]).put(rubber, frame(0.8, 1.79, 0.025, 0.062, 0.17), [0, 1.12, 0]);
    // Stiffeners pressed into the leaf, dogs all around, two hinges with pins.
    for (const y of [0.42, 0.8]) this.put(m, frame(0.52, 0.2, 0.02, 0.066, 0.05), [0, y, 0]); this.put(m, frame(0.52, 0.16, 0.02, 0.066, 0.05), [0, 1.92, 0]);
    for (const [x, y] of [[0.43, 0.5], [0.43, 1.12], [0.43, 1.74], [-0.43, 0.82], [-0.43, 1.44], [0, 2.06], [0, 0.18]] as const) { this.rod(steel, [x, y, 0.05], [x, y, 0.125], 0.022, 8).beam(steel, [x, y, 0.115], [x * 0.72 + (x ? 0 : 0.12), y + (x ? 0.035 : 0), 0.115], 0.032, 0.016); }
    for (const y of [0.5, 1.12, 1.74]) this.box(steel, [0.2, 0.05, 0.02], [-0.42, y, 0.085]).rod(steel, [-0.535, y - 0.07, 0.085], [-0.535, y + 0.07, 0.085], 0.022, 8);
    this.put(steel, new TorusGeometry(0.15, 0.014, 6, 22), [0.12, 1.12, 0.13]).rod(steel, [0.12, 1.12, 0.05], [0.12, 1.12, 0.135], 0.028, 8); for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.4; this.rod(steel, [0.12, 1.12, 0.13], [0.12 + Math.cos(a) * 0.15, 1.12 + Math.sin(a) * 0.15, 0.13], 0.009, 5); }
    for (const x of [-0.7, 0.7]) { this.rod(yellow, [x, 0.8, 0.09], [x, 1.75, 0.09], 0.016, 8); for (const y of [0.8, 1.75]) this.rod(yellow, [x, y, 0], [x, y, 0.095], 0.016, 6); }
    this.drip([-0.42, 0.4, 0], 0.2, 0.7).drip([0.42, 0.4, 0], 0.2, 0.7).drip([-0.55, 1.7, 0], 0.08, 1.6).drip([0.55, 1.7, 0], 0.08, 1.4);
    this.put(m, new BoxGeometry(1.36, 0.02, 0.17), [0, 2.24, 0.08], new Matrix4().makeRotationX(0.2)).ledge(0, 2.27, 0.09, 1.3, 0.15, 0.1, 0.33).hang([-0.66, 2.21, 0.15], [0.66, 2.21, 0.15], 0.26, 10);
    return this.put(steel, new TorusGeometry(0.165, 0.03, 8, 22), [0, 1.58, 0.06]).put(glass, room(new CircleGeometry(0.15, 22), port), [0, 1.58, 0.064]).box(steel, [1.06, 0.05, 0.14], [0, 0.03, 0.06]).box(dark, [0.9, 0.012, 0.13], [0, 0.06, 0.065]);
  }
  /** A ventilation opening with slats that ice has half closed. */
  louvre(w: number, h: number, m: Material = this.paint.white): this {
    this.put(m, frame(w, h, 0.07, 0.03, 0.03)).put(m, frame(w, h, 0.025, 0.1, 0.03)).box(this.paint.dark, [w, h, 0.02], [0, 0, 0.01]);
    for (let y = -h / 2 + 0.06; y < h / 2; y += 0.1) this.put(m, new BoxGeometry(w, 0.01, 0.11), [0, y, 0.055], new Matrix4().makeRotationX(0.7));
    for (let x = -w / 2 + 0.4; x < w / 2 - 0.1; x += 0.45) this.box(m, [0.025, h, 0.09], [x, 0, 0.05]);
    this.paint.grime.smudge(this.to([0, 0, 0]), Math.max(w, h) * 0.95, 'dirt', 0.45); this.drip([0, -h / 2, 0], w, 2.2, 'dirt', 0.9).drip([0, -h / 2, 0], w * 0.8, 1.8, 'rust', 0.5).drip([0, -h / 2, 0], w * 0.7, 1.2, 'ice', 1);
    for (let y = h / 2; y > -h / 2; y -= 0.3) this.hang([-w / 2, y - 0.04, 0.11], [w / 2, y - 0.04, 0.11], 0.45, 8);
    return this.hang([-w / 2, -h / 2 - 0.03, 0.09], [w / 2, -h / 2 - 0.03, 0.09], 0.9, 12).ledge(0, h / 2 + 0.05, 0.05, w, 0.12, 0.08);
  }
  /** A flood lamp on a bracket, turned down: a finned case, a visor, a guard before the glass. */
  flood(bulb: Material, out = 0.3): this {
    const { steel, dark } = this.paint, tilt = new Matrix4().makeRotationX(0.75), at = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(tilt).add(new Vector3(0, -0.02, out + 0.05)).toArray();
    this.box(steel, [0.14, 0.28, 0.02], [0, 0, 0.012]).beam(steel, [0, 0, 0], [0, 0.02, out], 0.045); for (const x of [-0.25, 0.25]) this.beam(steel, [x, 0, out - 0.02], [x, -0.02, out + 0.06], 0.02, 0.05); this.rod(steel, [-0.26, 0.01, out], [0.26, 0.01, out], 0.018, 6);
    this.put(dark, new BoxGeometry(0.46, 0.32, 0.12), at(0, 0, 0), tilt).put(steel, new BoxGeometry(0.5, 0.36, 0.02), at(0, 0, 0.055), tilt); for (let x = -0.2; x < 0.21; x += 0.05) this.put(dark, new BoxGeometry(0.008, 0.28, 0.06), at(x, 0, -0.08), tilt);
    this.put(steel, new BoxGeometry(0.52, 0.012, 0.16), at(0, 0.18, 0.12), tilt); for (const x of [-0.14, 0, 0.14]) this.put(dark, new BoxGeometry(0.008, 0.34, 0.008), at(x, 0, 0.095), tilt); for (const y of [-0.08, 0.08]) this.put(dark, new BoxGeometry(0.48, 0.008, 0.008), at(0, y, 0.095), tilt);
    this.hang([-0.24, 0.02, out + 0.17], [0.24, 0.02, out + 0.17], 0.16, 9); this.drip([0, -0.14, 0], 0.12, 1.4);
    return this.put(bulb, new PlaneGeometry(0.4, 0.26), at(0, 0, 0.068), tilt);
  }
  /** A round lamp behind a cage, under a hood. */
  lamp(bulb: Material): this {
    const { steel, dark } = this.paint; this.put(steel, new CylinderGeometry(0.12, 0.13, 0.05, 16), [0, 0, 0.03], LAY).put(bulb, new SphereGeometry(0.07, 14, 8), [0, 0, 0.075]).put(dark, new TorusGeometry(0.1, 0.008, 5, 18), [0, 0, 0.085]).put(dark, new TorusGeometry(0.055, 0.007, 5, 14), [0, 0, 0.145]);
    for (let k = 0; k < 6; k++) { const a = k * 1.047, c = Math.cos(a), s = Math.sin(a); this.rod(dark, [c * 0.1, s * 0.1, 0.05], [c * 0.1, s * 0.1, 0.09], 0.006, 4).rod(dark, [c * 0.1, s * 0.1, 0.09], [c * 0.055, s * 0.055, 0.145], 0.006, 4); }
    this.rod(steel, [0, 0.12, 0.02], [0, 0.6, 0.02], 0.016, 6).drip([0, -0.12, 0], 0.12, 0.9); return this;
  }
}
