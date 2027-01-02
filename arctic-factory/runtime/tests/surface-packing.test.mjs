import test from 'node:test';
import assert from 'node:assert/strict';
import { packSurfaceLayers, distantStainlessRoughness, distantSurfaceRoughness, specularFootprintWeight } from '../src/surface-packing.js';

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

test('constant tilted normals have no central variance; roughness fourth moment is retained', async () => {
  const result = await packSurfaceLayers([{ name: 'tilted', resolution: 2, maps: Object.fromEntries(keys.map(k => [k, k])) }], async key => Uint8Array.from(Array.from({ length: 4 }, (_, i) => ({ baseColor: [100, 100, 100, 255], normal: [180, 128, 244, 255], orm: [255, i % 2 ? 200 : 50, 0, 255], paint: [255, 255, 255, 255] }[key])).flat()));
  const m = result.measured[0];
  assert.ok(m.variance < 1e-12);
  assert.ok(Math.abs(m.roughnessFourth - ((200 / 255) ** 4 + (50 / 255) ** 4) / 2) < 1e-12);
  assert.ok(distantSurfaceRoughness(m) > m.roughness);
  assert.equal(distantSurfaceRoughness(undefined), .88);
});
test('opposing normal slopes retain variance', async () => {
  const result = await packSurfaceLayers([{ name: 'rough', resolution: 2, maps: Object.fromEntries(keys.map(k => [k, k])) }], async key => Uint8Array.from(Array.from({ length: 4 }, (_, i) => ({ baseColor: [100, 100, 100, 255], normal: [i % 2 ? 192 : 63, 128, 238, 255], orm: [255, 90, 0, 255], paint: [255, 255, 255, 255] }[key])).flat()));
  assert.ok(result.measured[0].variance > .12);
  assert.ok(distantSurfaceRoughness(result.measured[0]) > 90 / 255);
});
test('elongated footprints receive specular filtering even when their other axis is short', () => {
  const size = 1024, dx = n => [n / size, 0], dy = n => [0, n / size];
  assert.equal(specularFootprintWeight(dx(1), dy(1), size), 0);
  assert.equal(specularFootprintWeight(dx(8), dy(1), size), .5);
  assert.equal(specularFootprintWeight(dx(64), dy(.25), size), 1);
  assert.equal(specularFootprintWeight(dx(.25), dy(64), size), 1);
  assert.equal(specularFootprintWeight(dx(0), dy(0), size), 0);
  assert.equal(specularFootprintWeight(dx(128), dy(128), size), 1);
});
