// SYNTHETIC test package: generated terrain, glacier, floes and flat-ish textures. Not an asset, never commit its output.
// Usage: node tests/fixture.mjs --out DIR [--cells 32] [--materials DIR_WITH_materials.json] [--commit SHA]
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { canonicalJson, descriptorIdentity } from '../src/canonical.js';
import { encodePng } from '../tools/png.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (i, j, s) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y, s) => {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, f = u * u * (3 - 2 * u), g = v * v * (3 - 2 * v);
  return (hash(i, j, s) * (1 - f) + hash(i + 1, j, s) * f) * (1 - g) + (hash(i, j + 1, s) * (1 - f) + hash(i + 1, j + 1, s) * f) * g;
};
const ridged = (x, y, s, octaves) => { let sum = 0, amp = 0.55, w = 1; for (let o = 0; o < octaves; o++) { const n = (1 - Math.abs(2 * noise(x, y, s + o) - 1)) ** 2 * w; sum += n * amp; w = clamp(n * 1.8); x = x * 2.03 + 11; y = y * 2.03 + 7; amp *= 0.5; } return sum; };

const axis = z => 420 * Math.sin((z + 1500) / 2600);
function height(x, z) {
  const bend = 260 * (noise(x / 900, z / 900, 40) - 0.5), d = Math.abs(x - axis(z)) - 430 - 160 * noise(z / 700, x < axis(z) ? 1 : 9, 3) + bend;
  if (d < 0) return Math.max(-160, d * 0.55);
  const wall = 1250 * (1 - Math.exp(-d / 780)), relief = ridged(x / 1500, z / 1500, 5, 7);
  return d * 0.05 + wall * (0.30 + 0.95 * relief) * smooth(0, 260, d + 60);
}

/** Core glTF 2.0 with one buffer: nodes is a list of { name, material, positions, normals, uvs, mask, indices }. */
export function writeGlb(nodes) {
  const chunks = [], bufferViews = [], accessors = [], materials = [], meshes = [];
  let offset = 0;
  const add = (array, target, accessor) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = (4 - bytes.length % 4) % 4;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target }); chunks.push(bytes, Buffer.alloc(pad)); offset += bytes.length + pad;
    accessors.push({ bufferView: bufferViews.length - 1, ...accessor }); return accessors.length - 1;
  };
  for (const n of nodes) {
    let material = materials.findIndex(m => m.name === n.material);
    if (material < 0) material = materials.push({ name: n.material }) - 1;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], count = n.positions.length / 3;
    n.positions.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); });
    meshes.push({ primitives: [{ material, attributes: {
      POSITION: add(n.positions, 34962, { componentType: 5126, count, type: 'VEC3', min, max }), NORMAL: add(n.normals, 34962, { componentType: 5126, count, type: 'VEC3' }),
      TEXCOORD_0: add(n.uvs, 34962, { componentType: 5126, count, type: 'VEC2' }), _AFMASK: add(n.mask, 34962, { componentType: 5121, normalized: true, count, type: 'VEC4' }),
    }, indices: add(n.indices, 34963, { componentType: 5125, count: n.indices.length, type: 'SCALAR' }) }] });
  }
  let json = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: 'af-runtime synthetic fixture' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes: nodes.map((n, i) => ({ name: n.name, mesh: i })), meshes, materials, accessors, bufferViews, buffers: [{ byteLength: offset }] }));
  json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
  const head = Buffer.alloc(20), bin = Buffer.alloc(8);
  [0x46546c67, 2, 28 + json.length + offset, json.length, 0x4e4f534a].forEach((v, i) => head.writeUInt32LE(v, i * 4));
  bin.writeUInt32LE(offset, 0); bin.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([head, json, bin, ...chunks]);
}

function grid(name, material, x0, z0, size, cells, surface, maskAt) {
  const n = cells + 1, positions = new Float32Array(n * n * 3), normals = new Float32Array(n * n * 3), uvs = new Float32Array(n * n * 2), mask = new Uint8Array(n * n * 4), indices = new Uint32Array(cells * cells * 6);
  const step = size / cells, e = Math.max(2, step * 0.5);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * step, z = z0 + j * step, y = surface(x, z), k = j * n + i;
    const nx = (surface(x - e, z) - surface(x + e, z)) / (2 * e), nz = (surface(x, z - e) - surface(x, z + e)) / (2 * e), l = Math.hypot(nx, 1, nz);
    positions.set([x, y, z], k * 3); normals.set([nx / l, 1 / l, nz / l], k * 3); uvs.set([x / 12, z / 12], k * 2);
    mask.set(maskAt(x, y, z, 1 / l).map(v => Math.round(clamp(v) * 255)), k * 4);
  }
  let o = 0;
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; indices.set([a, c, b, b, c, d], o); o += 6; }
  return { name, material, positions, normals, uvs, mask, indices };
}

