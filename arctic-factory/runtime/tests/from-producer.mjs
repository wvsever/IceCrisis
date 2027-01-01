// Interface check: wraps raw af_producer output (terrain/glacier/seaice JSON + GLB, materials.json + PNG) in
// provisional descriptors so the loader and renderer can be tried on it. The result is not an asset revision.
// Usage: node tests/from-producer.mjs --geometry DIR --materials DIR --out DIR
import { readFile, rm } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { PROFILES, materialFiles, packageWriter } from './fixture.mjs';

const arg = name => { const i = process.argv.indexOf(`--${name}`); if (i < 0) throw new Error(`--${name} is required`); return process.argv[i + 1]; };
const geometry = arg('geometry'), out = arg('out');
await rm(out, { recursive: true, force: true });
const { writeAsset, writeScene } = packageWriter(out), refs = {}, metas = {};
const box = b => ({ min: b[0], max: b[1] });
for (const [assetId, name] of [['AF-GLACIER-001', 'glacier'], ['AF-SEAICE-001', 'seaice'], ['AF-TERRAIN-001', 'terrain']]) {
  const meta = metas[assetId] = JSON.parse(await readFile(join(geometry, assetId, `${name}.json`))), files = new Map();
  for (const f of meta.files) files.set(basename(f.path), await readFile(join(geometry, f.path)));
  const file = (part, lod) => {
    const matches = meta.files.filter(f => f.lod === lod);
    const record = meta.geometryLayout === 'tile-lod'
      ? matches.find(f => basename(f.path) === `${part}-lod${lod}.glb`)
      : matches.length === 1 ? matches[0] : undefined;
    if (!record) throw new Error(`${assetId}/${part}: missing or ambiguous LOD${lod} file`);
    return basename(record.path);
  };
  const parts = (meta.tiles ?? meta.floes).map(t => ({ part: t.part, lods: (t.lods ?? t.geometricErrorMetres.map((e, lod) => ({ lod, geometricErrorMetres: e, node: `${assetId}/${t.part}/lod${lod}`, triangles: t.triangles[lod], vertices: 1 })))
    .map(l => ({ level: l.lod, node: l.node, file: file(t.part, l.lod), vertexCount: l.vertices, triangleCount: l.triangles, geometricErrorMetres: l.geometricErrorMetres, bounds: box(t.bounds), viewDistanceMetres: { min: 0, max: null } })) }));
  refs[assetId] = { ...await writeAsset(assetId, files, { materials: [{ glacier: 'af-glacial-ice', seaice: 'af-sea-ice', terrain: 'af-rock' }[name]], parts, tileEdges: null }, `Provisional ${name}`), role: 'geometry' };
}
refs['AF-MATERIAL-001'] = { ...await writeAsset('AF-MATERIAL-001', await materialFiles(arg('materials')), null, 'Provisional materials'), role: 'materials' };
const instance = (id, assetId, part, matrix) => { const { role: _, ...ref } = refs[assetId]; return { id, ...ref, node: `${assetId}/${part}`, lodPolicy: { type: 'distance', switchDistancesMetres: [1500, 5000] }, materialVariant: null, matrix }; };
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const instances = ['AF-TERRAIN-001', 'AF-GLACIER-001'].flatMap(id => metas[id].tiles.map(t => instance(`${id.split('-')[1].toLowerCase()}-${t.part}`, id, t.part, identity)));
metas['AF-SEAICE-001'].placements.forEach((p, i) => { const c = Math.cos(p.yawRadians) * p.scale, s = Math.sin(p.yawRadians) * p.scale; instances.push(instance(`floe-${i}`, 'AF-SEAICE-001', p.part, [c, 0, -s, 0, 0, p.scale, 0, 0, s, 0, c, 0, p.x, 0, p.z, 1])); });
const line = new Map(metas['AF-TERRAIN-001'].centreline.map(([x, z]) => [z, x])), c = z => line.get(Math.round(z / 100) * 100) ?? 0;
const camera = (id, position, target, verticalFovDegrees, near = 0.3) => ({ id, position, target, verticalFovDegrees, near, far: 14000 });
const pick = metas['AF-SEAICE-001'].placements.filter(p => p.part === 'floe_06').sort((a, b) => Math.abs(a.z + 300) + Math.abs(a.x) - Math.abs(b.z + 300) - Math.abs(b.x))[0];
const scene = await writeScene({ title: 'Provisional producer check', origin: 'fjord mouth', extent: box(metas['AF-TERRAIN-001'].bounds), dependencies: Object.keys(refs).sort().map(k => refs[k]), instances, lightingProfiles: PROFILES,
  cameras: [
    camera('fjord-overview', [c(900) + 250, 420, 1000], [c(-5000), 180, -5000], 42, 1), camera('fjord-waterline', [c(-600), 4, -600], [c(-4200), 230, -4200], 50), camera('fjord-bear', [pick.x + 16, 6, pick.z + 24], [pick.x, 0, pick.z - 4], 50, 0.1),
    camera('fjord-glacier', [c(-5700) + 60, 28, -5700], [c(-7000), 90, -7100], 45), camera('fjord-crevasse', [c(-7000) + 160, 105, -6960], [c(-7100) + 10, 45, -7130], 50), camera('fjord-coast', [c(-1300) - 60, 9, -1250], [c(-1700) - 620, 60, -1900], 50),
    camera('fjord-ridge', [c(-1500), 250, -1500], [3000, 1000, -5000], 25, 1), camera('fjord-seam', [c(-2000) + 100, 60, -1800], [c(-2000) + 700, 170, -2000], 50),
  ] });
console.log(`${scene.sceneId} ${scene.revision}`);
