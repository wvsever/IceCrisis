// Shadows of objects that follow the camera: which of them matter in a picture, and a shape of few triangles for trees.
import { BufferAttribute, BufferGeometry, Frustum, Matrix4, Vector3 } from 'three/webgpu';
import { SURFACES } from './structure.js';

const SNOW = SURFACES.findIndex(([name]) => name === 'snow');
const SAME = 5e-4;      // of the size of the whole: two leaves with their middles this close are the two sides of one

/**
 * The shape that throws the shadow of a tree, or null for anything that hardly has leaves drawn from both sides.
 * Of each such leaf only the side that faces up is left, so draw the shape from both sides. Of `thin` leaves one is left, larger by as much,
 * so the shadow stays as dark; cushions of snow count as leaves. Stems, twigs and all else stay as they are.
 */
export function shadowShape(geometry, thin = 1) {
  const at = geometry.getAttribute('position'), mask = geometry.getAttribute('_afmask'), index = geometry.index; if (!mask || !index) return null;
  // Triangles that share corners are one piece.
  const head = Int32Array.from({ length: at.count }, (_, n) => n), root = n => { while (head[n] !== n) n = head[n] = head[head[n]]; return n; };
  for (let n = 0; n < index.count; n += 3) { const a = root(index.getX(n)); head[root(index.getX(n + 1))] = a; head[root(index.getX(n + 2))] = a; }
  const pieces = new Map(), corner = [new Vector3(), new Vector3(), new Vector3()], e = new Vector3(), f = new Vector3();
  for (let n = 0; n < index.count; n += 3) {
    const key = root(index.getX(n)); if (!pieces.has(key)) pieces.set(key, { points: [], ids: [], rise: 0, middle: new Vector3(), snow: Math.round(mask.getW(index.getX(n)) * 255) === SNOW }); const piece = pieces.get(key);
    corner.forEach((c, i) => { const id = index.getX(n + i); c.fromBufferAttribute(at, id); piece.points.push(c.clone()); piece.ids.push(id); piece.middle.add(c); }); piece.rise += e.subVectors(corner[1], corner[0]).cross(f.subVectors(corner[2], corner[0])).y;
  }
  geometry.computeBoundingBox(); const near = geometry.boundingBox.getSize(e).length() * SAME, cells = new Map(), cell = (v, x = 0, y = 0, z = 0) => `${Math.floor(v.x / near) + x} ${Math.floor(v.y / near) + y} ${Math.floor(v.z / near) + z}`;
  const all = [...pieces.values()]; for (const p of all) { p.middle.divideScalar(p.points.length); if (p.rise > 0 && !p.snow) { const c = cell(p.middle); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(p); } }
  const other = p => { for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const q of cells.get(cell(p.middle, x, y, z)) ?? []) if (!q.leaf && q.points.length === p.points.length && Math.abs(q.rise + p.rise) < 0.1 * q.rise && q.middle.distanceTo(p.middle) < near) return q; return null; };
  let leaves = 0; for (const p of all) if (p.rise < 0 && !p.snow) { const q = other(p); if (q) { q.leaf = p.back = true; leaves += p.points.length / 3; } }
  if (leaves * 4 < index.count / 3) return null;
  const points = [], corners = [], larger = Math.sqrt(thin); let n = 0;
  for (const p of all) {
    if (p.back) continue;
    const some = p.leaf || p.snow; if (some && n++ % thin) continue;
    const known = new Map(); p.points.forEach((v, i) => { if (!known.has(p.ids[i])) { known.set(p.ids[i], points.length / 3); if (some) v.sub(p.middle).multiplyScalar(larger).add(p.middle); points.push(v.x, v.y, v.z); } corners.push(known.get(p.ids[i])); });
  }
  const shape = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); shape.setIndex(corners); return shape;
}

const SOFT = 0.5;   // metres that the soft edge of a shadow and the shift along the normal may reach
/**
 * Tells which boxes can throw a shadow into the picture: `aim(camera, sun, floor)` before each picture, then `reaches(box)`.
 * Such a box lies in the map of the shadows of `sun`, a DirectionalLight, and it or the way of its shadow down to the height `floor` meets what the camera sees.
 * It never leaves out one that matters; some that do not are kept.
 */
export function shadowReach() {
  const seen = new Frustum(), lit = new Frustum(), matrix = new Matrix4(), way = new Vector3(), here = new Vector3(), there = new Vector3(), own = { camera: null, of: null }; let low = -Infinity;
  const beyond = (planes, box, along) => planes.some(({ normal: n, constant }) => {
    const most = (n.x > 0 ? box.max.x : box.min.x) * n.x + (n.y > 0 ? box.max.y : box.min.y) * n.y + (n.z > 0 ? box.max.z : box.min.z) * n.z + constant;
    return most + Math.max(0, along * n.dot(way)) < -SOFT;
  });
  return {
    aim(camera, sun, floor = -Infinity) {
      seen.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
      const source = sun.shadow.camera; if (own.of !== source) { own.of = source; own.camera = source.clone(); } const c = own.camera;
      sun.updateWorldMatrix(true, false); sun.target.updateWorldMatrix(true, false); here.setFromMatrixPosition(sun.matrixWorld); there.setFromMatrixPosition(sun.target.matrixWorld);
      c.up.copy(source.up); c.position.copy(here); c.lookAt(there); c.updateMatrixWorld(); way.subVectors(there, here).normalize(); low = floor;
      lit.setFromProjectionMatrix(matrix.multiplyMatrices(source.projectionMatrix, c.matrixWorldInverse), source.coordinateSystem, source.reversedDepth);
    },
    reaches(box) {
      // A sun at or below the horizon, or no floor: as far as the map goes.
      const long = way.y < -1e-3 && Number.isFinite(low) ? Math.max(0, (box.max.y - low) / -way.y) : 1e4;
      return !beyond(lit.planes, box, 0) && !beyond(seen.planes, box, long);
    },
  };
}