/** A closed slab with an irregular outline and rough freeboard. */
function floe(name, cx, cz, radius, seed) {
  const sectors = 72, rings = 14, P = [], M = [], I = [];
  const outline = a => radius * (0.72 + 0.42 * noise(2.2 * Math.cos(a) + 5, 2.2 * Math.sin(a) + 5, seed) + 0.12 * noise(9 * Math.cos(a) + 9, 9 * Math.sin(a) + 9, seed));
  const push = (x, y, z, m) => { P.push(x, y, z); M.push(...m.map(v => Math.round(clamp(v) * 255))); };
  for (let r = 0; r <= rings + 4; r++) for (let s = 0; s < sectors; s++) {
    const a = s / sectors * 2 * Math.PI, t = Math.min(r / rings, 1), q = outline(a) * (r <= rings ? t : 1 + 0.02 * (r - rings));
    const x = cx + q * Math.cos(a), z = cz + q * Math.sin(a), rough = noise(x / 3, z / 3, seed) * 0.5 + 0.9 * ridged(x / 14, z / 14, seed, 4);
    const top = 0.45 + rough * smooth(1.02, 0.75, t), y = r <= rings ? top : top + (-2.4 - top) * (r - rings) / 4;
    push(x, y, z, [r < rings ? 0.45 + rough * 0.4 : 0.1, 0.95, smooth(0.35, -0.1, y), r < rings ? 0.35 : 0.9]);
  }
  for (let r = 0; r < rings + 4; r++) for (let s = 0; s < sectors; s++) { const a = r * sectors + s, b = r * sectors + (s + 1) % sectors, c = a + sectors, d = b + sectors; I.push(a, b, c, b, d, c); }
  const N = new Float32Array(P.length);
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], u = [0, 1, 2].map(k => P[b + k] - P[a + k]), v = [0, 1, 2].map(k => P[c + k] - P[a + k]);
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[q + k] += f[k];
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; for (let k = 0; k < 3; k++) N[i + k] /= l; if (l === 1 && !N[i + 1]) N[i + 1] = 1; }
  return { name, material: 'af-sea-ice', positions: Float32Array.from(P), normals: N, uvs: new Float32Array(P.length / 3 * 2), mask: Uint8Array.from(M), indices: Uint32Array.from(I) };
}

const boundsOf = list => { const min = [Infinity, Infinity, Infinity], max = min.map(v => -v); for (const m of list) m.positions.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); }); return { min, max }; };

function syntheticMaterials(size) {
  const files = new Map(), base = { 'af-rock': [104, 98, 92], 'af-snow': [236, 240, 244], 'af-sea-ice': [196, 214, 222], 'af-glacial-ice': [190, 212, 224] }, rough = { 'af-rock': 215, 'af-snow': 190, 'af-sea-ice': 110, 'af-glacial-ice': 90 };
  const materials = Object.entries(base).map(([name, colour], m) => {
    const c = new Uint8Array(size * size * 3), n = new Uint8Array(size * size * 3), o = new Uint8Array(size * size * 3);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 3, a = 2 * Math.PI * x / size, b = 2 * Math.PI * y / size, w = Math.sin(3 * a + 2 * b + m) + Math.sin(5 * b - 4 * a) * 0.6;
      for (let i = 0; i < 3; i++) c[k + i] = clamp(colour[i] + w * 10, 0, 255);
      n.set([128 + 22 * Math.cos(3 * a + 2 * b + m), 128 + 22 * Math.cos(5 * b - 4 * a), 250], k); o.set([245, rough[name], 0], k);
    }
    const maps = {};
    for (const [key, pixels] of [['baseColor', c], ['normal', n], ['orm', o]]) { const path = `${name}/${key}.png`; files.set(path, encodePng(size, size, 3, pixels)); maps[key] = { path }; }
    return { name, tileMetres: 10, resolution: size, texelsPerMetre: size / 10, maps, scalars: {} };
  });
  files.set('materials.json', Buffer.from(JSON.stringify({ schemaVersion: 1, assetId: 'AF-MATERIAL-001', materials })));
  return files;
}
export async function materialFiles(directory) {
  const table = await readFile(join(directory, 'materials.json')), files = new Map([['materials.json', table]]);
  for (const m of JSON.parse(table).materials) for (const map of Object.values(m.maps)) files.set(map.path, await readFile(join(directory, map.path)));
  return files;
}

