import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, ShaderLib, Skeleton, SkinnedMesh, SphereGeometry, Texture } from 'three';
import { describe, expect, test } from 'vitest';
import { Fur, layersAsked, layersAt } from '../src/rendering/fur';
import { refineBearAnatomyMaterials } from '../src/rendering/bear-anatomy-materials';
import { furBases } from '../../../../arctic-engine/creatures/fur-base.ts';
import { measureLocks } from '../../../../arctic-engine/creatures/locks.ts';
import { FUR_DIRECT_OPTICS, furnish, furShadow, furUniforms, type FurPart } from '../src/rendering/fur-shader';
import { strandField } from '../../../../arctic-engine/creatures/strands.ts';
import { QUALITY } from '../src/rendering/quality';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

const triangles = (g: BufferGeometry) => g.index!.count / 3;

/** A ball with hair that stands off by 2 cm on its upper half and is bare below. */
function hairyBall(segments = 64): BufferGeometry {
  const geometry = new SphereGeometry(0.3, segments, segments / 2), { normal, position } = geometry.attributes, count = position!.count;
  const uv1 = new Float32Array(count * 2), uv2 = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const length = position!.getY(i) > 0 ? 0.02 : 0;
    uv1.set([normal!.getX(i) * length, normal!.getY(i) * length], i * 2);
    uv2.set([normal!.getZ(i) * length, 0.5], i * 2);
  }
  geometry.setAttribute('uv1', new BufferAttribute(uv1, 2)).setAttribute('uv2', new BufferAttribute(uv2, 2));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * 4), 4)).setAttribute('skinWeight', new BufferAttribute(new Float32Array(count * 4), 4));
  return geometry;
}

function bear(geometry = hairyBall()) {
  const model = new Object3D(), joint = new Object3D(), skeleton = new Skeleton([joint as never]);
  const coat = new MeshStandardMaterial({ name: 'bear-coat' }), body = new SkinnedMesh(geometry, coat);
  model.add(joint, body);
  model.updateMatrixWorld(true);
  body.bind(skeleton);
  return { model, body, coat, skeleton };
}

