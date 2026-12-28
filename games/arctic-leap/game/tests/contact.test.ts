import { Group, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, ShaderLib, type WebGLProgramParametersWithUniforms } from 'three';
import { describe, expect, test } from 'vitest';
import { Contact, shadeAt } from '../src/rendering/contact';

function bear() {
  const model = new Object3D();
  for (const [name, x, y, z] of [['fingersL', 0.1, 0.03, 0.2], ['fingersR', -0.1, 0.03, 0.2], ['toesL', 0.1, 0.03, -0.3], ['toesR', -0.1, 0.03, -0.3], ['belly', 0, 0.4, 0]] as const) {
    const joint = new Object3D();
    joint.name = name;
    joint.position.set(x, y, z);
    model.add(joint);
  }
  return model;
}

describe('the shade under the paws', () => {
  test('is darkest on the ice and gone when the paw is lifted', () => {
    expect(shadeAt(0, 0.6, 0.16)).toBeCloseTo(0.6);
    expect(shadeAt(-0.05, 0.6, 0.16)).toBeCloseTo(0.6);
    expect(shadeAt(0.08, 0.6, 0.16)).toBeLessThan(0.3);
    expect(shadeAt(0.16, 0.6, 0.16)).toBe(0);
  });

  test('follows each paw, and there is none away from the ice', () => {
    const model = bear(), contact = new Contact(model, []), { uContact, uContactDepth } = contact.uniforms;
    model.position.set(5, 0.25, 7);
    model.getObjectByName('fingersL')!.position.y += 0.2;
    contact.update(model, 0.25);
    expect(uContact.value[1]!.x).toBeCloseTo(4.9);
    expect(uContact.value[1]!.y).toBeCloseTo(7.2);
    expect(uContactDepth.value[0]).toBe(0);
    expect(uContactDepth.value[1]).toBeCloseTo(0.6);
    contact.update(model, null);
    expect(uContactDepth.value.every((x) => x === 0)).toBe(true);
  });

  test('a bear without those joints leaves the snow as it is', () => {
    const material = new MeshStandardMaterial(), before = material.onBeforeCompile;
    const contact = new Contact(new Object3D(), [new Mesh(new PlaneGeometry(), material)]);
    contact.update(new Object3D(), 0.25);
    expect(material.onBeforeCompile).toBe(before);
    expect(contact.uniforms.uContactDepth.value.every((x) => x === 0)).toBe(true);
  });

  test('finds its place in the shader of Three', () => {
    const material = new MeshStandardMaterial(), { vertexShader, fragmentShader } = ShaderLib.standard;
    new Contact(bear(), [new Group().add(new Mesh(new PlaneGeometry(), material))]);
    const shader = { uniforms: {}, vertexShader, fragmentShader } as unknown as WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, null as never);
    expect(shader.fragmentShader).toContain('contactLight()');
    expect(shader.uniforms).toHaveProperty('uContactDepth');
  });
});
