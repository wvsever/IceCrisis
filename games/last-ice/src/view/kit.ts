import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Group, Matrix4, Mesh, Quaternion, TubeGeometry, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { V3 } from '../sim/solid';

const UP = new Vector3(0, 1, 0), v = (p: V3) => new Vector3(...p);

/** Collects many small parts and draws them with one call per material and per stretch of the level. */
export class Batch {
  private readonly parts = new Map<Material, Map<string, BufferGeometry[]>>();
  /** `chunk`: metres along X and Z that are drawn together, so what is out of view costs nothing. */
  constructor(private readonly chunk = 30) {}
  /** Adds a geometry, moved by the matrix. The geometry itself is not changed. */
  put(material: Material, geometry: BufferGeometry, matrix?: Matrix4): this {
    const g = geometry.clone(); if (matrix) g.applyMatrix4(matrix);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'fade'].includes(name)) g.deleteAttribute(name);
    const count = g.attributes.position!.count; g.morphAttributes = {}; g.clearGroups();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2));
    if (!g.index) g.setIndex([...Array(count).keys()]);
    g.computeBoundingBox(); const c = g.boundingBox!.getCenter(new Vector3()), key = `${Math.floor(c.x / this.chunk)},${Math.floor(c.z / this.chunk)}`;
    let chunks = this.parts.get(material); if (!chunks) this.parts.set(material, chunks = new Map());
    const list = chunks.get(key); if (list) list.push(g); else chunks.set(key, [g]);
    return this;
  }
  /** A box by its middle. `turn` in radians about Y. */
  box(material: Material, size: V3, at: V3, turn = 0): this { return this.put(material, new BoxGeometry(...size), new Matrix4().makeRotationY(turn).setPosition(...at)); }
  /** A box between two corners, like the boxes of the level. */
  block(material: Material, min: V3, max: V3): this { return this.box(material, [max[0] - min[0], max[1] - min[1], max[2] - min[2]], [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2]); }
  /** A round bar or pipe between two points. */
  rod(material: Material, from: V3, to: V3, radius: number, sides = 10, radiusTo = radius): this {
    const a = v(from), d = v(to).sub(a), l = d.length(); if (l < 1e-6) return this;
    return this.put(material, new CylinderGeometry(radiusTo, radius, l, sides), new Matrix4().compose(a.addScaledVector(d, 0.5), new Quaternion().setFromUnitVectors(UP, d.normalize()), new Vector3(1, 1, 1)));
  }
  /** A square beam between two points. */
  beam(material: Material, from: V3, to: V3, wide: number, high = wide): this {
    const a = v(from), d = v(to).sub(a), l = d.length(), m = new Matrix4().lookAt(new Vector3(), d, Math.abs(d.y) > l * 0.99 ? new Vector3(1, 0, 0) : UP);
    return this.put(material, new BoxGeometry(wide, high, l), m.setPosition(a.addScaledVector(d, 0.5)));
  }
  /** A pipe that turns at every point, with a bend of the given radius and a flange at both ends. */
  pipe(material: Material, points: V3[], radius: number, bend = radius * 2.5, sides = 12): this {
    const p = points.map(v), bent: Vector3[] = [p[0]!];
    for (let n = 1; n + 1 < p.length; n++) {
      const a = p[n]!.clone().sub(p[n - 1]!), b = p[n + 1]!.clone().sub(p[n]!), r = Math.min(bend, a.length() / 2, b.length() / 2); a.normalize(); b.normalize();
      const from = p[n]!.clone().addScaledVector(a, -r), to = p[n]!.clone().addScaledVector(b, r);
      for (let k = 0; k <= 5; k++) { const t = k / 5; bent.push(from.clone().multiplyScalar((1 - t) ** 2).addScaledVector(p[n]!, 2 * t * (1 - t)).addScaledVector(to, t * t)); }
    }
    bent.push(p.at(-1)!);
    for (let n = 0; n + 1 < bent.length; n++) if (bent[n]!.distanceTo(bent[n + 1]!) > 1e-4) this.rod(material, bent[n]!.toArray(), bent[n + 1]!.toArray(), radius, sides);
    for (const [end, next] of [[p[0]!, p[1]!], [p.at(-1)!, p.at(-2)!]] as const) { const d = next.clone().sub(end).normalize().multiplyScalar(0.07); this.rod(material, end.toArray(), end.clone().add(d).toArray(), radius * 1.5, sides); }
    return this;
  }
  /** A hanging cable, hose or chain line. `sag` in metres. */
  cable(material: Material, from: V3, to: V3, radius = 0.03, sag = 0.4, sides = 6): this {
    const a = v(from), b = v(to), at = (t: number) => a.clone().lerp(b, t).setY(a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t));
    return this.put(material, new TubeGeometry(new CatmullRomCurve3([0, 0.2, 0.4, 0.6, 0.8, 1].map(at)), 14, radius, sides));
  }
  /** Ship's railing along a line on the floor: posts, a handrail and two thinner rails. */
  railing(material: Material, points: V3[], high = 1.05, every = 1.6): this {
    for (let n = 0; n + 1 < points.length; n++) {
      const a = v(points[n]!), b = v(points[n + 1]!), posts = Math.max(1, Math.round(a.distanceTo(b) / every)), up = (p: Vector3, y: number): V3 => [p.x, p.y + y, p.z];
      for (let k = n ? 1 : 0; k <= posts; k++) { const p = a.clone().lerp(b, k / posts); this.rod(material, up(p, 0), up(p, high), 0.03, 6).rod(material, up(p, 0), up(p, 0.03), 0.075, 6); }
      this.rod(material, up(a, high), up(b, high), 0.034, 8); for (const k of [0.36, 0.68]) this.rod(material, up(a, high * k), up(b, high * k), 0.018, 5);
    }
    return this;
  }
  /** A ladder against a wall; `turn` 0 faces +Z. `cage` adds safety hoops. */
  ladder(material: Material, foot: V3, high: number, turn = 0, cage = false): this {
    const c = Math.cos(turn), s = Math.sin(turn), at = (x: number, y: number, z: number): V3 => [foot[0] + x * c + z * s, foot[1] + y, foot[2] - x * s + z * c];
    for (const x of [-0.24, 0.24]) { this.beam(material, at(x, 0, 0.16), at(x, high, 0.16), 0.05, 0.025); for (let y = 0.4; y < high; y += 2) this.rod(material, at(x, y, 0), at(x, y, 0.16), 0.018, 5); }
    for (let y = 0.25; y < high; y += 0.3) this.rod(material, at(-0.24, y, 0.16), at(0.24, y, 0.16), 0.014, 5);
    if (cage) for (let y = 2.2; y <= high; y += 0.9) for (let n = 0; n < 6; n++) { const p = (k: number): V3 => at(-Math.cos(k * Math.PI / 6) * 0.36, y, 0.16 + Math.sin(k * Math.PI / 6) * 0.68); this.rod(material, p(n), p(n + 1), 0.016, 4); }
    return this;
  }
  /** An H beam between two points, as in steel frames. */
  girder(material: Material, from: V3, to: V3, size = 0.3): this {
    const a = v(from), d = v(to).sub(a), l = d.length(), m = new Matrix4().lookAt(new Vector3(), d, Math.abs(d.y) > l * 0.99 ? new Vector3(1, 0, 0) : UP).setPosition(a.addScaledVector(d, 0.5));
    for (const y of [-1, 1]) this.put(material, new BoxGeometry(size, size * 0.1, l).translate(0, y * size * 0.45, 0), m);
    return this.put(material, new BoxGeometry(size * 0.08, size * 0.85, l), m);
  }
  /** Bolt heads in a row between two points; `out` is the way they stick out. */
  bolts(material: Material, from: V3, to: V3, count: number, out: V3, radius = 0.03): this {
    const o = v(out).normalize().multiplyScalar(radius * 0.8);
    for (let n = 0; n < count; n++) { const p = v(from).lerp(v(to), count > 1 ? n / (count - 1) : 0.5); this.rod(material, p.toArray(), p.clone().add(o).toArray(), radius, 6); }
    return this;
  }
  /** Everything collected so far as meshes that receive shadows, and cast them too if asked. What receives none would need a second program for the same paint, and its own call. */
  build(shadows = true): Group {
    const group = new Group(), all = [...this.parts.values()].flatMap((chunks) => [...chunks.values()].flat()), size = all.reduce((b, g) => b.union(g.boundingBox!), new Box3()).getSize(new Vector3());
    // Something small around its own middle would otherwise fall into four pieces.
    const whole = Math.max(size.x, size.z) < this.chunk / 2;
    for (const [material, chunks] of this.parts) for (const list of whole ? [[...chunks.values()].flat()] : chunks.values()) { const m = new Mesh(mergeGeometries(list), material); m.castShadow = shadows; m.receiveShadow = true; group.add(m); for (const g of list) g.dispose(); }
    this.parts.clear();
    return group;
  }
}
