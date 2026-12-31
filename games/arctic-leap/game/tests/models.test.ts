import type { Object3D } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { expect, test } from 'vitest';
import { MODEL_IDS } from '../src/assets/ids';
import { packLevels, unpackLevels } from '../src/assets/levels';
import { addLevels } from '../src/assets/simplify';
import { addFurBase } from '../../../../arctic-engine/creatures/fur-base.ts';
import { read, readShape, write } from './model-files.mjs';

const load = async (id: string): Promise<Object3D> => (await new GLTFLoader().parseAsync(readShape(`${id}.glb`).buffer, '')).scene;

const shape = (model: Object3D) => {
  const found: unknown[] = [];
  model.traverse((o) => {
    const { levels, fur } = (o as any).geometry?.userData ?? {};
    if (levels || fur) found.push([levels?.map((l: any) => [l.error, l.geometry.index.count]), fur?.map((g: any) => g.index.count)]);
  });
  return found;
};

// `npm run models` writes the files; otherwise they have to be exactly what the models give.
test.each(MODEL_IDS)('%s brings its own simpler versions', { timeout: 60_000 }, async (id) => {
  const model = await load(id);
  await addLevels(model);
  await addFurBase(model);
  const made = packLevels(model);
  if (import.meta.env.MODE === 'write') write(`${id}.levels`, made);
  const kept = read(`${id}.levels`);
  expect(kept.length === made.length && kept.every((byte, i) => byte === made[i]), 'run `npm run models`').toBe(true);

  const fresh = await load(id);
  unpackLevels(fresh, made.buffer);
  expect(shape(fresh).length).toBeGreaterThan(0);
  expect(shape(fresh)).toEqual(shape(model));
});

test('simpler versions of another model are refused', async () => {
  expect(() => unpackLevels({ traverse() {} } as unknown as Object3D, read('iceberg.levels').buffer)).toThrow('another model');
});
