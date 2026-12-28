import { Object3D } from 'three';
import { describe, expect, test } from 'vitest';
import { Contact, shadeAt } from '../src/rendering/contact';

function bear() {
  const model = new Object3D();
  for (const [name, x, y, z] of [['fingersL', 0.1, 0.03, 0.2], ['fingersR', -0.1, 0.03, 0.2], ['toesL', 0.1, 0.03, -0.3], ['toesR', -0.1, 0.03, -0.3], ['belly', 0, 0.4, 0], ['chest', 0, 0.45, 0.2]] as const) {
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
    const model = bear(), contact = new Contact(model), { uContact, uContactDepth, uContactSole } = contact.uniforms;
    model.position.set(5, 0.25, 7);
    model.getObjectByName('fingersL')!.position.y += 0.2;
    contact.update(model, 0.25);
    expect(uContact.value[1]!.x).toBeCloseTo(4.9);
    expect(uContact.value[1]!.y).toBeCloseTo(7.2);
    expect(uContactDepth.value[0]).toBe(0);
    expect(uContactDepth.value[1]).toBeCloseTo(0.6);
    // The snow gives way under each sole, and nowhere else.
    expect(uContactSole.value[0]).toBeCloseTo(0.45);
    expect(uContactSole.value[1]).toBeCloseTo(0.25);
    contact.update(model, null);
    expect(uContactDepth.value.every((x) => x === 0)).toBe(true);
    expect(uContactSole.value.every((x) => x > 10)).toBe(true);
  });

  test('a climbing bear touches the snow only with what is over the ice, and also with its chest', () => {
    const model = bear(), contact = new Contact(model), { uContactDepth, uContactSole } = contact.uniforms;
    model.position.set(0, 0.25, 0);
    // Standing, the chest is far too high to shade the snow by itself.
    contact.update(model, 0.25);
    expect(uContactDepth.value[5]).toBe(0);
    model.getObjectByName('chest')!.position.y = 0.1;
    contact.update(model, 0.25, null, (_, z) => (z > 0 ? 1 : 0));
    expect(uContactDepth.value.map((x) => x > 0)).toEqual([true, true, false, false, false, true]);
    expect(uContactSole.value.map((x) => x < 1)).toEqual([true, true, false, false]);
  });

  test('a bear without those joints has none', () => {
    const contact = new Contact(new Object3D());
    contact.update(new Object3D(), 0.25);
    expect(contact.uniforms.uContactDepth.value.every((x) => x === 0)).toBe(true);
  });
});
