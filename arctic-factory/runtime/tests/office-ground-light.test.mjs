import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { normalizeLighting, skyIlluminance } from '../src/lighting.js';

test('office lighting opts into snow bounce without changing direct or diffuse sky inputs', async () => {
  const { lighting } = JSON.parse(await readFile(new URL('../../scenes/AF-LANDSCAPE-006.layout.json', import.meta.url), 'utf8'));
  for (const raw of lighting.profiles) {
    const legacy = structuredClone(raw);
    delete legacy.sky.parameters.groundAlbedo;
    const before = normalizeLighting(legacy), after = normalizeLighting(raw);
    assert.equal(before.sky.groundAlbedo, 0.22);
    assert.equal(after.sky.groundAlbedo, 0.5);
    assert.deepEqual(after.ignored, []);
    assert.deepEqual(after.sun, before.sun);
    assert.deepEqual(skyIlluminance(after), skyIlluminance(before));
    assert.equal(after.exposureEv100, before.exposureEv100);
    for (const value of [-1, 1.1, NaN, Infinity]) {
      const bad = structuredClone(raw);
      bad.sky.parameters.groundAlbedo = value;
      assert.throws(() => normalizeLighting(bad), /groundAlbedo/);
    }
  }
});