const common = { stage: 'DEV', stageReceipt: null, producer: { commit: '0'.repeat(40), command: 'runtime synthetic fixture' }, sources: [{ receiptId: 'SRC-FIXTURE', sha256: '0'.repeat(64) }], licence: { name: 'test-only', attribution: 'none' }, units: 'metre', upAxis: '+Y' };

export const PROFILES = [
  { id: 'neutral-overcast', sunAzimuthDegrees: 200, sunElevationDegrees: 28, sunColour: [1, 1, 1], sunIlluminanceLux: 1500, sky: { recipe: 'overcast', parameters: {} }, haze: { colour: [1, 1, 1], densityPerMetre: 0.0001, heightFalloffMetres: 900 }, weather: 'overcast', exposureEv100: 12.3 },
  { id: 'clear-daylight', sunAzimuthDegrees: 235, sunElevationDegrees: 27, sunColour: [1, 0.94, 0.86], sunIlluminanceLux: 82000, sky: { recipe: 'clear', parameters: {} }, haze: { colour: [1, 1, 1], densityPerMetre: 0.000045, heightFalloffMetres: 1100 }, weather: 'clear', exposureEv100: 13.5 },
  { id: 'golden-hour', sunAzimuthDegrees: 318, sunElevationDegrees: 7, sunColour: [1, 0.63, 0.34], sunIlluminanceLux: 26000, sky: { recipe: 'golden-hour', parameters: {} }, haze: { colour: [1, 1, 1], densityPerMetre: 0.00006, heightFalloffMetres: 900 }, weather: 'clear', exposureEv100: 11.7 },
];
const CAMERAS = [
  { id: 'fjord-overview', position: [-60, 95, 900], target: [60, 120, -5200], verticalFovDegrees: 42, near: 0.5, far: 14000 },
  { id: 'fjord-waterline', position: [30, 3.2, 420], target: [40, 22, -1500], verticalFovDegrees: 55, near: 0.2, far: 14000 },
  { id: 'fjord-glacier', position: [-300, 28, -5650], target: [-420, 40, -7000], verticalFovDegrees: 45, near: 0.5, far: 14000 },
  { id: 'fjord-coast', position: [axis(-600) + 330, 14, -500], target: [axis(-600) + 620, 14, -760], verticalFovDegrees: 50, near: 0.2, far: 14000 },
  { id: 'fjord-crevasse', position: [-300, 90, -6900], target: [-380, 40, -7060], verticalFovDegrees: 50, near: 0.3, far: 14000 },
  { id: 'fjord-ridge', position: [200, 250, -1500], target: [3000, 900, -5000], verticalFovDegrees: 25, near: 1, far: 14000 },
  { id: 'fjord-seam', position: [axis(-2000) + 150, 60, -1700], target: [axis(-2000) + 900, 160, -2000], verticalFovDegrees: 50, near: 0.3, far: 14000 },
  // Near-nadir view within the fixture's 1500 m extent; not the full landscape camera.
  { id: 'fjord-overhead', position: [40, 1450, -4000], target: [40, 0, -4100], verticalFovDegrees: 64, near: 1, far: 14000 },
  { id: 'fjord-bear', position: [2, 3.4, 48], target: [8, 1.2, 14], verticalFovDegrees: 50, near: 0.1, far: 14000 },
];

const unite = list => ({ min: [0, 1, 2].map(i => Math.min(...list.map(b => b.min[i]))), max: [0, 1, 2].map(i => Math.max(...list.map(b => b.max[i]))) });

