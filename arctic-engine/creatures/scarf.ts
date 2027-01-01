/** A knitted scarf that fits the neck of any bear, whatever its coat. Two games use it. */
import { BufferAttribute, BufferGeometry, Vector3, type Object3D, type SkinnedMesh } from 'three';

const scarves = new WeakMap<BufferGeometry, BufferGeometry>();
/** A scarf around the neck of the bear, measured on its coat as it stands at rest: from the root of a bone, across its line. For the space of that bone. */
export function scarf(coat: SkinnedMesh, neck: Object3D, way: Vector3) {
  const known = scarves.get(coat.geometry); if (known) return known;
  const ROUND = 36, wide = new Float32Array(ROUND), into = neck.matrixWorld.clone().invert().multiply(coat.matrixWorld), v = new Vector3(), up = way.clone(), side = new Vector3(1, 0, 0).transformDirection(neck.matrixWorld.clone().invert()); side.addScaledVector(up, -side.dot(up)).normalize(); const front = side.clone().cross(up);
  const n = coat.geometry.attributes.position!.count, SHIFT = 0.03; for (let k = 0; k < n; k++) { coat.getVertexPosition(k, v).applyMatrix4(into); if (Math.abs(v.dot(up) - SHIFT) > 0.022) continue; const x = v.dot(side), z = v.dot(front), r = Math.hypot(x, z); if (r > 0.3) continue; const a = Math.round((Math.atan2(z, x) / (Math.PI * 2) + 1) * ROUND) % ROUND; wide[a] = Math.max(wide[a]!, r); }
  for (let pass = 0; pass < 3; pass++) { const was = wide.slice(); for (let k = 0; k < ROUND; k++) { const a = was[(k + ROUND - 1) % ROUND]!, b = was[(k + 1) % ROUND]!; wide[k] = was[k] ? Math.max(was[k]! * 0.5 + (a + b) * 0.25, was[k]! * 0.98) : Math.max(a, b); } }
  const S = 72, C = 10, at: number[] = [], ribbon: number[] = [], index: number[] = [];
  for (let i = 0; i <= S; i++) for (let j = 0; j <= C; j++) {
    const t = i / S, a = t * Math.PI * 2, f = t * ROUND, k = Math.floor(f), r = wide[k % ROUND]! * (1 - f + k) + wide[(k + 1) % ROUND]! * (f - k), b = (j / C) * Math.PI * 2;
    // Two turns that lie over one another, in folds.
    const fold = 1 + 0.16 * Math.sin(a * 5 + 1) + 0.1 * Math.sin(a * 9), out = r + 0.004 + (0.016 + 0.005 * Math.cos(b * 2)) * (Math.cos(b) + 0.35) * fold, high = SHIFT + Math.sin(b) * 0.042 * (1 + 0.12 * Math.sin(a * 4)) + 0.008 * Math.sin(a * 3 + 2);
    v.copy(up).multiplyScalar(high).addScaledVector(side, Math.cos(a) * out).addScaledVector(front, Math.sin(a) * out); at.push(v.x, v.y, v.z); ribbon.push(0, Math.sin(b), 0, 0);
    if (i < S && j < C) { const a = i * (C + 1) + j, b = a + C + 1; index.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('ribbon', new BufferAttribute(new Float32Array(ribbon), 4)); g.setIndex(index); g.computeVertexNormals();
  // The knot is on the nape: the place that lies highest while the bear stands.
  let top = -Infinity; const knot = new Vector3(); for (let k = 0; k < at.length; k += 3) { v.set(at[k]!, at[k + 1]!, at[k + 2]!); const y = v.clone().applyMatrix4(neck.matrixWorld).y; if (y > top) { top = y; knot.copy(v); } } g.userData.knot = knot;
  scarves.set(coat.geometry, g); return g;
}