describe('layers', () => {
  test('one instanced mesh repeats the skin on the same skeleton, within the triangles of each quality', () => {
    for (const { fur: quality } of Object.values(QUALITY)) {
      const { model, body, skeleton } = bear(), fur = Fur.grow(model, quality)!;
      expect(fur.shell.skeleton).toBe(skeleton);
      expect(fur.shell.parent).toBe(body.parent);
      expect(fur.shell.castShadow).toBe(false);
      expect(fur.shell.geometry.userData.levels).toBeUndefined();
      expect(fur.shell.geometry.attributes.position).toBe(body.geometry.attributes.position);
      expect(fur.shell.geometry.instanceCount * triangles(fur.shell.geometry)).toBeLessThanOrEqual(quality.layers * quality.triangles * 1.05);
      fur.dispose();
    }
  });

  test('a model that is too detailed gets fewer layers, not more triangles', () => {
    const { model } = bear(hairyBall(128)), fur = Fur.grow(model, { layers: 16, mirror: 4, triangles: 4000 })!;
    expect(triangles(fur.shell.geometry)).toBeGreaterThan(8000);
    expect(fur.layers.main).toBeLessThan(10);
    expect(fur.layers.main).toBeGreaterThan(2);
    fur.dispose();
  });

  test('the mirror image has its own number, and none at all hides the hair', () => {
    const { model, body } = bear(), fur = Fur.grow(model, { layers: 10, mirror: 0, triangles: 4000 })!;
    fur.use('mirror');
    expect(fur.shell.visible).toBe(false);
    fur.use('main');
    expect([fur.shell.visible, fur.shell.geometry.instanceCount]).toEqual([true, 10]);
    expect(body.castShadow).toBe(false);
    fur.dispose();
  });

  test('from far away fewer layers do, but the game camera gets them all', () => {
    expect(layersAt(16, 5.4)).toBe(16);
    expect(layersAt(16, 14)).toBe(8);
    expect(layersAt(16, 500)).toBe(4);
    expect(layersAt(2, 500)).toBe(2);
    const { model } = bear(), fur = Fur.grow(model, { layers: 16, mirror: 4, triangles: 4000 })!, camera = new PerspectiveCamera();
    camera.position.set(0, 0, 14);
    fur.use('main', camera);
    expect(fur.shell.geometry.instanceCount).toBe(8);
    fur.dispose();
  });

  test('fixed main-pass reuse preserves bound coat inputs after distance-adaptive rendering', () => {
    const { model } = bear(), fur = Fur.grow(model, { layers: 16, mirror: 4, triangles: 4000 })!;
    const camera = new PerspectiveCamera();
    fur.weather({ time: 3, mode: 'ice', wet: 0.3, line: 0.2, snow: 0.1, coatSnow: 0.4 });
    fur.lit(0.7);
    fur.float(() => 0.2, 1, 2, 3);
    fur.use('main');
    const before = fur.presentationInputs(), material = fur.shell.material;
    expect(before).toMatchObject({ pipeline: 'webgl2-glsl', layers: fur.layers.main, wet: 0.3, wetLine: 0.2,
      snow: 0.1, coatSnow: 0.4, bounce: 0.7, sea: [0.2, 0, 0], lap: 3 });
    camera.position.set(0, 0, 14); fur.use('main', camera);
    expect(fur.presentationInputs().layers).toBeLessThan(before.layers);
    fur.use('main');
    expect(fur.presentationInputs()).toEqual(before);
    expect(fur.shell.material).toBe(material);
    expect(fur.drawn().shellLayers).toBe(fur.layers.main);
    fur.dispose();
  });

  test('a model without hair data stays as it is', () => {
    const { model, body, coat } = bear();
    body.geometry.deleteAttribute('uv2');
    expect(Fur.grow(model, QUALITY.high.fur)).toBeNull();
    expect(body.material).toBe(coat);
    expect(model.children).toHaveLength(2);
    expect(Fur.grow(new Object3D().add(new Mesh(new PlaneGeometry(), coat)), QUALITY.high.fur)).toBeNull();
  });

  test('releases every material and the hair picture', () => {
    const { model, body } = bear(), fur = Fur.grow(model, QUALITY.high.fur)!, released: string[] = [];
    for (const m of [fur.shell.material, body.material as MeshStandardMaterial, body.customDepthMaterial!]) m.addEventListener('dispose', () => released.push(m.type));
    fur.dispose();
    expect(released).toHaveLength(3);
  });

  test('the address can ask for a number of layers', () => {
    expect(layersAsked('?debug&fur=0')).toBe(0);
    expect(layersAsked('?debug&fur=24')).toBe(24);
    expect(layersAsked('?debug&fur=999')).toBe(32);
    for (const search of ['?debug', '?fur=', '?fur=-3', '?fur=many', '?fur=2.5']) expect(layersAsked(search)).toBeNull();
  });
});

test('the simplified base stays finer where the hair is short, because less hair covers it', async () => {
  await MeshoptSimplifier.ready;
  const skin = hairyBall(), { position, uv1, uv2 } = skin.attributes;
  // Lumpy all over, like a face or a paw.
  for (let i = 0; i < position!.count; i++) {
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)], lump = 1 + 0.03 * Math.sin(x * 40) * Math.sin(y * 40) * Math.sin(z * 40);
    position!.setXYZ(i, x * lump, y * lump, z * lump);
  }
  skin.computeVertexNormals();
  const { normal } = skin.attributes;
  // As before on the upper half, and a quarter of that length below.
  for (let i = 0; i < position!.count; i++) {
    const length = position!.getY(i) > 0 ? 0.02 : 0.005;
    uv1!.setXY(i, normal!.getX(i) * length, normal!.getY(i) * length);
    uv2!.setX(i, normal!.getZ(i) * length);
  }
  const [base] = furBases(skin, [800]), index = base!.index!;
  let above = 0, below = 0;
  for (let i = 0; i < index.count; i += 3) {
    const y = position!.getY(index.getX(i)) + position!.getY(index.getX(i + 1)) + position!.getY(index.getX(i + 2));
    if (y > 0) above++; else below++;
  }
  expect(below).toBeGreaterThan(above * 1.3);
});