/** Descriptor and package writing, shared with tests/from-producer.mjs. */
export function packageWriter(out, commit = common.producer.commit) {
  const identity = { ...common, producer: { ...common.producer, commit } };
  const put = async (path, bytes) => { await mkdir(dirname(join(out, path)), { recursive: true }); await writeFile(join(out, path), bytes); };
  const writeAsset = async (assetId, files, geometry, title) => {
    const list = [...files].sort(([a], [b]) => a < b ? -1 : 1).map(([path, bytes]) => ({ path, bytes: bytes.length, sha256: sha(bytes),
      role: path.endsWith('.glb') ? 'runtime-glb' : path === 'materials.json' ? 'material-table' : 'texture', mediaType: path.endsWith('.glb') ? 'model/gltf-binary' : path.endsWith('.png') ? 'image/png' : 'application/json' }));
    const descriptor = { schemaVersion: 1, kind: 'asset', assetId, category: geometry ? 'AF-01' : 'AF-11', title, ...identity, build: { seed: 1, configuration: {}, toolchain: [{ name: 'node', version: process.versions.node }] },
      geographicTransform: null, localOrigin: [0, 0, 0], bounds: geometry && unite(geometry.parts.flatMap(p => p.lods.map(l => l.bounds))), anchors: [], dependencies: [], files: list, geometry, measurements: [], defects: [], limitations: ['Synthetic test fixture'] };
    const id = await descriptorIdentity(descriptor); descriptor.revision = id.revision;
    for (const [path, bytes] of files) await put(`${assetId}/${id.revision}/${path}`, bytes);
    await put(`${assetId}/${id.revision}/descriptor.json`, canonicalJson(descriptor));
    return { assetId, ...id };
  };
  const writeScene = async body => {
    const scene = { schemaVersion: 1, kind: 'scene', sceneId: 'AF-LANDSCAPE-001', ...identity, adapters: [], clearanceAnchors: [], visualCollisionHints: [], limitations: ['Synthetic test fixture'], ...body };
    const id = await descriptorIdentity(scene); scene.revision = id.revision;
    await put(`${scene.sceneId}/${id.revision}/descriptor.json`, canonicalJson(scene));
    await put('af-package.json', JSON.stringify({ packageVersion: 1, buildKind: 'isolated', scene: { assetId: scene.sceneId, ...id } }, null, 2));
    return scene;
  };
  return { put, writeAsset, writeScene };
}

