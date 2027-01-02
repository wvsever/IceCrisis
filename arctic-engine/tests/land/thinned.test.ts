import { expect, it } from 'vitest';
import { landPieces, landShapes, type LandPiece } from '../../land/snow-shape.ts';
import { groundOf } from '../../sim/ground.ts';
const ground = groundOf({ x: -150, z: -130, w: 301, h: 259 }, 1, (x, z) => 6 * Math.sin(x / 17) * Math.cos(z / 23) + 2 * Math.sin(x / 5)), sun = { x: 0.6, y: 0.3, z: 0.7 }, tree = landPieces(ground, sun), fine = (p: LandPiece): number => (p.parts.length ? p.parts.reduce((n, q) => n + fine(q), 0) : p.shape.getIndex()!.count / 3);
/** Edges of the triangles that have only one of them: the border of a mesh. */
function border(pieces: readonly LandPiece[]) { const all = new Map<string, number>(); for (const { shape } of pieces) { const i = shape.getIndex()!; for (let n = 0; n < i.count; n += 3) for (let k = 0; k < 3; k++) { const a = i.getX(n + k), b = i.getX(n + ((k + 1) % 3)), key = `${a}-${b}`, back = `${b}-${a}`; if (all.get(back)) { all.set(back, all.get(back)! - 1); if (!all.get(back)) all.delete(back); } else all.set(key, (all.get(key) ?? 0) + 1); } } return all.size; }
/** Seen from above: the land that the triangles cover, and none of them upside down. */
const area = (pieces: readonly LandPiece[]) => pieces.reduce((sum, { shape }) => { const p = shape.getAttribute('position'), i = shape.getIndex()!; for (let n = 0; n < i.count; n += 3) { const [a, b, c] = [0, 1, 2].map((k) => i.getX(n + k)) as [number, number, number], s = ((p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) - (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a))) / 2; expect(s).toBeGreaterThan(0); sum += s; } return sum; }, 0);
it('covers the same land in every mixture of coarse and fine pieces, without a gap', () => {
  const mixed = (p: LandPiece, n: number): LandPiece[] => (p.parts.length && n % 3 ? p.parts.flatMap((q, k) => mixed(q, n + k)) : [p]), leaves = (p: LandPiece): LandPiece[] => (p.parts.length ? p.parts.flatMap(leaves) : [p]);
  for (const pieces of [tree, tree.flatMap(leaves), tree.flatMap((p, n) => mixed(p, n + 1)), tree.flatMap((p) => p.parts.length ? p.parts : [p])]) { expect(area(pieces)).toBeCloseTo(301 * 259, 3); expect(border(pieces)).toBe(2 * (301 + 259)); }
});
it('needs far fewer triangles far away', () => { expect(tree.reduce((n, p) => n + fine(p), 0)).toBe(301 * 259 * 2); expect(landShapes(ground, sun).reduce((n, g) => n + g.getIndex()!.count / 3, 0)).toBe(301 * 259 * 2); expect(tree.reduce((n, p) => n + p.shape.getIndex()!.count / 3, 0)).toBeLessThan(301 * 259 * 2 * 0.15); });
