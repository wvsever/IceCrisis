import { DataTexture, Group, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderLib, type WebGLProgramParametersWithUniforms } from 'three';
import { describe, expect, test } from 'vitest';
import { Contact } from '../src/rendering/contact';
import { Snow } from '../src/rendering/snow';
import { pastsOf, snowPatterns } from '../src/rendering/snow-pattern';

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

  test('neighbouring floes never have the same past, and every kind comes by in the first five', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const pasts = pastsOf(seed, 12);
      expect(pasts).toHaveLength(12);
      expect(new Set(pasts.slice(0, 5)).size).toBe(5);
      for (let i = 1; i < pasts.length; i++) expect(pasts[i]).not.toBe(pasts[i - 1]);
    }
    expect(pastsOf(7, 10)).toEqual(pastsOf(7, 10));
  });

  test('the past of a floe stays within bounds and reaches its shader', () => {
    for (let seed = 1; seed <= 50; seed++) for (const { past } of snowPatterns(seed, 10))
      for (const v of past.toArray()) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
    // Bare in broad lanes or not at all: one small patch would look like a hole.
    for (let seed = 1; seed <= 50; seed++) for (const { past } of snowPatterns(seed, 10)) expect(past.x === 0 || past.x > 0.8).toBe(true);
    const floe = floeOf(new MeshStandardMaterial({ map: new DataTexture() }));
    new Snow([floe], 3, contact, false);
    expect((compiled(material(floe)).uniforms.uSnowPast!.value as { toArray(): number[] }).toArray()).toEqual(snowPatterns(3, 1)[0]!.past.toArray());
  });

  test('only broad lanes of bare ice are dark, and its cracks go down along the line of sight', () => {
    const floe = floeOf(new MeshStandardMaterial({ map: new DataTexture() })), snow = new Snow([floe], 1, contact, false);
    const { fragmentShader } = compiled(material(floe));
    // `swept` grows from the edge of a bare place inwards, so a small one never gets past the pale part.
    expect(fragmentShader).toContain('bareIce, smoothstep(0.01, 0.13, swept)');
    // Seen from straight above or from low over the ice, the shift stays bounded.
    expect(fragmentShader).toContain('max(abs(toEye.y), 0.35 * length(toEye))');
    expect(fragmentShader.indexOf('float deep = -side')).toBeGreaterThan(fragmentShader.indexOf('vec2 inward ='));
    snow.dispose();
  });

  test('filters subpixel grain and restricts crystal highlights to resolved powder', () => {
    const source = new MeshStandardMaterial({ map: new DataTexture() });
    const floe = floeOf(source);
    const snow = new Snow([floe], 1, contact, true);
    try {
      const fragment = compiled(material(floe)).fragmentShader;
      expect(fragment).toContain('1.0 - smoothstep(0.25, 0.5, cellsPerPixel)');
      expect(fragment).toContain('snowFootprint(vSnowAt.xz) * 185.6');
      expect(fragment).toContain('grain.xy * 0.055 * grainFade');
      expect(fragment).toContain('powder = snowShare * (1.0 - max(snowGlaze, max(snowBare, snowWet)))');
      expect(fragment).toContain('halfLength > 0.001');
      expect(fragment).toContain('glint * near * powder * 0.8');
      expect(fragment).toContain('jitter.xz = vec2(localTilt.x * vSnowTurn.y');
      expect(fragment.indexOf('float size = snowFootprint(cell)')).toBeLessThan(fragment.indexOf('if (near > 0.0 && powder'));
    } finally {
      snow.dispose();
      (floe.children[0] as Mesh).geometry.dispose();
      source.map?.dispose();
      source.dispose();
    }
  });

  test('temporary shapes keep their plain material', () => {
    const plain = new MeshStandardMaterial(), floe = floeOf(plain);
    new Snow([floe], 1, contact, true);
    expect(material(floe)).toBe(plain);
  });
});
