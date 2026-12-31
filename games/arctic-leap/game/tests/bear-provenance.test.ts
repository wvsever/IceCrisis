import { describe, expect, it } from 'vitest';
import { AnimationClip, BoxGeometry, DataTexture, Group, Mesh, MeshStandardMaterial, MeshBasicMaterial, Data3DTexture } from 'three';
import { observeDecodedBear, prepareBearFurEvidence, prepareDecodedBearTextures, registerDecodedBear, registerBearFurMaterial, registerBearWireMaterial } from '../src/assets/bear-provenance';

function model() {
  const root = new Group(), base = new BoxGeometry(), lower = new BoxGeometry(1, 1, 1);
  base.userData.levels = [{ geometry: base, error: 0 }, { geometry: lower, error: 1 }];
  const mesh = new Mesh(base, new MeshStandardMaterial({ map: new DataTexture(new Uint8Array(4 * 8 * 4), 4, 8) }));
  root.add(mesh); root.animations = [new AnimationClip('idle', 1, [])];
  return { root, mesh, lower };
}
const source = { glbSha256: 'a'.repeat(64), levelsSha256: 'b'.repeat(64) };
async function register(root: Group) { await prepareDecodedBearTextures(root); registerDecodedBear(root, source); }

describe('decoded bear instance provenance', () => {
  it('cannot infer provenance from identical unregistered or placeholder geometry', async () => {
    const { root } = model(); expect(observeDecodedBear(root)).toBeNull();
    await register(root);
    expect(observeDecodedBear(root)?.source).toEqual(source);
    expect(observeDecodedBear(model().root)).toBeNull();
  });
  it('observes selected LOD and source pixel digest from the actual texture binding', async () => {
    const { root, mesh, lower } = model(); await register(root);
    mesh.geometry = lower;
    const result = observeDecodedBear(root);
    expect(result?.meshes[0]).toMatchObject({ lod: 1, lodCount: 2, materials: [{ textures: [{ slot: 'map', width: 4, height: 8, encoding: 'typed-array', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }] }] });
    mesh.geometry = new BoxGeometry();
    expect(() => observeDecodedBear(root)).toThrow('substitution');
  });
  it('rejects same-name material and texture replacements, missing slots and swapped image objects', async () => {
    const { root, mesh } = model(); await register(root);
    const original = mesh.material, texture = original.map!;
    mesh.material = original.clone();
    expect(() => observeDecodedBear(root)).toThrow('material substitution');
    mesh.material = original;
    original.map = texture.clone();
    expect(() => observeDecodedBear(root)).toThrow('texture substitution');
    original.map = null;
    expect(() => observeDecodedBear(root)).toThrow('Missing decoded');
    original.map = texture;
    texture.image = { data: new Uint8Array(4 * 8 * 4), width: 4, height: 8 };
    expect(() => observeDecodedBear(root)).toThrow('texture substitution');
  });
  it('admits only registered coat variants and source base geometry', async () => {
    const { root, mesh } = model(); await register(root);
    const original = mesh.material, coat = original.clone(), strands = new Data3DTexture(new Uint8Array(4), 1, 1, 1);
    const shell = new Mesh(mesh.geometry, coat); root.add(shell);
    expect(() => observeDecodedBear(root)).toThrow('Unexpected mesh');
    expect(() => observeDecodedBear(root, shell)).toThrow('coat source');
    Object.assign(coat, { positionNode: {}, colorNode: {}, roughnessNode: {}, outputNode: {} });
    let bound = strands;
    registerBearFurMaterial(coat, { source: original, mesh, part: 'shell', soft: true, steps: 4, strands,
      pipeline: 'webgpu-tsl', boundStrands: () => bound });
    await prepareBearFurEvidence(root);
    expect(observeDecodedBear(root, shell)?.shell?.materials[0]?.variant).toMatchObject({ strandTexture: { bytes: 4, sha256: expect.stringMatching(/^[0-9a-f]{64}$/) }, shader: { pipeline: 'webgpu-tsl', programKey: null } });
    bound = new Data3DTexture(new Uint8Array(4), 1, 1, 1);
    expect(() => observeDecodedBear(root, shell)).toThrow('strand texture');
    bound = strands;
    strands.generateMipmaps = !strands.generateMipmaps;
    expect(() => observeDecodedBear(root, shell)).toThrow('strand texture');
    strands.generateMipmaps = !strands.generateMipmaps;
    const compile = coat.onBeforeCompile;
    coat.onBeforeCompile = () => {};
    expect(() => observeDecodedBear(root, shell)).toThrow('shader configuration');
    coat.onBeforeCompile = compile;
    expect(observeDecodedBear(root, shell)?.shell?.base).toEqual({ kind: 'lod', index: 0 });
    shell.geometry = new BoxGeometry();
    expect(() => observeDecodedBear(root, shell)).toThrow('coat base');
    shell.geometry = mesh.geometry;
    root.remove(mesh); expect(() => observeDecodedBear(root, shell)).toThrow('removed');
  });
  it('distinguishes an explicit diagnostic wireframe from ordinary substituted material', async () => {
    const { root, mesh } = model(); await register(root);
    const wire = new MeshBasicMaterial({ wireframe: true });
    const target = mesh as Mesh;
    target.material = wire;
    expect(() => observeDecodedBear(root)).toThrow('material substitution');
    registerBearWireMaterial(wire);
    expect(observeDecodedBear(root)?.meshes[0]?.materials[0]?.variant.kind).toBe('diagnostic-wireframe');
    wire.wireframe = false;
    expect(() => observeDecodedBear(root)).toThrow('wireframe material');
  });
});
