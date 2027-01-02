import { BufferAttribute, Euler, LOD, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hewn } from '../../../../../arctic-engine/land/hewn.ts';
import { chance } from '../../../../../arctic-engine/tsl/gravel.ts';
import { FLOE_MODELS, FLOE_SHAPES, type FloeModel } from '../simulation/shapes';
import type { SnowLevel } from './snow-level';

/** No block stands higher over the snow than this, in metres: the rules know a flat top, and the bear walks over them. */
export const RIM_HIGHEST = 0.17;

/** From this distance in metres worn edges are thinner than a pixel, and the blocks are drawn with sharp ones. */
const FAR = 9;

type Level = Pick<SnowLevel, 'at'>;

/** A broken piece of about one metre: a slab with slanting sides and two corners off. */
function piece(seed: number, sharp: boolean): BufferGeometry {
  let k = 0; const some = () => chance(seed, k++, 57), planes: [Vector3, number][] = [], turn = some() * 6.3, sides = 4 + Math.floor(some() * 2.5);
  for (let n = 0; n < sides; n++) { const a = turn + ((n + (some() - 0.5) * 0.6) / sides) * 6.2832; planes.push([new Vector3(Math.cos(a), (some() - 0.4) * 0.5, Math.sin(a)).normalize(), 0.36 + some() * 0.16]); }
  planes.push([new Vector3((some() - 0.5) * 0.35, 1, (some() - 0.5) * 0.35).normalize(), 0.42 + some() * 0.1], [new Vector3(0, -1, 0), 0.5]);
  for (let n = 0, off = some() * 6.3; n < 2; n++, off += 1.5 + some() * 3) planes.push([new Vector3(Math.cos(off), 0.4 + some() * 0.7, Math.sin(off)).normalize(), 0.38 + some() * 0.1]);
  if (!sharp) return hewn(planes, 0.035);
  // Without wear the faces between two sides have no width, and the one below lies in the snow.
  const g = hewn(planes, 0), { position } = g.attributes, all = g.index!.array, kept: number[] = [], [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < all.length; i += 3) {
    a.fromBufferAttribute(position!, all[i]!); b.fromBufferAttribute(position!, all[i + 1]!).sub(a); c.fromBufferAttribute(position!, all[i + 2]!).sub(a); b.cross(c);
    if (b.length() > 1e-4 && b.y > -0.95 * b.length()) kept.push(all[i]!, all[i + 1]!, all[i + 2]!);
  }
  return g.setIndex(kept);
}

/** Ice that neighbouring floes have crushed and pushed up along the rim: a few short ridges, and crumbs between them. */
export function rimIce(model: FloeModel, level: Level, sharp = false): BufferGeometry {
  const { outline } = FLOE_SHAPES[model], seed = 400 + FLOE_MODELS.indexOf(model) * 97, parts: BufferGeometry[] = [];
  const sides = outline.map((a, n) => { const b = outline[(n + 1) % outline.length]!; return { a, x: b.x - a.x, z: b.z - a.z, long: Math.hypot(b.x - a.x, b.z - a.z) }; });
  const around = sides.reduce((sum, s) => sum + s.long, 0), middle = new Vector3(outline.reduce((s, p) => s + p.x, 0) / outline.length, 0, outline.reduce((s, p) => s + p.z, 0) / outline.length);
  const put = (along: number, inset: number, size: number, n: number) => {
    let s = ((along % around) + around) % around, side = sides[0]!; for (side of sides) { if (s < side.long) break; s -= side.long; }
    const t = Math.min(1, s / side.long), dx = side.x / side.long, dz = side.z / side.long, x0 = side.a.x + side.x * t, z0 = side.a.z + side.z * t, inward = Math.sign(-dz * (middle.x - x0) + dx * (middle.z - z0));
    const x = x0 - dz * inward * inset, z = z0 + dx * inward * inset, some = (k: number) => chance(n, k, seed), wide = size * (0.7 + some(1) * 0.5), tall = size * (0.45 + some(2) * 0.4);
    // The lowest snow under it, or a block would float over a hollow; none that would hang over the water.
    let low = Infinity; for (const [u, v] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]] as const) low = Math.min(low, level.at(x + u * size, z + v * size) ?? -Infinity);
    const snow = level.at(x, z); if (snow === null || !Number.isFinite(low) || snow - low > size * 0.5) return;
    const g = piece(seed + n * 3, sharp), at = new Matrix4().compose(new Vector3(x, 0, z), new Quaternion().setFromEuler(new Euler((some(3) - 0.5) * 0.9, some(4) * 6.3, (some(5) - 0.5) * 0.9)), new Vector3(size, tall, wide));
    g.applyMatrix4(at); g.computeBoundingBox();
    // About a third lies in the snow.
    const { min, max } = g.boundingBox!; g.translate(0, Math.min(low + (max.y - min.y) * 0.66 - max.y, snow + RIM_HIGHEST - max.y), 0);
    const normal = g.attributes.normal!, position = g.attributes.position!, paint = new Float32Array(normal.count * 3), blue = some(6);
    for (let i = 0; i < normal.count; i++) {
      // Snow on what looks up. The broken sides are clear ice, deeper in colour near the foot.
      const up = Math.min(1, Math.max(0, (normal.getY(i) - 0.5) / 0.25)), deep = Math.min(1, Math.max(0, 1 - (position.getY(i) - low) / 0.14)) * 0.5 + blue * 0.5;
      const ice = [0.56 - 0.32 * deep, 0.76 - 0.2 * deep, 0.86 - 0.12 * deep], white = [0.86, 0.89, 0.93];
      for (let c = 0; c < 3; c++) paint[i * 3 + c] = ice[c]! + (white[c]! - ice[c]!) * up;
    }
    g.setAttribute('color', new BufferAttribute(paint, 3)); parts.push(g);
  };
  const ridges = 3 + Math.floor(chance(seed, 1, 9) * 2);
  let n = 0;
  for (let r = 0; r < ridges; r++) {
    const many = 10 + Math.floor(chance(seed, r, 11) * 8); let along = ((r + 0.7 * chance(seed, r, 10)) / ridges) * around;
    for (let k = 0; k < many; k++, n++) { const size = 0.08 + 0.21 * chance(seed, n, 12) ** 2; along += size * 0.45 + 0.03; put(along, 0.02 + chance(seed, n, 13) * 0.2, size, n); }
  }
  for (let k = 0; k < 26; k++, n++) put(chance(seed, n, 14) * around, chance(seed, n, 15) ** 2 * 0.5 - 0.04, 0.05 + 0.07 * chance(seed, n, 16), n);
  return mergeGeometries(parts)!;
}

/** Puts the same rim ice on every floe of a model. */
export function dressFloes(floes: readonly { model: FloeModel; root: { add(ice: Object3D): unknown } }[], levels: ReadonlyMap<string, Level>): void {
  const made = new Map<FloeModel, [BufferGeometry, BufferGeometry]>(), material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  for (const { model, root } of floes) {
    let both = made.get(model); if (!both) { const level = levels.get(model)!; made.set(model, (both = [rimIce(model, level), rimIce(model, level, true)])); }
    const ice = new LOD(); ice.name = 'rim-ice';
    both.forEach((g, n) => { const mesh = new Mesh(g, material); mesh.castShadow = mesh.receiveShadow = true; ice.addLevel(mesh, n * FAR, 0.1); });
    root.add(ice);
  }
}
