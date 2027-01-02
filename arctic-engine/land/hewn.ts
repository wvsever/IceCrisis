/** Bodies with flat broken faces, for stone and ice. No drawing code, so a game can load it before its renderer. */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

/** Planes as a direction and how far they lie from the middle. */
export type Plane = readonly [Vector3, number];
/** The body that all these planes leave, with worn edges. Its faces are flat and the light bends only in the edges, so few triangles look like broken stone. */
export function hewn(planes: readonly Plane[], worn: number): BufferGeometry {
  const at: number[] = [], normal: number[] = [], index: number[] = [], ends = new Map<string, { n: number; at: Vector3 }[]>(), edges = new Map<string, [number, number]>();
  const key = (p: Vector3) => `${Math.round(p.x * 1e3)},${Math.round(p.y * 1e3)},${Math.round(p.z * 1e3)}`;
  for (const [out, far] of planes) {
    // A great square on this plane, cut by all others.
    const u = new Vector3(Math.abs(out.y) > 0.9 ? 1 : 0, Math.abs(out.y) > 0.9 ? 0 : 1, 0).cross(out).normalize(), v = new Vector3().crossVectors(out, u);
    let ring = [[-9, -9], [9, -9], [9, 9], [-9, 9]].map(([a, b]) => out.clone().multiplyScalar(far).addScaledVector(u, a!).addScaledVector(v, b!));
    for (const [n, d] of planes) {
      if (n === out) continue; const next: Vector3[] = [];
      ring.forEach((p, k) => { const q = ring[(k + 1) % ring.length]!, a = p.dot(n) - d, b = q.dot(n) - d; if (a <= 0) next.push(p); if ((a < 0 && b > 0) || (a > 0 && b < 0)) next.push(p.clone().lerp(q, a / (a - b))); });
      ring = next; if (ring.length < 3) break;
    }
    ring = ring.filter((p, k) => key(p) !== key(ring[(k + 1) % ring.length]!)); if (ring.length < 3) continue;
    const mid = ring.reduce((m, p) => m.add(p), new Vector3()).divideScalar(ring.length), first = at.length / 3;
    ring.forEach((p, k) => {
      const long = p.distanceTo(mid), q = p.clone().lerp(mid, Math.min(0.45, worn / long)), n = out.clone().addScaledVector(q.clone().sub(mid), 0.22).normalize();
      at.push(q.x, q.y, q.z); normal.push(n.x, n.y, n.z); if (k > 1) index.push(first, first + k - 1, first + k);
      const name = key(p), list = ends.get(name); if (list) list.push({ n: first + k, at: q }); else ends.set(name, [{ n: first + k, at: q }]);
    });
    ring.forEach((p, k) => {
      const l = (k + 1) % ring.length, a = key(p), b = key(ring[l]!), other = edges.get(`${b}|${a}`);
      if (other) index.push(first + l, first + k, other[1], first + l, other[1], other[0]); else edges.set(`${a}|${b}`, [first + k, first + l]);
    });
  }
  // Where three faces meet a small one closes the corner.
  const p = (n: number) => new Vector3(at[n * 3], at[n * 3 + 1], at[n * 3 + 2]);
  for (const list of ends.values()) {
    if (list.length < 3) continue; const mid = list.reduce((m, e) => m.add(e.at), new Vector3()).divideScalar(list.length), out = mid.clone().normalize(), u = list[0]!.at.clone().sub(mid).projectOnPlane(out).normalize(), v = new Vector3().crossVectors(out, u);
    const round = list.map((e) => ({ n: e.n, a: Math.atan2(e.at.clone().sub(mid).dot(v), e.at.clone().sub(mid).dot(u)) })).sort((a, b) => a.a - b.a);
    for (let k = 2; k < round.length; k++) { const [a, b, c] = [round[0]!.n, round[k - 1]!.n, round[k]!.n], turned = p(b).sub(p(a)).cross(p(c).sub(p(a))).dot(out) < 0; index.push(a, turned ? c : b, turned ? b : c); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); g.setIndex(index); return g;
}
