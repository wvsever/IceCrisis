import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';
import { Matrix4, PerspectiveCamera, Plane, Vector3, Vector4 } from 'three/webgpu';
import { canonicalJson, descriptorIdentity, parseStrictJson, sha256Hex } from '../src/canonical.js';
import { exposureFromEv100, normalizeLighting, skyIlluminance, sunDirection } from '../src/lighting.js';
import { chooseLevel, distanceToBox, parseLodNode, projectedErrorPixels, selectLod, summarizeLods } from '../src/lod.js';
import { MATERIAL_NAMES, createSnowField, normalizeMaterials } from '../src/materials.js';
import { SURFACES, normalizeSurfaces } from '../src/structure.js';
import { createCellTexture, createSolidTexture } from '../src/noise.js';
import { cascadeSplits, createSun } from '../src/shadows.js';
import { obliqueProjection } from '../src/water.js';
import { parseArguments, planCases, verifyCase } from '../capture.mjs';
import { decodePng, encodePng, pixelStatistics } from '../tools/png.mjs';
import { PROFILES } from './fixture.mjs';

const near = (a, b, tolerance = 1e-9) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not ${b}`);

test('canonical JSON follows the frozen contract', async () => {
  assert.equal(canonicalJson({ b: 1.0, a: [-0, 1e-7, 'é'], '\u{1f600}': 1, '\uffff': 2 }), '{"a":[0,1e-7,"é"],"b":1,"\uffff":2,"\u{1f600}":1}');
  for (const bad of [NaN, Infinity, 2 ** 53, 1e300, 'e\u0301']) assert.throws(() => canonicalJson(bad));
  assert.throws(() => parseStrictJson('{"a":{"b":1,"\\u0062":2}}'), { code: 'invalid-json' });
  assert.deepEqual(parseStrictJson('[{"a":"},{"},{"a":1}]'), [{ a: '},{' }, { a: 1 }]);
  const base = { a: 1 }, id = await descriptorIdentity(base);
  assert.deepEqual(await descriptorIdentity({ ...base, revision: 'x', stage: 'TST', stageReceipt: 'y' }), id);
  assert.equal(id.revision, `r-${id.contentSha256.slice(0, 32)}`);
});

test('canonical JSON agrees with the shared contract vectors', async () => {
  const vectors = JSON.parse(await readFile(new URL('../../contracts/vectors/canonical.json', import.meta.url)));
  assert.ok(vectors.positive.length && vectors.negative.length);
  for (const v of vectors.positive) {
    const text = canonicalJson(parseStrictJson(v.input));
    assert.equal(text, v.canonical, v.name); assert.equal(await sha256Hex(new TextEncoder().encode(text)), v.sha256, v.name);
  }
  for (const v of vectors.negative) if (typeof v.input === 'string') assert.throws(() => canonicalJson(parseStrictJson(v.input)), undefined, v.name);
});

test('sun direction, exposure and lighting validation', () => {
  for (const [azimuth, expected] of [[0, [0, 0, -1]], [90, [1, 0, 0]], [180, [0, 0, 1]], [270, [-1, 0, 0]]]) sunDirection(azimuth, 0).forEach((v, i) => near(v, expected[i], 1e-12));
  near(sunDirection(123, 90)[1], 1);
  near(exposureFromEv100(15) * 1.2 * 2 ** 15, 1);
  for (const p of PROFILES) { const n = normalizeLighting(p); assert.deepEqual(n.ignored, []); assert.ok(skyIlluminance(n).every(x => x > 1000 && x < 60000)); }
  assert.throws(() => normalizeLighting({ ...PROFILES[0], sky: { recipe: 'nebula', parameters: {} } }), /Unknown sky recipe/);
  assert.throws(() => normalizeLighting({ ...PROFILES[0], sunIlluminanceLux: NaN }));
  assert.deepEqual(normalizeLighting({ ...PROFILES[0], sky: { recipe: 'overcast', parameters: { turbidity: 3 } } }).ignored, ['turbidity']);
});

test('LOD selection follows projected error and is deterministic', () => {
  const levels = [{ lod: 2, geometricErrorMetres: 8 }, { lod: 0, geometricErrorMetres: 0 }, { lod: 1, geometricErrorMetres: 2 }];
  const at = distance => selectLod(levels, { distance, verticalFovDegrees: 50, viewportHeight: 1080, pixelThreshold: 1 });
  assert.deepEqual([10, 2000, 3000, 9000, 9500].map(at), [0, 0, 1, 1, 2]);
  assert.ok(projectedErrorPixels(2, 3000, 50, 1080) <= 1 && projectedErrorPixels(2, 2000, 50, 1080) > 1);
  assert.equal(at(3000), at(3000));
  assert.throws(() => selectLod([{ lod: 0 }], { distance: 1, verticalFovDegrees: 50, viewportHeight: 1 }), /no measured/);
  assert.equal(distanceToBox([0, 5, 0], [-1, 0, -1], [1, 2, 1]), 3);
  assert.deepEqual(parseLodNode('AF-TERRAIN-001/tile_0_1/lod2'), { assetId: 'AF-TERRAIN-001', part: 'tile_0_1', lod: 2 });
  assert.equal(parseLodNode('terrain/lod0'), null);
});

test('the LOD policy of the descriptor is obeyed', () => {
  const levels = [0, 5, 20].map((geometricErrorMetres, lod) => ({ lod, geometricErrorMetres }));
  const view = distance => ({ distance, verticalFovDegrees: 50, viewportHeight: 1080, pixelThreshold: 1 });
  const policy = { type: 'distance', switchDistancesMetres: [800, 2500] };
  assert.deepEqual([0, 799.9, 800, 2499, 2500, 9000].map(d => chooseLevel(policy, levels, view(d)).lod), [0, 0, 1, 1, 2, 2]);
  // The policy wins over the runtime's own pixel threshold, and the receipt says what the choice costs.
  const at = chooseLevel(policy, levels, view(1000));
  assert.equal(at.policy, 'distance'); near(at.projectedErrorPixels, projectedErrorPixels(5, 1000, 50, 1080), 0.01); assert.ok(at.projectedErrorPixels > 1);
  assert.equal(chooseLevel({ type: 'fixed', level: 2 }, levels, view(1)).lod, 2);
  assert.deepEqual([chooseLevel(undefined, levels, view(1000)).lod, chooseLevel(null, levels, view(1000)).policy], [0, 'projected-error']);
  for (const [bad, message] of [[{ type: 'distance', switchDistancesMetres: [900, 800] }, /increase/], [{ type: 'distance' }, /increase/],
    [{ type: 'distance', switchDistancesMetres: [1, 2, 3] }, /switches to 4/], [{ type: 'latest' }, /Unknown LOD policy/]]) assert.throws(() => chooseLevel(bad, levels, view(5)), message);
  assert.deepEqual(summarizeLods([{ node: 'AF-A-001/x', lod: 0 }, { node: 'AF-A-001/y', lod: 0 }, { node: 'AF-B-001/x', lod: 2 }]), { 'AF-A-001': { lod0: 2 }, 'AF-B-001': { lod2: 1 } });
});

test('cell texture tiles, is deterministic and has crisp joints', () => {
  const make = () => createCellTexture({ size: 128, cells: 8 }).image.data, d = make(), at = (x, y, c) => d[((y & 127) * 128 + (x & 127)) * 4 + c];
  assert.deepEqual(make(), d);
  // The step across the wrap is no larger than steps inside.
  const step = x => { let s = 0; for (let y = 0; y < 128; y++) s += Math.abs(at(x, y, 2) - at(x + 1, y, 2)); return s; };
  assert.ok(step(127) <= Math.max(...Array.from({ length: 127 }, (_, x) => step(x))));
  const joints = d.filter((v, i) => i % 4 === 2 && v < 40).length, faces = d.filter((v, i) => i % 4 === 2 && v > 250).length;
  assert.ok(joints > 200 && faces > joints);
  const mean = c => d.reduce((s, v, i) => i % 4 === c ? s + v : s, 0) / (128 * 128);
  near(mean(0), 127.5, 8); near(mean(1), 127.5, 8); // no lean on average, so nothing is relit as a whole
});

test('mirror clip plane is exact for conventional and reversed depth', () => {
  const camera = new PerspectiveCamera(50, 16 / 9, 0.2, 14000);
  camera.position.set(3, -12, 40); camera.lookAt(0, 30, -500); camera.updateMatrixWorld();
  const plane = new Plane(new Vector3(0, 1, 0), 0).applyMatrix4(camera.matrixWorldInverse), p4 = new Vector4(...plane.normal.toArray(), plane.constant);
  for (const options of [{ reversedDepth: false, zeroToOne: true }, { reversedDepth: true }, { reversedDepth: false, zeroToOne: false }]) {
    const m = new Matrix4().multiplyMatrices(obliqueProjection(camera.projectionMatrix, p4, options), camera.matrixWorldInverse);
    const depth = y => { const v = new Vector4(5, y, -300, 1).applyMatrix4(m); return v.z / v.w; };
    const atPlane = options.reversedDepth ? 1 : options.zeroToOne ? 0 : -1;
    near(depth(0), atPlane, 1e-6);
    // Above the water is kept, below is clipped.
    const outside = d => options.reversedDepth ? d > 1 : d < atPlane;
    assert.equal(outside(depth(10)), false); assert.equal(outside(depth(-10)), true);
  }
});

test('shadow cascades cover near to far without gaps', () => {
  const s = cascadeSplits(4, 12000);
  assert.equal(s.length, 5); near(s[0], 4, 1e-9); near(s[4], 12000, 1e-6);
  assert.ok(s.every((v, i) => !i || v > s[i - 1]));
  // A wide first cascade has coarse texels, which show as stripes on flat floes near the camera.
  assert.ok(s[1] < 80, `first cascade reaches ${s[1]} m`);
});

test('the shadow receiver offset is measured in texels of the fitted cascades', () => {
  const sun = createSun({ mapSize: 2048 }), view = new PerspectiveCamera(50, 16 / 9, 0.1, 14000);
  view.position.set(0, 6, 0); view.updateMatrixWorld();
  sun.position.set(-0.7, 0.45, 0.5); sun.updateMatrixWorld();
  sun.shadow.updateMatrices(sun, view);
  const texels = sun.shadow.texelMetres.value.toArray(), ends = sun.shadow.handover.value.toArray();
  sun.shadow._cameras.forEach((c, i) => near(texels[i], (c.right - c.left) / 2042, texels[i] * 0.01));
  assert.ok(texels[0] < 0.12, `${texels[0]} m`); assert.ok(ends.every((v, i) => !i || v > ends[i - 1]));
});

test('material table: defaults, unknown, duplicate and missing entries', () => {
  const table = () => ({ materials: MATERIAL_NAMES.map(name => ({ name, tileMetres: 4, maps: { baseColor: 'a', normal: { path: 'b' }, orm: 'c' } })) });
  assert.equal(normalizeMaterials(table()).get('af-rock').scalars.normalStrength, 1);
  const broken = change => { const t = table(); change(t.materials); return () => normalizeMaterials(t); };
  assert.throws(broken(m => m.pop()), /Missing material/); assert.throws(broken(m => m.push(m[0])), /Duplicate/);
  assert.throws(broken(m => { m[0].name = 'lava'; }), /Unknown/); assert.throws(broken(m => { delete m[1].maps.orm; }), /missing orm/);
  assert.throws(broken(m => { m[2].scalars = { ior: 'x' }; }), /ior/);
});

test('snow map: a bad place, extent or height scale is refused before anything is decoded', async () => {
  const good = { size: 4, origin: [0, 0], extentMetres: 12, ground: { size: 4, stepMetres: 0.1, lowestMetres: 0 } };
  for (const change of [{ extentMetres: 0 }, { origin: [0] }, { origin: [0, NaN] }, { ground: undefined }, { ground: { stepMetres: 0 } }])
    await assert.rejects(createSnowField({ ...good, ...change }, new Uint8Array(), new Uint8Array()), /Snow map/);
});

test('surface table: order, gaps, sizes and missing maps are refused', async () => {
  const maps = Object.fromEntries(['baseColor', 'normal', 'orm', 'paint'].map(key => [key, { path: `${key}.png` }]));
  const table = () => ({ surfaceLayout: 'road-paint-v1', materials: SURFACES.flatMap(([name, textured], surfaceIndex) => textured ? [{ name, surfaceIndex, resolution: 64, maps: { ...maps } }] : []) });
  const wanted = SURFACES.filter(([, textured]) => textured).map(([name]) => name), reversed = table(); reversed.materials.reverse();
  assert.deepEqual(normalizeSurfaces(reversed).map(s => s.name), wanted);
  assert.equal(wanted.length, 18);
  assert.equal(wanted.at(-1), 'road-paint');
  const broken = change => { const t = table(); change(t.materials); return () => normalizeSurfaces(t); };
  // Each historical layout must contain exactly its original append-only prefix.
  assert.throws(broken(m => m.pop()), new RegExp(`needs ${wanted.length} surfaces`));
  for (const [layout, count] of [[undefined, 13], ['facade-coating-v1', 14], ['architectural-metals-v1', 16], ['architectural-paving-v1', 17]]) {
    const historical = table(); historical.materials = historical.materials.slice(0, count);
    if (layout === undefined) delete historical.surfaceLayout;
    else historical.surfaceLayout = layout;
    assert.deepEqual(normalizeSurfaces(historical).map(s => s.name), wanted.slice(0, count));
    historical.materials.pop();
    assert.throws(() => normalizeSurfaces(historical), /needs .* surfaces/);
  }
  assert.throws(broken(m => { m[0].surfaceIndex = 1; m[1].surfaceIndex = 0; }), /not at index/);
  assert.throws(broken(m => { m[3].resolution = 128; }), /resolution/); assert.throws(broken(m => { delete m[2].maps.paint; }), /missing paint/);
  // Vertices store an index into this list, so the producer must hold the same one.
  const source = await readFile(new URL('../../producer/af_producer/structures/surfaces.py', import.meta.url), 'utf8');
  assert.deepEqual([...source.matchAll(/^    \("([a-z-]+)", (None|[\d.]+)\)/gm)].map(m => [m[1], m[2] !== 'None']), SURFACES.map(([name, textured]) => [name, textured]));
});

test('capture planning and verification fail closed', () => {
  const scene = { cameras: [{ id: 'a' }, { id: 'b' }], lightingProfiles: [{ id: 'p' }] };
  assert.deepEqual(planCases(scene, {}).map(c => c.id), ['a--p', 'b--p']);
  assert.throws(() => planCases(scene, { cameras: 'a,c' }), /Missing camera c/); assert.throws(() => planCases(scene, { profiles: 'x' }), /Missing lighting/);
  assert.throws(() => planCases(scene, { cases: 'a:p,a:p' }), /Duplicate case/);
  assert.throws(() => parseArguments(['--package', 'x', '--out', 'y', '--bakend', 'webgpu']), /Unknown argument/);
  const noisy = new Uint8Array(32 * 32 * 3).map((_, i) => i * 73 % 256), png = encodePng(32, 32, 3, noisy);
  const plan = { camera: 'a', profile: 'p', backend: 'webgpu', width: 32, height: 32 };
  const good = { state: 'ready', backend: { actual: 'webgpu' }, errors: [], camera: { id: 'a' }, lighting: { id: 'p' }, commit: 'c' };
  const problems = (receipt, image = png, page = []) => verifyCase(plan, { page, png: image, receipt, commit: 'c' }).problems;
  assert.deepEqual(problems(good), []);
  assert.match(problems({ ...good, backend: { actual: 'webgl2' } })[0], /backend is webgl2/);
  assert.match(problems(good, png, ['page error: x'])[0], /page error/); assert.ok(problems(null).length);
  assert.match(problems(good, encodePng(32, 32, 3, new Uint8Array(32 * 32 * 3)))[0], /blank/);
  assert.match(problems(good, png.subarray(0, 60))[0], /Corrupt|truncated|PNG|range/i);
  assert.match(problems({ ...good, commit: 'd' })[0], /built from d/);
});

test('PNG round trip', () => {
  const pixels = new Uint8Array(5 * 4 * 4).map((_, i) => i * 31 % 256), image = decodePng(encodePng(5, 4, 4, pixels));
  assert.deepEqual([image.width, image.height, ...image.pixels], [5, 4, ...pixels]);
  assert.ok(pixelStatistics(image).distinctColours > 1);
});

test('architecture: no legacy renderer, raw shaders, game imports or remote URLs in the shipped page', async () => {
  const root = new URL('..', import.meta.url), names = ['main.js', 'index.html', ...(await readdir(new URL('src/', root))).map(n => `src/${n}`)];
  assert.ok(names.length > 10);
  const banned = [/\bWebGLRenderer\b/, /\b(?:Raw)?ShaderMaterial\b/, /\bonBeforeCompile\b/, /\bShaderChunk\b/, /\b(?:wgslFn|glslFn)\b/, /\bEffectComposer\b/, /games\//, /https?:\/\//, /from 'three'/, /\beval\(|new Function\b/];
  for (const name of names) { const text = await readFile(new URL(name, root), 'utf8'); for (const pattern of banned) assert.doesNotMatch(text, pattern, name); }
  const manifest = JSON.parse(await readFile(new URL('package.json', root)));
  assert.equal(manifest.dependencies.three, '0.188.0');
});

test('a part that the game lays its own snow on loses its snow and nothing else', async () => {
  const { sweep } = await import('../src/land.js'), { SURFACES } = await import('../src/structure.js'), { BufferGeometry, BufferAttribute } = await import('three/webgpu');
  const snow = SURFACES.findIndex(([name]) => name === 'snow'), g = new BufferGeometry(), mask = new Uint8Array(6 * 4); for (let n = 0; n < 6; n++) { mask[n * 4] = 200; mask[n * 4 + 3] = n < 3 ? (n ? 1 : SURFACES.findIndex(([name]) => name === 'asphalt')) : snow; }
  g.setAttribute('_afmask', new BufferAttribute(mask, 4, true)); g.setIndex([0, 1, 2, 3, 4, 5]); sweep(g); assert.deepEqual([...g.index.array], [0, 1, 2]); assert.deepEqual([0, 1, 2].map(n => mask[n * 4]), [0, 200, 200]);
});

test('noise in space is centred, has three independent fields and no seam where it repeats', () => {
  const { data, width } = createSolidTexture({ cells: 4, texels: 4 }).image, at = (x, y, z, c) => data[((z * width + y) * width + x) * 4 + c] / 127.5 - 1;
  let sum = 0, same = 0, inside = 0, seam = 0;
  for (let z = 0; z < width; z++) for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) { sum += at(x, y, z, 0); same += at(x, y, z, 0) * at(x, y, z, 1); if (x) inside = Math.max(inside, Math.abs(at(x, y, z, 0) - at(x - 1, y, z, 0))); }
    seam = Math.max(seam, Math.abs(at(0, y, z, 0) - at(width - 1, y, z, 0)));
  }
  assert.ok(Math.abs(sum / width ** 3) < 0.08 && Math.abs(same / width ** 3) < 0.03 && seam <= inside * 1.1, `${sum / width ** 3} ${same / width ** 3} ${seam} ${inside}`);
});
