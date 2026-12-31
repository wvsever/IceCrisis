import { createHash } from 'node:crypto';
import { Box3, Group, type BufferAttribute, InstancedMesh, Matrix4, Mesh, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { coast, ground, inland } from '../src/view/coast.ts';
import { icebergs } from '../src/view/icebergs.ts';
import { free, PADS, station } from '../src/view/station.ts';

const SUN = new Vector3(0.55, 0.36, -0.7).normalize(), height = ground(PADS);
/** Every corner of what is drawn, except of the light and the smoke, whose shapes only exist on the graphics card. */
function corners(root: Object3D, visit: (p: Vector3, name: string) => void) {
  root.updateMatrixWorld(true); const p = new Vector3(), m = new Matrix4();
  root.traverse((o) => {
    if (!(o instanceof Mesh) || o.name === 'light' || o.name === 'smoke') return; const at = o.geometry.attributes.position!;
    for (let k = 0; k < (o instanceof InstancedMesh ? o.count : 1); k++) { if (o instanceof InstancedMesh) { o.getMatrixAt(k, m); m.premultiply(o.matrixWorld); } else m.copy(o.matrixWorld); for (let n = 0; n < at.count; n++) visit(p.fromBufferAttribute(at, n).applyMatrix4(m), o.name); }
  });
}
const land = coast(SUN, height, free), built = station(height), sea = new Group(); icebergs({ bergs() {}, scenery: sea } as never, {} as never);

describe('the coast', () => {
  it('leaves the shore of the rules and the water around it free', () => {
    let wrong = 0, lumps = 0;
    for (const o of [land, built, sea]) corners(o, (p, name) => { if (p.y < -0.6 || Math.abs(p.x) > 80 || p.z < -38 || p.z > 340) return; if (name !== 'brash') wrong++; else { lumps++; if (p.z > -34.6 || p.y > 0.7) wrong++; } });
    expect(wrong).toBe(0); expect(lumps).toBeGreaterThan(50);
  });
  it('has a crack of some metres behind the shore, all along it', () => { for (let x = -73; x <= 73; x += 0.5) { let z = -34; while (inland(x, z) < 0 && z > -60) z -= 0.1; expect(-34 - z).toBeGreaterThan(4); if (x < 50) expect(-34 - z).toBeLessThan(8.5); } });
  it('keeps icebergs fifteen metres and more from the ice', () => corners(sea, (p) => { if (Math.abs(p.x) < 88 && p.z > -49 && p.z < 345) expect.fail(`iceberg at ${p.x}, ${p.z}`); }));
  it('stands on dry land', () => { for (const [x, z, r] of PADS) { expect(inland(x, z)).toBeGreaterThan(3); expect(height(x, z)).toBeGreaterThan(0.8); expect(Math.abs(height(x + r * 0.7, z) - height(x, z))).toBeLessThan(0.05); } });
  it('is the same every time', () => {
    const print = (o: Object3D) => { const h = createHash('sha256'); o.traverse((m) => { if (m instanceof Mesh) for (const a of Object.values(m.geometry.attributes as Record<string, BufferAttribute>)) h.update(new Uint8Array(a.array.buffer)); }); return h.digest('hex'); };
    expect(print(coast(SUN, height, free))).toBe(print(land)); expect(print(station(height))).toBe(print(built)); expect(new Box3().setFromObject(built).max.y).toBeGreaterThan(30);
  });
});
