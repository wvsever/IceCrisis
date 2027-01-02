/** Level 3. A development build shows the harbour of the Factory; every other build draws the same quays, ships, houses and ground plainly, from what the rules know of them. */
import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Group, Mesh, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Landscape } from '../../../../arctic-engine/land/landscape';
import type { Box } from '../sim/solid';
import type { Draw, Stage } from './stage';
import { wornBox } from './terrain';

/** Whether a box is part of the harbour itself, which is drawn as a whole. */
export const stands = (b: Box) => !!b.of || b.kind === 'land' || b.kind === 'house' || b.kind === 'hull-part' || (b.kind === 'quay' && !b.id?.startsWith('own-'));

/** What the level adds to the harbour: the crate, and the blocks to climb. The cage and the breakers are those of the other levels. */
export const drawHarbour = (stage: Stage): Draw => (b, size) => {
  if (!stage.harbour) return undefined;
  if (b.kind === 'quay') return new Mesh(wornBox(size, 0.05, b.min[0], 0.06), stage.photo('plates', { paint: 1, tint: 0x8d8f8c, rough: 1.5, metal: 0, size: 2.2, snow: 0.5 }));
  if (b.kind !== 'block') return undefined;
  const g = new Group(), crate = stage.prop('crate-wood'), around = new Box3().setFromObject(crate), is = around.getSize(new Vector3()), middle = around.getCenter(new Vector3()), k = [size[0] / is.x, size[1] / is.y, size[2] / is.z] as const;
  crate.scale.set(crate.scale.x * k[0], crate.scale.y * k[1], crate.scale.z * k[2]); crate.position.set(-middle.x * k[0], -middle.y * k[1], -middle.z * k[2]); g.add(crate); return g;
};

/** Colours of the painted things, by name; the rest is concrete or stone. */
const PAINTS: [RegExp, number][] = [[/^research/, 0x24507c], [/^trawler/, 0x7d2a24], [/^patrol/, 0x8b959c], [/^tug/, 0x9a4a1e], [/^(boats-0[135]|passenger)/, 0xc9cdca], [/^(boats|skiffs)/, 0x2f6a72], [/^houses-0[14]/, 0x8c2f28], [/^houses-0[25]/, 0xa87c2e], [/^houses/, 0x2f5f7c], [/^container-red/, 0x94302a], [/^containers/, 0x2d6676], [/^crates/, 0x7a6247], [/^tanks/, 0xb9bdbb], [/^boathouse/, 0x7c2d27]];
export function harbour(stage: Stage, real?: Landscape) {
  // A work lamp in the boathouse, which has no other light; it dies with the power.
  stage.lamp([24.6, 6.1, -22.9], 0xffd9a8, 9);
  if (real) { stage.scene.add(real.root); stage.gone.push(() => { real.root.removeFromParent(); real.dispose(); }); return; }
  const { level } = stage.game, kinds = new Map<Material, BufferGeometry[]>();
  const concrete = stage.photo('plates', { paint: 1, tint: 0x8d908e, rough: 1.5, metal: 0, size: 2.4, snow: 0.6 }), stone = stage.photo('sea-ice', { paint: 1, tint: 0x5d656b, size: 1.4, relief: 1.6, rough: 1.1, metal: 0, round: true, snow: 0.9 });
  for (const b of level.boxes) {
    if (!stands(b) || (b.kind === 'land' && !b.of)) continue;
    const name = b.of ?? b.id ?? '', paint = PAINTS.find(([of]) => of.test(name))?.[1], m = b.kind === 'land' ? stone : paint === undefined ? concrete : stage.photo('paint', { paint: 1, tint: paint, size: 1.6, rough: 1.1, metal: 0.3, snow: 0.8 });
    const size = b.max.map((v, a) => v - b.min[a]!) as [number, number, number], g = new BoxGeometry(...size).translate(b.min[0] + size[0] / 2, b.min[1] + size[1] / 2, b.min[2] + size[2] / 2); const all = kinds.get(m); if (all) all.push(g); else kinds.set(m, [g]);
  }
  for (const [m, all] of kinds) { const mesh = stage.add(new Mesh(mergeGeometries(all), m)); mesh.name = 'plain harbour'; }
  ground(stage);
}
/** The land as the rules have it. Beyond its end it goes on to three sides, so that nobody looks over an edge. */
function ground(stage: Stage) {
  const { x, z, cell, wide, deep, cm } = stage.game.level.land!.heights, w = wide + 1, d = deep + 2, at = new Float32Array(w * d * 3), index: number[] = [], BEYOND = 130;
  /** The height around a place on the edge, so that what goes on from there has no grooves. */
  const even = (a: number, b: number) => { let sum = 0, n = 0; for (let k = -18; k <= 18; k++) for (const [i, j] of [[a + k, b], [a, b + k]] as const) if (i >= 0 && i < wide && j >= 0 && j < deep) { sum += cm[i + j * wide]! / 100; n++; } return sum / n; };
  for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
    const a = Math.min(i, wide - 1), b = Math.min(Math.max(j - 1, 0), deep - 1), out = i === wide || j === 0 || j === d - 1, own = cm[a + b * wide]! / 100, h = out ? even(a, b) : own;
    at.set([x + a * cell + (i === wide ? BEYOND : 0), h + (out && h > 0 ? 14 : 0), z + b * cell + (j === 0 ? -BEYOND : j === d - 1 ? BEYOND : 0)], (i + j * w) * 3);
    if (i < w - 1 && j < d - 1) { const n = i + j * w; index.push(n, n + w, n + 1, n + 1, n + w, n + w + 1); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setIndex(index); g.computeVertexNormals(); g.setAttribute('uv', new BufferAttribute(new Float32Array(w * d * 2), 2));
  const mesh = stage.add(new Mesh(g, stage.photo('sea-ice', { paint: 1, tint: 0x6b6f70, size: 2.6, relief: 1.5, rough: 1.15, metal: 0, round: true, snow: 1 }))); mesh.name = 'plain land';
}
