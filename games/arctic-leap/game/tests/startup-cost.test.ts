import { expect, test } from 'vitest';
import { reliefTexture } from '../src/rendering/snow-pattern';
import { edgeInfo, FLOE_SHAPES } from '../src/simulation/shapes';
import { DEFAULT_SEED, LAUNCH_SEED, generateCourse } from '../src/world/generate';

const digest = async (data: string | Uint8Array<ArrayBuffer>) => {
  const hash = await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data);
  return Array.from(new Uint8Array(hash).subarray(0, 8), (v) => v.toString(16).padStart(2, '0')).join('');
};

const sources = import.meta.glob<string>(['../src/**/*.ts', '../models.ts', '../../../../arctic-engine/*/**/*.{ts,mjs}', '!**/node_modules/**', '!../../../../arctic-engine/tests/**'], { query: '?raw', import: 'default', eager: true });

/** Modules that arrive together with `entry`: static imports only, without those that are types. */
function arrivingWith(entry: string) {
  const files = new Set<string>(), packages = new Set<string>();
  const visit = (file: string) => {
    const source = sources[file];
    if (source === undefined) throw new Error(`No module ${file}`);
    if (files.has(file)) return;
    files.add(file);
    for (const [, type, names, from] of source.matchAll(/^(?:import|export)\s+(type\s+)?(?:([^;'"]*?)\sfrom\s+)?'([^']+)'/gm)) {
      const listed = /^\{([^}]*)\}$/.exec(names?.trim() ?? '')?.[1]?.split(',').map((n) => n.trim()).filter(Boolean);
      if (type || listed?.every((n) => n.startsWith('type '))) continue;
      if (!from!.startsWith('.')) packages.add(from!);
      else {
        const path = file.split('/').slice(0, -1);
        for (const step of from!.split('/')) if (step === '..' && path.at(-1) !== '..') path.pop(); else if (step !== '.') path.push(step);
        const resolved = path.join('/');
        visit(resolved.endsWith('.mjs') ? resolved : `${resolved.replace(/\.ts$/, '')}.ts`);
      }
    }
  };
  visit(`../src/${entry}`);
  return { files, packages };
}

test('the game starts without the code of the WebGPU renderer', () => {
  const { files, packages } = arrivingWith('game.ts');
  // The walk works at all.
  expect(files.size).toBeGreaterThan(50);
  expect(packages).toContain('three');
  expect([...arrivingWith('rendering/node-scene.ts').files].some((f) => f.includes('/arctic-engine/tsl/'))).toBe(true);
  expect([...packages].filter((p) => /^three\/(webgpu|tsl)/.test(p))).toEqual([]);
  expect(arrivingWith('rendering/node-scene.ts').packages).toContain('three/webgpu');
});

test('measured edges give exactly the distance and normal of a direct calculation', () => {
  for (const { outline } of Object.values(FLOE_SHAPES)) for (let n = 0; n < 5000; n++) {
    const x = Math.sin(n) * 4, z = Math.cos(n * 1.7) * 4;
    let best = { inset: Infinity, nx: 0, nz: 0 };
    outline.forEach((a, i) => {
      const b = outline[(i + 1) % outline.length]!, ex = b.x - a.x, ez = b.z - a.z, length = Math.hypot(ex, ez);
      const nx = -ez / length, nz = ex / length, inset = (x - a.x) * nx + (z - a.z) * nz;
      if (inset < best.inset) best = { inset, nx, nz };
    });
    expect(edgeInfo(outline, x, z)).toEqual(best);
  }
});

test('ice a metre away from a point is always clear of it, so the course check may skip it', () => {
  for (const { outline } of Object.values(FLOE_SHAPES)) {
    const reach = Math.max(...outline.map((p) => Math.hypot(p.x, p.z))) + 1;
    for (let a = 0; a < 3600; a++) expect(edgeInfo(outline, Math.cos(a / 3600 * 2 * Math.PI) * reach, Math.sin(a / 3600 * 2 * Math.PI) * reach).inset).toBeLessThan(-0.1);
  }
});

test('courses and snow relief stay as they are, to the last bit', async () => {
  // Course fingerprints intentionally refreshed after stable closest-point tie handling (0d245afe).
  // Node/Chromium rounding must not select different equal-distance fish-path endpoints.
  // Preserve exact generated-course and snow-relief regression coverage.
  expect(await Promise.all([DEFAULT_SEED, 1, 7, LAUNCH_SEED].map((seed) => digest(JSON.stringify(generateCourse(seed)))))).toEqual(['669903f1d7baaf4c', '014a4ee2d900da6a', '5ca9895f1c1df7d6', '3a81f2ffdedff1a6']);
  expect(await digest(reliefTexture().image.data as Uint8Array<ArrayBuffer>)).toBe('c726c17361cb39c5');
});
