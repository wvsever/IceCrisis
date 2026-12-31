import type { InstancedMesh, Mesh, Object3D } from 'three';
import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bergs } from '../src/view/bergs.ts';
import { drift } from '../src/view/drift.ts';
import { land } from '../src/view/land.ts';

/** Nearest place to the middle of the arena that anything of it takes up above the water, and a sum over all places. */
function measure(root: Object3D) {
  const p = new Vector3(), at = new Matrix4(); let near = Infinity, sum = 0; root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as Mesh & Partial<InstancedMesh>; if (!m.isMesh) return; const spots = m.geometry.attributes.position!, used = m.geometry.index;
    for (let k = 0; k < (m.count ?? 1); k++) { at.copy(m.matrixWorld); if (m.isInstancedMesh) { m.getMatrixAt!(k, at); at.premultiply(m.matrixWorld); } for (let n = 0; n < (used?.count ?? spots.count); n += m.isInstancedMesh ? 1 : 3) { p.fromBufferAttribute(spots, used ? used.getX(n) : n).applyMatrix4(at); sum += p.x * 3 + p.y * 7 + p.z; if (p.y > -0.5) near = Math.min(near, Math.hypot(p.x, p.z)); } }
  });
  return { near, sum };
}

describe('scenery', () => {
  it('leaves nothing standing that a bear could swim to, and is the same each time', async () => {
    for (const make of [land, bergs, drift]) { const a = measure(await make()), b = measure(await make()); expect(a.near).toBeGreaterThan(95); expect(Number.isFinite(a.sum)).toBe(true); expect(b).toEqual(a); }
  }, 30_000);
});
