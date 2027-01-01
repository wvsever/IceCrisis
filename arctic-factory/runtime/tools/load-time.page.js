// Fetches, checks and unpacks a package as a game does, and draws nothing. Driven by load-time.mjs.
import { positionWorld } from 'three/tsl';
import { readContent } from '../src/content.js';
import { loadScenePackage } from '../src/loader.js';
import { createNoiseTexture } from '../src/noise.js';

window.measure = async () => {
  const started = performance.now(), pkg = await loadScenePackage('/package/'), loaded = performance.now();
  await readContent(pkg, { textures: [], geometries: new Set(), materials: null }, { noise: createNoiseTexture(), anisotropy: 4, shadowPosition: positionWorld });
  return { fetchMs: Math.round(loaded - started), unpackMs: Math.round(performance.now() - loaded), totalMs: Math.round(performance.now() - started) };
};
