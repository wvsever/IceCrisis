/** The broken front of the glacier around the shore: towers, breaks and ledges, made by the Ice Factory (arctic-factory/producer/af_producer/game_front.py). It stands behind the wall of the rules everywhere. */
import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Group } from 'three';
import type { V3 } from '../sim/solid';

/** Where the front stands in place of ice that the game makes itself: from and to. */
export const ALONG = [-146, 161] as const, WALL = -16;
/** What she can reach there, around the ledges and the mouth of the cave, keeps its own surface: from, to and top. */
const MOUTH = [[-12.5, 12.5, 7], [2.5, 10.5, 11.4]] as const;
const past = (x: number, y: number) => Math.min(...MOUTH.map(([a, b, top]) => Math.max(a - x, x - b, y - top)));
/** Around that the surface dives into the front, in metres, so that no gap shows between the two. */
export const dives = ([x, y, z]: V3) => (z < WALL + 0.5 && z > WALL - 0.5 ? Math.max(0, past(x, y)) * 1.4 : 0);
/** Parts of the wall that the front hides. */
export const behind = ([x, y, z]: V3) => z < WALL + 1 && z > WALL - 1 && past(x, y) > 2.6;

/** The front in stretches, so that what is out of view costs nothing. */
export function stretches(front: Group): BufferGeometry[] {
  front.updateMatrixWorld(true); let from: Mesh | undefined; front.traverse((o) => { if (o instanceof Mesh) from = o; }); if (!from) throw new Error('glacier-front.glb: holds no mesh');
  const { geometry, matrixWorld } = from, at = geometry.attributes.position!, way = geometry.attributes.normal!, hidden = geometry.attributes._air!, index = geometry.index!, v = new Vector3(), places = new Float32Array(at.count * 3), parts = new Map<number, number[]>();
  for (let n = 0; n < at.count; n++) v.fromBufferAttribute(at, n).applyMatrix4(matrixWorld).toArray(places, n * 3);
  for (let n = 0; n < index.count; n += 3) { const c = [0, 1, 2].map((k) => index.getX(n + k)), key = Math.floor(c.reduce((sum, p) => sum + places[p * 3]!, 0) / 3 / 28), list = parts.get(key); if (list) list.push(...c); else parts.set(key, c); }
  return [...parts].map(([key, list]) => {
    const ids = new Map<number, number>(), order = list.map((p) => { let q = ids.get(p); if (q === undefined) ids.set(p, q = ids.size); return q; }), g = new BufferGeometry(), position = new Float32Array(ids.size * 3), normal = new Float32Array(ids.size * 3), air = new Float32Array(ids.size * 3);
    for (const [p, q] of ids) { position.set(places.subarray(p * 3, p * 3 + 3), q * 3); v.fromBufferAttribute(way, p).toArray(normal, q * 3); air[q * 3] = hidden.getX(p); air[q * 3 + 1] = places[p * 3 + 1]! < 0 ? 2 : 0; }
    g.name = `front ${key}`; g.setAttribute('position', new BufferAttribute(position, 3)); g.setAttribute('normal', new BufferAttribute(normal, 3)); g.setAttribute('air', new BufferAttribute(air, 3)); g.setIndex(order); return g;
  });
}
