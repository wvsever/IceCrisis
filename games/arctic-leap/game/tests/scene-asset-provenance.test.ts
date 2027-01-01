import { describe, expect, it } from 'vitest';
import { BoxGeometry, BufferGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three';
import { observeSceneAssets, registerSceneAsset } from '../src/assets/scene-asset-provenance';
const source = { glbSha256: 'a'.repeat(64), levelsSha256: 'b'.repeat(64) };

describe('decoded scene assets', () => {
  it('rejects lookalike placeholders, incorrect IDs, detached and substituted geometry', () => {
    const scene = new Scene(), root = new Group(), base = new BoxGeometry(), lower = new BoxGeometry();
    base.userData.levels = [{ geometry: base, error: 0 }, { geometry: lower, error: 1 }];
    const mesh = new Mesh(base, new MeshStandardMaterial());
    root.add(mesh); scene.add(root);
    const expected = [{ root, id: 'ice-floe-a' as const }];
    expect(() => observeSceneAssets(scene, expected)).toThrow('substituted decoded scene asset');
    registerSceneAsset(root, 'ice-floe-a', source);
    expect(observeSceneAssets(scene, expected)).toEqual([{ index: 0, id: 'ice-floe-a', ...source, meshes: 1 }]);
    expect(() => observeSceneAssets(scene, [{ root, id: 'ice-floe-b' }])).toThrow('substituted decoded');
    expect(() => observeSceneAssets(scene, [...expected, ...expected])).toThrow('substituted decoded');
    mesh.geometry = lower;
    root.visible = false; // isolation or ordinary culling must not break identity
    expect(observeSceneAssets(scene, expected)).toHaveLength(1);
    mesh.geometry = new BoxGeometry();
    expect(() => observeSceneAssets(scene, expected)).toThrow('substituted scene asset geometry');
    mesh.geometry = base;
    root.remove(mesh);
    expect(() => observeSceneAssets(scene, expected)).toThrow('substituted scene asset geometry');
    root.add(mesh); scene.remove(root);
    expect(() => observeSceneAssets(scene, expected)).toThrow('detached');
  });

  it('accepts what a coat makes of a loaded shape, and no other corners or triangles', () => {
    const scene = new Scene(), root = new Group(), base = new BoxGeometry(), mesh: Mesh = new Mesh(base, new MeshStandardMaterial());
    root.add(mesh); scene.add(root);
    registerSceneAsset(root, 'polar-bear-cub', source);
    const observe = () => observeSceneAssets(scene, [{ root, id: 'polar-bear-cub' }]);
    const made = (from: BufferGeometry, index = from.index) => new BufferGeometry().setAttribute('position', from.getAttribute('position')).setIndex(index);
    mesh.geometry = made(base);
    expect(observe()).toHaveLength(1);
    mesh.geometry = made(base, base.index!.clone());
    expect(observe).toThrow('substituted scene asset geometry');
    mesh.geometry = made(new BoxGeometry(), base.index);
    expect(observe).toThrow('substituted scene asset geometry');
  });
});
