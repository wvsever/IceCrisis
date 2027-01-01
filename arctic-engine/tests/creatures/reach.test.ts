import { expect, it } from 'vitest';
import { Group, Object3D, Vector3 } from 'three';
import { Reach } from '../../creatures/reach.ts';

function limb() { const root = new Group(), make = (name: string, on: Object3D, y: number) => { const o = new Object3D(); o.name = name; o.position.y = y; on.add(o); return o; }; root.scale.setScalar(2); root.rotation.y = 0.7; make('paw.L', make('forearm.L', make('upperarm.L', root, 1), -0.4), -0.4).name = 'paw.L'; return root; }
it('brings the paw to what it can reach, as near as it gets to what it cannot, and back to its pose', () => {
  const root = limb(), arm = new Reach(root, 'L'); root.updateWorldMatrix(true, true); const was = arm.end.getWorldPosition(new Vector3()), near = new Vector3(0.5, 1.4, 0.6);
  expect(arm.apply(near, 1, 30)).toBeLessThan(0.02); arm.release(); root.updateWorldMatrix(true, true); expect(arm.end.getWorldPosition(new Vector3()).distanceTo(was)).toBeLessThan(1e-6);
  const far = new Vector3(0, 2, 9); expect(arm.apply(far, 1, 30)).toBeCloseTo(9 - 1.6, 1); arm.release(); arm.apply(near, 0); root.updateWorldMatrix(true, true); expect(arm.end.getWorldPosition(new Vector3()).distanceTo(was)).toBeLessThan(1e-6);
});