test('the simplified base keeps the hairy part only', async () => {
  await MeshoptSimplifier.ready;
  const skin = hairyBall(), [fine, coarse] = furBases(skin, [1000, 400]) as [BufferGeometry, BufferGeometry], { position } = fine.attributes;
  expect(triangles(fine)).toBeLessThanOrEqual(1000);
  expect(triangles(coarse)).toBeLessThanOrEqual(400);
  expect(triangles(coarse)).toBeGreaterThan(200);
  for (const i of fine.index!.array) expect(position!.getY(i)).toBeGreaterThan(-0.05);
});

describe('strands', () => {
  const size = 32, data = strandField(size, 10, 2), mean = (channel: number, of = (v: number) => v) => {
    let sum = 0;
    for (let i = channel; i < data.length; i += 4) sum += of(data[i]! / 255);
    return sum / size ** 3;
  };
  test('are the same every time', () => expect(strandField(size, 10, 2)).toEqual(data));
  test('leave no bare skin and are of different lengths', () => {
    let least = 255, most = 0;
    for (let i = 0; i < data.length; i += 4) { least = Math.min(least, data[i]!); most = Math.max(most, data[i]!); }
    expect(least).toBeGreaterThan(40);
    expect(most).toBeGreaterThan(220);
    expect(mean(0)).toBeGreaterThan(0.3);
    expect(mean(0)).toBeLessThan(0.75);
  });
  test('gather into tufts without a seam in any direction', () => {
    for (const across of [1, size, size * size]) for (let i = 0; i < size ** 3; i++) {
      const at = Math.floor(i / across) % size, next = at + 1 < size ? i + across : i - across * (size - 1);
      expect(Math.abs(data[i * 4 + 2]! - data[next * 4 + 2]!)).toBeLessThan(70);
    }
  });
  test('carry the square of their height', () => expect(mean(1)).toBeCloseTo(mean(0, (v) => v * v), 1));
});

describe('locks', () => {
  /** One upright strip on top of the ball; `turned` has the picture upside down. */
  const strip = (turned: boolean) => {
    const g = new PlaneGeometry(0.01, 0.04, 1, 2).translate(0, 0.32, 0), { uv } = g.attributes;
    if (turned) for (let i = 0; i < uv!.count; i++) uv!.setY(i, 1 - uv!.getY(i));
    return g;
  };
  test('know their root and their height in the coat, whichever way the picture runs', () => {
    for (const turned of [false, true]) {
      const g = strip(turned);
      measureLocks(g, hairyBall());
      const { furLock, position } = g.attributes;
      for (let i = 0; i < position!.count; i++) {
        expect(furLock!.getX(i)).toBeCloseTo((position!.getY(i) - 0.3) / 0.04, 4);
        expect(furLock!.getY(i)).toBeCloseTo((position!.getY(i) - 0.3) / 0.02, 1);
      }
    }
  });
});

test('every piece of the shader still finds its place in Three', () => {
  const uniforms = furUniforms(null as never);
  for (const part of ['shell', 'skin', 'lock'] as FurPart[]) {
    const material = new MeshStandardMaterial(), shader = { ...ShaderLib.physical } as never as { uniforms: object; vertexShader: string; fragmentShader: string };
    shader.uniforms = {};
    furnish(material, part, uniforms);
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.uniforms).toMatchObject({ uStrands: uniforms.uStrands });
    expect(shader.fragmentShader).toContain('RE_Direct_Fur');
    expect(shader.vertexShader).toContain('vFurRoot = position');
  }
  const shadow = { vertexShader: ShaderLib.depth.vertexShader };
  furShadow().onBeforeCompile(shadow as never, null as never);
  expect(shadow.vertexShader).toContain('uv2.x');
});


