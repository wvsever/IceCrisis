import { BoxGeometry, CircleGeometry, CylinderGeometry, ExtrudeGeometry, Matrix4, PlaneGeometry, Path, Shape, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry, type Group, type Material } from 'three';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { room, type Paint } from './ship-outside-paint';

const rings = new Map<string, BufferGeometry>();
function rounded(p: Shape | Path, w: number, h: number, r: number) { const a = w / 2, b = h / 2; p.moveTo(-a + r, -b); p.lineTo(a - r, -b); p.absarc(a - r, -b + r, r, -Math.PI / 2, 0, false); p.lineTo(a, b - r); p.absarc(a - r, b - r, r, 0, Math.PI / 2, false); p.lineTo(-a + r, b); p.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI, false); p.lineTo(-a, -b + r); p.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5, false); return p; }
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
  constructor(readonly batch: Batch, readonly paint: Paint, at: V3, turn: number) { this.matrix = new Matrix4().makeRotationY(turn).setPosition(...at); }
  to(p: V3): V3 { return new Vector3(...p).applyMatrix4(this.matrix).toArray(); }
  put(m: Material, g: BufferGeometry, at: V3 = [0, 0, 0], spin?: Matrix4): this { const t = new Matrix4().makeTranslation(...at); if (spin) t.multiply(spin); this.batch.put(m, g, this.matrix.clone().multiply(t)); return this; }
  box(m: Material, size: V3, at: V3): this { return this.put(m, new BoxGeometry(...size), at); }
  rod(m: Material, from: V3, to: V3, r: number, sides = 8, end = r): this { this.batch.rod(m, this.to(from), this.to(to), r, sides, end); return this; }
  beam(m: Material, from: V3, to: V3, wide: number, high = wide): this { this.batch.beam(m, this.to(from), this.to(to), wide, high); return this; }

  /** A window with a rounded steel frame; `n` picks the room behind it. */
  window(w: number, h: number, n: number, m: Material = this.paint.white): this {
    this.put(m, frame(w, h, 0.075, 0.07)).put(this.paint.dark, frame(w - 0.05, h - 0.05, 0.026, 0.045)).put(this.paint.glass, room(new PlaneGeometry(w, h), n), [0, 0, 0.02]);
    return this.box(m, [w + 0.24, 0.035, 0.12], [0, h / 2 + 0.11, 0.06]);
  }
  porthole(n: number, m: Material = this.paint.white, r = 0.23): this {
    this.put(m, new TorusGeometry(r + 0.035, 0.042, 6, 20), [0, 0, 0.02]).put(this.paint.glass, room(new CircleGeometry(r, 20), n), [0, 0, 0.018]);
    for (let k = 0; k < 6; k++) { const a = k * 1.047; this.rod(this.paint.steel, [Math.cos(a) * (r + 0.05), Math.sin(a) * (r + 0.05), 0.02], [Math.cos(a) * (r + 0.05), Math.sin(a) * (r + 0.05), 0.08], 0.018, 5); }
    // The eyebrow that keeps water off the glass.
    return this.put(m, new TorusGeometry(r + 0.13, 0.016, 4, 12, 2.2), [0, 0, 0.02], new Matrix4().makeRotationZ(0.47));
  }
  /** A weathertight door with its dogs and hand wheel. Stands on the spot. */
  door(m: Material = this.paint.white, port = 5): this {
    const { steel, dark, glass } = this.paint;
    this.put(m, frame(0.86, 1.85, 0.09, 0.075, 0.2), [0, 1.12, 0]).put(m, frame(0.84, 1.83, 0, 0.05, 0.18), [0, 1.12, 0]).put(dark, frame(0.78, 1.77, 0.03, 0.056, 0.17), [0, 1.12, 0]);
    for (const y of [0.45, 1.12, 1.8]) { this.box(steel, [0.18, 0.045, 0.05], [0.4, y, 0.1]).box(steel, [0.05, 0.16, 0.07], [-0.44, y, 0.085]); }
    this.put(steel, new TorusGeometry(0.13, 0.016, 5, 14), [0.16, 1.05, 0.12]).rod(steel, [0.16, 1.05, 0.04], [0.16, 1.05, 0.125], 0.025, 6);
    return this.put(steel, new TorusGeometry(0.16, 0.03, 6, 16), [0, 1.62, 0.055]).put(glass, room(new CircleGeometry(0.15, 16), port), [0, 1.62, 0.058]).box(steel, [1, 0.04, 0.13], [0, 0.03, 0.06]);
  }
  /** A ventilation opening with slats. */
  louvre(w: number, h: number, m: Material = this.paint.white): this {
    this.put(m, frame(w, h, 0.06, 0.08, 0.03)).box(this.paint.dark, [w, h, 0.02], [0, 0, 0.01]);
    for (let y = -h / 2 + 0.06; y < h / 2; y += 0.11) this.put(m, new BoxGeometry(w, 0.012, 0.1), [0, y, 0.05], new Matrix4().makeRotationX(0.7));
    return this;
  }
  /** A flood lamp on a bracket, turned down. */
  flood(bulb: Material, out = 0.3): this {
    const tilt = new Matrix4().makeRotationX(0.75);
    this.box(this.paint.steel, [0.1, 0.24, 0.03], [0, 0, 0.015]).beam(this.paint.steel, [0, 0, 0], [0, 0.02, out], 0.045);
    this.put(this.paint.dark, new BoxGeometry(0.44, 0.3, 0.13), [0, -0.02, out + 0.05], tilt).put(this.paint.steel, new BoxGeometry(0.48, 0.03, 0.2), [0, 0.13, out + 0.13], tilt);
    return this.put(bulb, new PlaneGeometry(0.36, 0.22), [0, -0.069, out + 0.099], tilt);
  }
  /** A round lamp behind a cage. */
  lamp(bulb: Material): this { return this.put(this.paint.steel, new CylinderGeometry(0.11, 0.12, 0.05, 10), [0, 0, 0.03], new Matrix4().makeRotationX(Math.PI / 2)).put(bulb, new SphereGeometry(0.075, 10, 6), [0, 0, 0.075]).put(this.paint.dark, new TorusGeometry(0.09, 0.009, 4, 12), [0, 0, 0.1]); }
}
