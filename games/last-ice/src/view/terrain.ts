import { BoxGeometry, BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Mass } from '../sim/solid';

/** Smooth noise in space, 0 to 1. */
function noise(x: number, y: number, z: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - xi), v = f(y - yi), w = f(z - zi);
  const at = (a: number, b: number, c: number) => { const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return n - Math.floor(n); };
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(mix(mix(at(xi, yi, zi), at(xi + 1, yi, zi), u), mix(at(xi, yi + 1, zi), at(xi + 1, yi + 1, zi), u), v), mix(mix(at(xi, yi, zi + 1), at(xi + 1, yi, zi + 1), u), mix(at(xi, yi + 1, zi + 1), at(xi + 1, yi + 1, zi + 1), u), v), w);
}
export const rough = (x: number, y: number, z: number) => noise(x * 0.34, y * 0.42, z * 0.34) * 0.65 + noise(x * 1.05 + 9, y * 1.1, z * 1.05) * 0.35;

/** Splits the grid lines so that no cell is wider than about a metre where she can go. */
function refine(lines: number[], from: number, to: number, fine = 1): { at: number[]; cell: number[] } {
  const at = [lines[0]!], cell: number[] = [];
  for (let n = 0; n + 1 < lines.length; n++) {
    const a = lines[n]!, b = lines[n + 1]!, parts = Math.max(1, Math.ceil((b - a) / (a >= from && b <= to ? fine : 3.5)));
    for (let p = 1; p <= parts; p++) { at.push(a + ((b - a) * p) / parts); cell.push(n); }
  }
  return { at, cell };
}

/**
 * The visible surface of the glacier. Points move only into the ice, so what is drawn never sticks out of what she collides with:
 * floors by centimetres, walls and ceilings by more. The unseen top is left out.
 */
export function surface(mass: Mass, look: { x: [number, number]; y: [number, number]; z: [number, number]; fine?: number; /** Made by people: flat, with a roof. */ plain?: boolean; /** How deep walls are worn. */ wear?: number; /** Walls before this Z are cliffs. */ cliff?: number }): BufferGeometry[] {
  const plain = look.plain ?? false, cliff = look.cliff ?? -Infinity;
  const axes = [refine(mass.lines[0], ...look.x, look.fine), refine(mass.lines[1], ...look.y), refine(mass.lines[2], ...look.z, look.fine)] as const;
  const [X, Y, Z] = axes, top = mass.lines[1].at(-1)!;
  const solid = (i: number, j: number, k: number) => mass.solid(X.cell[i] ?? -1, Y.cell[j] ?? -1, Z.cell[k] ?? -1);
  const chunks = new Map<string, { points: number[]; index: number[]; seen: Map<number, number>; faces: number[] }>();
  // Faces per grid point, shared by all chunks, so neighbouring chunks move their common points alike.
  const touching = new Map<number, number>(), nx = X.at.length, ny = Y.at.length, key = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const quads: [number, number[][]][] = [];
  for (let k = 0; k < Z.cell.length; k++) for (let j = 0; j < Y.cell.length; j++) for (let i = 0; i < X.cell.length; i++) {
    if (!solid(i, j, k)) continue;
    const face = (side: number, corners: number[][]) => { quads.push([side, corners]); for (const c of corners) { const n = key(c[0]!, c[1]!, c[2]!); touching.set(n, (touching.get(n) ?? 0) | (1 << side)); } };
    if ((plain || i + 1 < X.cell.length) && !solid(i + 1, j, k)) face(0, [[i + 1, j, k + 1], [i + 1, j, k], [i + 1, j + 1, k], [i + 1, j + 1, k + 1]]);
    if ((plain || i > 0) && !solid(i - 1, j, k)) face(1, [[i, j, k], [i, j, k + 1], [i, j + 1, k + 1], [i, j + 1, k]]);
    if ((plain || Y.at[j + 1]! < top) && !solid(i, j + 1, k)) face(2, [[i, j + 1, k + 1], [i + 1, j + 1, k + 1], [i + 1, j + 1, k], [i, j + 1, k]]);
    if ((plain || j > 0) && !solid(i, j - 1, k)) face(3, [[i, j, k], [i + 1, j, k], [i + 1, j, k + 1], [i, j, k + 1]]);
    if ((plain || k + 1 < Z.cell.length) && !solid(i, j, k + 1)) face(4, [[i, j, k + 1], [i + 1, j, k + 1], [i + 1, j + 1, k + 1], [i, j + 1, k + 1]]);
    if (!solid(i, j, k - 1)) face(5, [[i + 1, j, k], [i, j, k], [i, j + 1, k], [i + 1, j + 1, k]]);
  }
  const place = (i: number, j: number, k: number): [number, number, number] => {
    const x = X.at[i]!, y = Y.at[j]!, z = Z.at[k]!;
    if (plain) return [x, y, z];
    const f = touching.get(key(i, j, k))!, n = rough(x, y, z), m = rough(x + 40, y + 7, z - 13);
    const has = (side: number) => (f >> side) & 1, floor = has(2), wall = floor ? 0.14 : look.wear ?? 0.75;
    return [
      x + (has(1) - has(0)) * n * wall,
      y - floor * m * 0.05 + has(3) * m * 0.9 + (y === top ? (n - 0.35) * 5 : 0),
      z + (has(5) - has(4)) * n * (z < cliff && !floor ? 2.4 : wall),
    ];
  };
  for (const [side, corners] of quads) {
    const c = corners[0]!, name = `${Math.floor(X.at[c[0]!]! / 28)},${Math.floor(Z.at[c[2]!]! / 28)}`;
    let chunk = chunks.get(name);
    if (!chunk) chunks.set(name, chunk = { points: [], index: [], seen: new Map(), faces: [] });
    // Floors keep their own points, so the edge between snow and wall stays crisp.
    const flat = plain ? side : side === 2 ? 1 : 0;
    const v = corners.map(([i, j, k]) => {
      const id = key(i!, j!, k!) * 6 + flat;
      let at = chunk.seen.get(id);
      if (at === undefined) { at = chunk.points.length / 3; chunk.points.push(...place(i!, j!, k!)); chunk.seen.set(id, at); }
      return at;
    });
    chunk.index.push(v[0]!, v[1]!, v[2]!, v[0]!, v[2]!, v[3]!);
  }
  return [...chunks.values()].map(({ points, index }) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  });
}

/** A block of ice with worn edges and a slightly uneven surface. */
export function wornBox(size: [number, number, number], wear = 0.12, seed = 0): BufferGeometry {
  const parts = size.map((s) => Math.max(2, Math.ceil(s / 0.45))) as [number, number, number];
  const g = new BoxGeometry(...size, ...parts), p = g.attributes.position!, v = new Vector3();
  for (let n = 0; n < p.count; n++) {
    v.fromBufferAttribute(p, n);
    const r = rough(v.x * 2 + seed, v.y * 2, v.z * 2 + seed), edge = [0, 1, 2].filter((a) => Math.abs(v.getComponent(a)) > size[a]! / 2 - 1e-3).length;
    for (let a = 0; a < 3; a++) if (Math.abs(v.getComponent(a)) > size[a]! / 2 - 1e-3) v.setComponent(a, v.getComponent(a) - Math.sign(v.getComponent(a)) * wear * (a === 1 && v.y > 0 ? 0.35 : 1) * (r * 0.7 + (edge > 1 ? 0.7 : 0)));
    p.setXYZ(n, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