test('layered groom uses authored height and a shared strand field in both shell passes', () => {
  const uniforms = furUniforms(null as never);
  for (const steps of [1, 4]) {
    const material = new MeshStandardMaterial(), shader = { ...ShaderLib.physical, uniforms: {} };
    furnish(material, 'shell', uniforms, steps);
    material.onBeforeCompile(shader as never, null as never);
    const fragment = shader.fragmentShader;
    expect(material.defines?.FUR_STEPS).toBe(steps);
    expect(fragment).toContain('if (vFur.y <= 0.0004) discard;');
    expect(fragment).toContain('float undercoatHeight = mix(0.52, 0.38, longHair);');
    expect(fragment).toContain('float undercoatDensity = mix(0.96, 0.86, longHair);');
    expect(fragment).toContain('float underReach = undercoatHeight + 0.12 * (reach.w - 0.5);');
    expect(fragment).toContain('float a = max(guardCoverage, underCoverage);');
    expect(fragment).toContain('alpha * furSkinShare * smoothstep');
    expect(fragment.match(/textureGrad\(uStrands, root, dx, dy\)/g)).toHaveLength(1);
    material.dispose();
  }
});

test('optical coat response preserves the standard lighting and exposure pipeline for each variant', () => {
  const uniforms = furUniforms(null as never);
  const keys = new Set<string>();
  for (const part of ['skin', 'shell', 'lock'] as FurPart[]) for (const steps of [1, 4]) {
    const material = new MeshStandardMaterial();
    const shader = { ...ShaderLib.physical, uniforms: {} };
    furnish(material, part, uniforms, steps);
    material.onBeforeCompile(shader as never, null as never);
    const f = shader.fragmentShader;
    expect(f.indexOf('furShare = furSkinShare;')).toBeLessThan(f.indexOf('float dryFurRoughness'));
    expect(f).toContain('mix(diffuse * furScattered(directOpen, material.diffuseContribution), vec3(1.0), transmitted)');
    expect(f).toContain('RE_Direct_Physical');
    expect(f).toContain('validHalf * shine');
    expect(f).toContain('#include <tonemapping_fragment>');
    expect(f).toContain('#include <colorspace_fragment>');
    expect(f).not.toContain('vec3(1.20, 1.22, 1.25)');
    expect(material.defines?.FUR_STEPS).toBe(steps);
    keys.add(material.customProgramCacheKey());
    material.dispose();
  }
  expect(keys.size).toBe(6);
  expect(uniforms.uRootTint.value.r).toBeGreaterThan(uniforms.uRootTint.value.b);
});

test('the direct scattering approximation is bounded across grazing, frontal and backlit views', () => {
  // Numerical reference for the shader's convex scattering mix, not a GPU execution test.
  for (const diffuse of [0, 0.1, 0.5, 1]) for (const light of [0.32, 0.5, 1])
    for (const thin of [0, 0.5, 1]) for (const guard of [0, 0.5, 1])
      for (const wet of [0, 0.5, 1]) for (const against of [0, 0.5, 1]) for (const rim of [0, 0.5, 1]) {
        const transmission = 0.38 * thin * (0.35 + 0.65 * guard) * (1 - 0.6 * wet) * against * rim;
        const scatter = diffuse * light * (1 - transmission) + transmission;
        expect(scatter).toBeGreaterThanOrEqual(0);
        expect(scatter).toBeLessThanOrEqual(1);
        if (!thin || !against || !rim) expect(scatter).toBeCloseTo(diffuse * light);
      }
});

