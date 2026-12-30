import { describe, expect, it } from 'vitest';
import { AnimationClip, BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three';
import { observeDecodedBear, registerDecodedBear } from '../src/assets/bear-provenance';

function model() {
  const root = new Group(), base = new BoxGeometry(), lower = new BoxGeometry(1, 1, 1);
  base.userData.levels = [{ geometry: base, error: 0 }, { geometry: lower, error: 1 }];
  const mesh = new Mesh(base, new MeshStandardMaterial({ map: new Texture({ width: 4, height: 8 }) }));
  root.add(mesh); root.animations = [new AnimationClip('idle', 1, [])];
  return { root, mesh, lower };
}
const source = { glbSha256: 'a'.repeat(64), levelsSha256: 'b'.repeat(64) };

describe('decoded bear instance provenance', () => {
  it('cannot infer provenance from identical unregistered or placeholder geometry', () => {
    const { root } = model(); expect(observeDecodedBear(root)).toBeNull();
    registerDecodedBear(root, source);
    expect(observeDecodedBear(root)?.source).toEqual(source);
    expect(observeDecodedBear(model().root)).toBeNull();
  });
  it('observes selected LOD by actual geometry reference and material slots', () => {
    const { root, mesh, lower } = model(); registerDecodedBear(root, source);
    mesh.geometry = lower;
    const result = observeDecodedBear(root);
    expect(result?.meshes[0]).toMatchObject({ lod: 1, lodCount: 2, materials: [{ textures: [{ slot: 'map', width: 4, height: 8 }] }] });
    mesh.geometry = new BoxGeometry();
    expect(() => observeDecodedBear(root)).toThrow('substitution');
  });
  it('rejects removed or inserted meshes, including a lookalike shell', () => {
    const { root, mesh } = model(); registerDecodedBear(root, source);
    const shell = new Mesh(new BoxGeometry(), new MeshStandardMaterial()); root.add(shell);
    expect(() => observeDecodedBear(root)).toThrow('Unexpected mesh');
    expect(observeDecodedBear(root, shell)?.shell).not.toBeNull();
    root.remove(mesh); expect(() => observeDecodedBear(root, shell)).toThrow('removed');
  });
});
