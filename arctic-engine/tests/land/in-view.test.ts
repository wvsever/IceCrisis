import { BoxGeometry, InstancedMesh, Matrix4, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { InView } from '../../land/in-view.ts';

it('draws what the camera sees, all of it again without one, and sends nothing when nothing changed', () => {
  const mesh = new InstancedMesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial(), 12), at = (n: number) => { const m = new Matrix4(); mesh.getMatrixAt(n, m); return new Vector3().setFromMatrixPosition(m); };
  for (let n = 0; n < 12; n++) mesh.setMatrixAt(n, new Matrix4().makeTranslation(Math.cos(n / 12 * 6.283) * 50, 0, Math.sin(n / 12 * 6.283) * 50));
  const view = new InView(mesh), camera = new PerspectiveCamera(60, 1, 0.1, 500); camera.lookAt(50, 0, 0);
  view.choose(camera); expect(mesh.count).toBe(3); for (let n = 0; n < mesh.count; n++) expect(at(n).x).toBeGreaterThan(40);
  const { version } = mesh.instanceMatrix; view.choose(camera); expect(mesh.instanceMatrix.version).toBe(version);
  camera.lookAt(-50, 0, 0); view.choose(camera); expect(mesh.count).toBe(3); for (let n = 0; n < mesh.count; n++) expect(at(n).x).toBeLessThan(-40);
  view.choose(null); expect(mesh.count).toBe(12); expect(at(0).x).toBeCloseTo(50);
});