test('the water laps against every part of the coat in the same game time, and only moves on with it', () => {
  const { model, body } = bear(), fur = Fur.grow(model, QUALITY.high.fur)!, shaders = [body, fur.shell].map(({ material }) => {
    const shader = { uniforms: {} as Record<string, { value: number }>, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    (material as MeshStandardMaterial).onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain('uniform float uLap;');
    return shader;
  });
  for (const time of [0, 3.5, 3.5, 9]) {
    fur.float(() => 0.1, 2, 3, time);
    for (const { uniforms } of shaders) expect(uniforms.uLap!.value).toBe(time);
  }
  fur.dispose();
});

test('live legacy skin retains its authored roughness and texture, fiber shells remain independent', () => {
  const { model, body, coat, skeleton } = bear(), map = new Texture();
  coat.roughness = 0.27;
  coat.roughnessMap = map;
  coat.aoMap = map;
  coat.metalness = 1;
  coat.metalnessMap = map;
  refineBearAnatomyMaterials([model]);
  const fur = Fur.grow(model, QUALITY.high.fur)!;
  const material = body.material as MeshStandardMaterial;
  expect(material.roughness).toBe(0.27);
  expect(material.roughnessMap).toBe(map);
  expect((fur.shell.material as MeshStandardMaterial).roughness).toBe(1);
  for (const variant of [material, fur.shell.material as MeshStandardMaterial]) {
    expect(variant.metalness).toBe(0);
    expect(variant.metalnessMap).toBe(map);
    expect(variant.roughnessMap).toBe(map);
    expect(variant.aoMap).toBe(map);
  }
  fur.use('mirror');
  expect((fur.shell.material as MeshStandardMaterial).metalness).toBe(0);
  fur.use('main');
  const shader = { ...ShaderLib.physical, uniforms: {} };
  material.onBeforeCompile(shader as never, null as never);
  expect(shader.fragmentShader).toContain('vFur.y / (1.0 - 0.35 * furWet)) * furPaleMask');
  expect(shader.fragmentShader).toContain('furRelief * furShare * mix');
  expect(shader.fragmentShader).toContain('BRDF_Lambert(material.diffuseContribution) * furShare;');
  fur.dispose(); body.geometry.dispose(); fur.shell.geometry.dispose(); coat.dispose(); map.dispose(); skeleton.dispose();
});

test('grazing coat openness is bounded, preserves exposed tips and weakens at distant footprints', () => {
  // Numerical reference for the two shader recipes; not a GPU execution result.
  const { grazingNear, grazingFar } = FUR_DIRECT_OPTICS;
  const open = (light: number, depth: number, nl: number, far: number) => {
    const grazing = 1 - Math.max(0, Math.min(1, nl));
    return light * (1 - (1 - depth) * (1 - light) * grazing ** 2 * (grazingNear + (grazingFar - grazingNear) * far));
  };
  for (const light of [0, 0.32, 0.6, 1]) for (const depth of [0, 0.5, 1])
    for (const nl of [-1, 0, 0.5, 1]) for (const far of [0, 0.5, 1]) {
      const result = open(light, depth, nl, far);
      expect(result).toBeGreaterThanOrEqual(0);
      expect(result).toBeLessThanOrEqual(light);
      if (nl === 1 || depth === 1 || light === 1) expect(result).toBe(light);
      expect(open(light, depth, nl, 1)).toBeGreaterThanOrEqual(open(light, depth, nl, 0));
    }
  expect(open(0.5, 0.1, 0, 0)).toBeLessThan(open(0.5, 0.9, 0, 0));
  expect(open(0.5, 0.1, 0, 0)).toBeLessThan(open(0.5, 0.1, 0.5, 0));
});

test('directional highlight filtering broadens the primary lobe without increasing its peak', () => {
  const { farDryPower, farWetPower } = FUR_DIRECT_OPTICS;
  for (const guard of [0, 0.5, 1]) for (const wet of [0, 0.5, 1]) {
    const dry = 16 + 20 * guard, near = dry + (70 - dry) * wet;
    const distant = farDryPower + (farWetPower - farDryPower) * wet;
    for (const far of [0, 0.5, 1]) {
      const power = near + (distant - near) * far, scale = Math.sqrt(power / near);
      expect(power).toBeGreaterThan(0);
      expect(power).toBeLessThanOrEqual(near);
      expect(scale).toBeGreaterThan(0);
      expect(scale).toBeLessThanOrEqual(1);
      if (far === 0) expect(scale).toBe(1);
      expect(scale / Math.sqrt(power)).toBeCloseTo(1 / Math.sqrt(near), 10);
    }
  }
  const material = new MeshStandardMaterial(), shader = { ...ShaderLib.physical, uniforms: {} };
  furnish(material, 'shell', furUniforms(null as never));
  material.onBeforeCompile(shader as never, null as never);
  expect(shader.fragmentShader).toContain('grazing * grazing * mix(0.75, 0.35, furFar)');
  expect(shader.fragmentShader).toContain('sqrt(primaryPower / nearPower)');
  expect(shader.fragmentShader).toContain('* directOpen * validHalf * shine');
  material.dispose();
});
