import { DataTexture, Group, Mesh, MeshStandardMaterial, Texture, type WebGLRenderer } from 'three';
import { expect, test } from 'vitest';
import { drawnIn, shadersReady, texturesOf } from '../src/rendering/prepare';

test('finds what is drawn, also when it is out of sight for now, but nothing inside a hidden group', () => {
  const scene = new Group(), shown = new Mesh(), later = new Mesh(), group = new Group(), inside = new Mesh(), child = new Mesh();
  later.visible = false;
  shown.add(child);
  group.add(inside);
  scene.add(shown, later, group);
  expect(drawnIn(scene, [group])).toEqual([shown, child, later]);
  expect(drawnIn(scene)).toEqual([shown, child, later, inside]);
});

const renderer = (ready: () => boolean) => ({ info: { programs: [{ isReady: () => true }, { isReady: ready }] } }) as unknown as WebGLRenderer;

test('waits until every shader is ready, but not for ever', async () => {
  let asked = 0;
  await shadersReady(renderer(() => ++asked > 3));
  expect(asked).toBe(4);
  await shadersReady(renderer(() => false), 30);
});

test('finds every picture of the materials once, and only those that have arrived', () => {
  const map = new DataTexture(new Uint8Array(4), 1, 1), rough = new DataTexture(new Uint8Array(4), 1, 1), empty = new Texture();
  const one = new Mesh(undefined, new MeshStandardMaterial({ map, roughnessMap: rough, metalnessMap: rough })), two = new Mesh(undefined, [new MeshStandardMaterial({ map, normalMap: empty })]);
  expect([...texturesOf([one, two])]).toEqual(expect.arrayContaining([map, rough]));
  expect(texturesOf([one, two]).size).toBe(2);
});
