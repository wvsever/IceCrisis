import test from 'node:test';
import assert from 'node:assert/strict';
import { packSurfaceLayers, distantStainlessRoughness } from '../src/surface-packing.js';

const keys = ['baseColor', 'normal', 'orm', 'paint'];
const surfaces = Array.from({ length: 5 }, (_, i) => ({
  name: `surface-${i}`, resolution: 1,
  maps: Object.fromEntries(keys.map(key => [key, `${i}/${key}`])),
}));

test('bounded decode retains exact packed channels, order and material means', async () => {
  let active = 0, peak = 0;
  const decode = async path => {
    const [index, key] = path.split('/'), i = Number(index);
    active++; peak = Math.max(peak, active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    return Uint8Array.from({ baseColor: [100 + i, 80, 60, 255], normal: [127, 128, 255, 255], orm: [200, 64 + i, 0, 255], paint: [220, 220, 220, 255] }[key]);
  };
  const result = await packSurfaceLayers(surfaces, decode);
  assert.equal(peak, 8);
  assert.deepEqual([...result.colour], surfaces.flatMap((_, i) => [100 + i, 80, 60, 220]));
  assert.deepEqual([...result.relief], surfaces.flatMap((_, i) => [127, 128, 64 + i, 200]));
  assert.deepEqual(result.measured.map(m => m.name), surfaces.map(s => s.name));
  assert.deepEqual(result.measured.map(m => m.roughness), surfaces.map((_, i) => (64 + i) / 255));
  const serial = await packSurfaceLayers(surfaces, decode, 1);
  assert.deepEqual(result, serial);
});
test('packing rejects malformed data and invalid concurrency', async () => {
  await assert.rejects(packSurfaceLayers(surfaces, async () => new Uint8Array(3)), /RGBA byte count/);
  await assert.rejects(packSurfaceLayers(surfaces, async () => new Uint8Array(4), 0), /concurrency/);
});

test('distant stainless retains satin roughness and filters unresolved normal variation', () => {
  assert.ok(Math.abs(distantStainlessRoughness({ roughness: .46, variance: 0 }) - .46) < 1e-12);
  assert.ok(Math.abs(distantStainlessRoughness({ roughness: .46, variance: .02 }) - (.46 ** 4 + .04) ** .25) < 1e-12);
  assert.equal(distantStainlessRoughness({ roughness: .9, variance: .5 }), 1);
  assert.ok(Math.abs(distantStainlessRoughness(undefined) - .46) < 1e-12);
});
