import { Mesh, MeshBasicMaterial, MeshStandardMaterial, Scene } from 'three';
import { expect, it } from 'vitest';
import { gtaoMaterial, withGtaoMaterials } from '../../picture/gtao-frame.ts';

it('admits only opaque depth-writing PBR materials without cutouts', () => {
  const opaque = new MeshStandardMaterial();
  expect(gtaoMaterial(opaque)).toBe(true);
  for (const settings of [{ transparent: true }, { depthWrite: false }, { alphaTest: 0.5 }]) {
    const m = new MeshStandardMaterial(settings);
    expect(gtaoMaterial(m)).toBe(false); m.dispose();
  }
  const basic = new MeshBasicMaterial();
  expect(gtaoMaterial(basic)).toBe(false);
  opaque.dispose(); basic.dispose();
});

it('preserves shared material visibility and child traversal even when drawing throws', () => {
  const scene = new Scene(), opaque = new MeshStandardMaterial(), basic = new MeshBasicMaterial();
  const invisible = new MeshBasicMaterial({ visible: false });
  const root = new Mesh(undefined, basic), child = new Mesh(undefined, opaque);
  root.add(child); scene.add(root, new Mesh(undefined, basic), new Mesh(undefined, invisible));
  expect(() => withGtaoMaterials(scene, () => {
    expect(basic.visible).toBe(false);
    expect(invisible.visible).toBe(false);
    expect(opaque.visible).toBe(true);
    expect(child.visible).toBe(true);
    throw Error('mask failure');
  })).toThrow('mask failure');
  expect(basic.visible).toBe(true);
  expect(invisible.visible).toBe(false);
  expect(opaque.visible).toBe(true);
  opaque.dispose(); basic.dispose(); invisible.dispose();
});
