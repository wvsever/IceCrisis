import { DataTexture, Group, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderLib, type WebGLProgramParametersWithUniforms } from 'three';
import { describe, expect, test } from 'vitest';
import { Contact } from '../src/rendering/contact';
import { Snow } from '../src/rendering/snow';

const contact = new Contact(new Object3D());
const material = (floe: Object3D) => (floe.children[0] as Mesh).material as MeshStandardMaterial;
const floeOf = (shared: MeshStandardMaterial) => new Group().add(new Mesh(new PlaneGeometry(), shared));
function compiled(m: MeshStandardMaterial) {
  const { vertexShader, fragmentShader } = ShaderLib.standard, shader = { uniforms: {}, vertexShader, fragmentShader } as unknown as WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(shader, null as never);
  return shader;
}

describe('snow on the floes', () => {
  test('finds its places in the shader of Three and brings the shade of the paws', () => {
    const floe = floeOf(new MeshStandardMaterial({ map: new DataTexture() }));
    new Snow([floe], 1, contact, true);
    const shader = compiled(material(floe));
    for (const part of ['contactLight()', 'contactRim()', 'snowRelief(vSnowAt.xz']) expect(shader.fragmentShader).toContain(part);
    expect(shader.vertexShader).toContain('vSnowAt = transformed');
    expect(shader.uniforms).toHaveProperty('uContactDepth');
    expect(material(floe).defines).toHaveProperty('SPARKLE');
  });

  test('two floes of one model get different snow, the same for the same seed', () => {
    const places = [1, 1, 2].map((seed) => {
      const shared = new MeshStandardMaterial({ map: new DataTexture() }), floes = [floeOf(shared), floeOf(shared)];
      new Snow(floes, seed, contact, false);
      return floes.map((f) => (compiled(material(f)).uniforms.uSnowPlace!.value as { toArray(): number[] }).toArray());
    });
    expect(places[0]![0]).not.toEqual(places[0]![1]);
    expect(places[1]).toEqual(places[0]);
    expect(places[2]).not.toEqual(places[0]);
  });

  test('open cracks are bridged by a different amount of snow on every floe, and each has its own old crack', () => {
    const shared = new MeshStandardMaterial({ map: new DataTexture() }), floes = Array.from({ length: 10 }, () => floeOf(shared));
    new Snow(floes, 1, contact, false);
    const seams = floes.map((f) => (compiled(material(f)).uniforms.uSnowSeam!.value as { toArray(): number[] }).toArray());
    for (const part of [0, 1, 2, 3]) expect(new Set(seams.map((s) => s[part])).size).toBe(10);
    // Never all shut or all open.
    for (const [, , , bridged] of seams) { expect(bridged).toBeGreaterThanOrEqual(0.2); expect(bridged).toBeLessThanOrEqual(0.8); }
  });

  test('temporary shapes keep their plain material', () => {
    const plain = new MeshStandardMaterial(), floe = floeOf(plain);
    new Snow([floe], 1, contact, true);
    expect(material(floe)).toBe(plain);
  });
});