/** Writes a complete package and returns its scene descriptor. `cells` is the LOD0 grid of each 3 km tile. */
export async function writeFixture(out, { cells = 32, textureSize = 32, materials, mutateScene, commit } = {}) {
  await rm(out, { recursive: true, force: true });
  const { writeAsset, writeScene } = packageWriter(out, commit);
  const part = (assetId, name, levels, file) => ({ part: name, lods: levels.map(({ mesh, error }, level) => ({ level, node: `${assetId}/${name}/lod${level}`, file, vertexCount: mesh.positions.length / 3, triangleCount: mesh.indices.length / 3, geometricErrorMetres: error, bounds: boundsOf([mesh]), viewDistanceMetres: { min: 0, max: null } })) });
  const geometry = (names, parts) => ({ materials: names, parts, tileEdges: null });

  const terrainMask = (x, y, z, up) => [smooth(40, 330, y + 160 * (noise(x / 210, z / 210, 77) - 0.5)) * smooth(0.42, 0.72, up), 0.75 + 0.25 * smooth(0.3, 0.9, up), smooth(7, 0.5, y), 0];
  const T = 'AF-TERRAIN-001', tiles = [], tileMeshes = [];
  for (let iz = 0; iz < 4; iz++) for (let ix = 0; ix < 4; ix++) {
    const x0 = -6000 + ix * 3000, z0 = -11000 + iz * 3000, name = `tile_${ix}_${iz}`;
    const levels = [1, 2, 4].map((d, i) => ({ mesh: grid(`${T}/${name}/lod${i}`, 'af-rock', x0, z0, 3000, cells / d, height, terrainMask), error: 0 }));
    // Deviation from the LOD0 surface, sampled on LOD0 vertices against the coarser bilinear patch.
    levels.forEach((l, i) => { if (!i) return; const d = 2 ** i, n = cells + 1, y = (a, b) => levels[0].mesh.positions[(b * n + a) * 3 + 1];
      for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const p = Math.min(Math.floor(a / d) * d, cells - d), q = Math.min(Math.floor(b / d) * d, cells - d), u = (a - p) / d, v = (b - q) / d;
        l.error = Math.max(l.error, Math.abs(y(a, b) - ((y(p, q) * (1 - u) + y(p + d, q) * u) * (1 - v) + (y(p, q + d) * (1 - u) + y(p + d, q + d) * u) * v))); } });
    tileMeshes.push(...levels.map(l => l.mesh)); tiles.push(part(T, name, levels, 'terrain.glb'));
  }
  // Glacier: a front near z = -7000 whose face is stepped by crevasses.
  const front = x => -7000 + 160 * noise(x / 160, 2, 60) + 60 * noise(x / 37, 5, 61) - 130;
  const ice = (x, z) => { const back = front(x) - z, crack = ridged(x / 70, z / 38, 64, 3); return back < 0 ? -40 : smooth(0, 26, back) * (62 + back * 0.045 + 26 * noise(x / 60, z / 60, 66) - 34 * smooth(0.62, 0.95, crack) * smooth(900, 60, back)) - 4; };
  const G = 'AF-GLACIER-001', glacier = grid(`${G}/terminus/lod0`, 'af-glacial-ice', -1700, -9300, 2600, cells * 3, ice,
    (x, y, z, up) => [smooth(0.7, 0.93, up) * smooth(35, 60, y), 0.55 + 0.45 * smooth(20, 70, y), smooth(5, 0, y), 0.35 + 0.65 * smooth(0.95, 0.4, up)]);
  const S = 'AF-SEAICE-001', floes = [[8, 14, 15], [-38, -30, 22], [44, -70, 26], [-12, 392, 9], [58, 350, 17], [-46, 300, 24], [90, 230, 30], [-10, 180, 21], [-130, 90, 40], [130, -260, 60], [-90, -420, 75]]
    .map(([x, z, r], i) => ({ mesh: floe(`${S}/floe_${i}/lod0`, x, z, r, 100 + i), error: 0 }));

  const dependencies = [
    { ...await writeAsset(G, new Map([['glacier.glb', writeGlb([glacier])]]), geometry(['af-glacial-ice'], [part(G, 'terminus', [{ mesh: glacier, error: 0 }], 'glacier.glb')]), 'Synthetic glacier'), role: 'geometry' },
    { ...await writeAsset('AF-MATERIAL-001', materials ? await materialFiles(materials) : syntheticMaterials(textureSize), null, 'Synthetic materials'), role: 'materials' },
    { ...await writeAsset(S, new Map([['seaice.glb', writeGlb(floes.map(f => f.mesh))]]), geometry(['af-sea-ice'], floes.map((f, i) => part(S, `floe_${i}`, [f], 'seaice.glb'))), 'Synthetic floes'), role: 'geometry' },
    { ...await writeAsset(T, new Map([['terrain.glb', writeGlb(tileMeshes)]]), geometry(['af-rock'], tiles), 'Synthetic terrain'), role: 'geometry' },
  ];
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], ref = id => { const { role: _, ...d } = dependencies.find(x => x.assetId === id); return d; };
  const instance = (id, assetId, name, lodPolicy) => ({ id, ...ref(assetId), node: `${assetId}/${name}`, lodPolicy, materialVariant: null, matrix: identity });
  const scene = { title: 'Synthetic runtime fixture', origin: 'fjord mouth', extent: { min: [-6000, -160, -11000], max: [6000, 1500, 1000] }, dependencies,
    instances: [...tiles.map(t => instance(`terrain-${t.part}`, T, t.part, { type: 'distance', switchDistancesMetres: [3000, 7000] })), instance('glacier', G, 'terminus', { type: 'fixed', level: 0 }), ...floes.map((_, i) => instance(`floe-${i}`, S, `floe_${i}`, { type: 'fixed', level: 0 }))],
    cameras: structuredClone(CAMERAS), lightingProfiles: structuredClone(PROFILES) };
  mutateScene?.(scene);
  return writeScene(scene);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arg = name => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? undefined : process.argv[i + 1]; };
  if (!arg('out')) throw new Error('--out DIR is required');
  const scene = await writeFixture(arg('out'), { cells: Number(arg('cells') ?? 32), materials: arg('materials'), commit: arg('commit') });
  console.log(`${scene.sceneId} ${scene.revision}`);
}
