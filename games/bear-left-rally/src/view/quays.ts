/**
 * The quays of a stage where they were measured, with the narrow bridges, jetties and floating quays for people on foot, and the boats that lie there.
 * Outline, height, and where a bridge begins and ends are those of the survey. The piles, beams, railings and boats are invented after photographs of the harbour of Hamnøy: dark piles close together, with a beam along the edge.
 */
import { Group, Mesh, MeshStandardMaterial, ShapeUtils, Vector2 } from 'three';
import type { Stage } from '../sim/stage.ts';
import { boarded, boat, box, Faces, frame, varnished } from './village.ts';

const PLANKS = 0x6f675c, SNOW = 0xc5cdd2, BEAM = 0x4a4037, PILE = 0x51463a, WEED = 0x211d16, DARK = 0x17140f, IRON = 0x22262a, RAILING = 0x8a7c6a, FLOAT = 0x8f8b82;
/** Metres from one pile along an edge to the next, and from one row under the planks to the next. */ const PILES = 1.5, ROWS = 3.2;
/** Metres of a berth, and how far the middle of a boat lies from the edge. */ const BERTH = 13, OFF = 2.3;
const some = (n: number, salt: number) => { const v = Math.sin(n * 91.7 + salt * 213.3) * 43758.5453; return v - Math.floor(v); };

/** `dark`: how much the windows of the boats shine, 0 to 1. */
export function quays({ hills, bed, road }: Stage, dark: number): Group {
  const root = new Group(), { quays: all, footbridges, floats, houses } = hills!.found!, skin = boarded(), hulls = varnished(), panes = new MeshStandardMaterial({ vertexColors: true, color: 0x39444b, roughness: 0.12, emissive: 0xffb45e, emissiveIntensity: 0.05 * dark }), floor = (x: number, z: number) => bed.height(x, z); root.name = 'quays';
  const show = (f: Faces, afloat: Faces, glass: Faces) => { for (const [part, look] of [[f, skin], [afloat, hulls]] as const) if (part.some) { const m = new Mesh(part.shape(), look); m.castShadow = m.receiveShadow = true; root.add(m); } if (glass.some) root.add(new Mesh(glass.shape(), panes)); };
  /** A pile from the planks down into the water or the ground, dark with weed where the tide reaches. */
  const pile = (f: Faces, x: number, z: number, top: number, half: number) => { const low = floor(x, z); if (low > top - 0.3) return; const p = frame(x, z, 0); box(f, p, -half, half, Math.max(low - 0.3, 0.7), top, -half, half, PILE); if (low < 0.7) box(f, p, -half * 1.07, half * 1.07, low - 0.4, 0.7, -half * 1.07, half * 1.07, WEED); };
  const moored: (readonly [number, number])[] = [], berth = (f: Faces, glass: Faces, x: number, z: number, turn: number, n: number, apart: number) => { if ([-6, -3, 0, 3, 6].some((k) => floor(x + Math.cos(turn) * k, z + Math.sin(turn) * k) > -1) || road.locate(x, z).far < 26 || moored.some(([a, b]) => Math.hypot(a - x, b - z) < apart) || houses.some((h) => Math.hypot(h.x - x, h.z - z) < Math.hypot(h.w, h.d) / 2 + 2)) return; moored.push([x, z]); boat(f, glass, x, z, turn + (some(n, 2) < 0.5 ? Math.PI : 0), n); };

  all.forEach(({ y, ring }, k) => {
    const f = new Faces(), afloat = new Faces(), glass = new Faces(), flat = ring.map(([x, z]) => new Vector2(x, z)), out = ShapeUtils.area(flat) > 0 ? 1 : -1, top = some(k, 1) < 0.5 ? SNOW : PLANKS, inside = (x: number, z: number) => { let on = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i]!, [c, d] = ring[j]!; if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) on = !on; } return on; };
    for (const t of ShapeUtils.triangulateShape(flat, [])) { const q = t.map((n) => [ring[n]![0], y, ring[n]![1]] as const); /* Wound so that they look up. */ const up = (q[1]![2] - q[0]![2]) * (q[2]![0] - q[0]![0]) - (q[1]![0] - q[0]![0]) * (q[2]![2] - q[0]![2]) > 0; f.add(top, ...(up ? q : q.reverse())); }
    ring.forEach(([x, z], n) => {
      const [x1, z1] = ring[(n + 1) % ring.length]!, long = Math.hypot(x1 - x, z1 - z); if (long < 0.5) return; const c = (x1 - x) / long, s = (z1 - z) / long, ox = s * out, oz = -c * out, at = (a: number, o: number) => [x + c * a + ox * o, z + s * a + oz * o] as const;
      // An edge towards the land has no front.
      const free = (a: number) => { const [px, pz] = at(a, 1.2); return floor(px, pz) < y - 0.6 && !inside(px, pz); }, open = [0.2, 0.5, 0.8].filter((u) => free(u * long)).length > 1, p = frame(x, z, Math.atan2(s, c)), b = (o: number) => -o * out; if (!open) return;
      const bar = (a0: number, a1: number, y0: number, y1: number, o0: number, o1: number, colour: number) => box(f, p, a0, a1, y0, y1, Math.min(b(o0), b(o1)), Math.max(b(o0), b(o1)), colour);
      bar(0, long, y - 0.16, y - 0.005, -0.3, 0.06, PLANKS); bar(0, long, y - 0.5, y - 0.16, -0.25, 0, BEAM); bar(0, long, Math.max(0.95, y - 1.5), Math.max(1.17, y - 1.28), 0.02, 0.12, BEAM); bar(0.1, long - 0.1, y, y + 0.2, -0.28, -0.06, BEAM);
      // Behind the piles it is dark: stones, or the rows that stand farther in.
      bar(0, long, -1.2, y - 0.16, -1, -0.9, DARK);
      const many = Math.max(1, Math.round(long / PILES)); for (let i = 0; i <= many; i++) { const [px, pz] = at(Math.max(0.16, Math.min(long - 0.16, (i * long) / many)), -0.14); pile(f, px, pz, y - 0.16, 0.14 + 0.03 * some(k * 50 + n * 9 + i, 3)); }
      for (let a = 2.5; a < long - 1; a += 5.5) { const [px, pz] = at(a, -0.6), q = frame(px, pz, 0); box(f, q, -0.13, 0.13, y, y + 0.42, -0.13, 0.13, IRON); box(f, q, -0.2, 0.2, y + 0.42, y + 0.5, -0.2, 0.2, IRON); }
      for (let a = BERTH / 2, i = 0; a < long - 4; a += BERTH, i++) { const m = k * 31 + n * 7 + i; if (some(m, 4) < 0.35) continue; const [px, pz] = at(a + 2 * some(m, 5), OFF); berth(afloat, glass, px, pz, Math.atan2(s, c), m, 11); }
    });
    // Rows of piles under what lies over the water.
    const xs = ring.map(([x]) => x), zs = ring.map(([, z]) => z); for (let x = Math.min(...xs) + 1.5; x < Math.max(...xs); x += ROWS) for (let z = Math.min(...zs) + 1.5; z < Math.max(...zs); z += ROWS) if (floor(x, z) < 0.6 && inside(x, z)) pile(f, x, z, y - 0.16, 0.14);
    show(f, afloat, glass);
  });

  const f = new Faces(), afloat = new Faces(), glass = new Faces(), between = ({ from, to }: { from: readonly [number, number]; to: readonly [number, number] }) => ({ long: Math.hypot(to[0] - from[0], to[1] - from[1]), p: frame(from[0], from[1], Math.atan2(to[1] - from[1], to[0] - from[0])) });
  for (const way of footbridges) {
    const { long, p } = between(way), { y } = way, w = 0.85; box(f, p, -0.6, long + 0.6, y - 0.12, y, -w, w, PLANKS, SNOW); for (const s of [-1, 1]) box(f, p, 0, long, y - 0.42, y - 0.12, s * (w - 0.22) - 0.08, s * (w - 0.22) + 0.08, BEAM);
    const posts = Math.round(long / 1.9), legs = Math.max(2, Math.round(long / 4.4)); for (const s of [-1, 1]) { for (let i = 0; i <= posts; i++) { const a = (i * long) / posts; box(f, p, a - 0.045, a + 0.045, y, y + 1.05, s * (w - 0.06) - 0.045, s * (w - 0.06) + 0.045, RAILING); } for (const h of [0.52, 1.02]) box(f, p, 0, long, y + h, y + h + 0.09, s * (w - 0.06) - 0.03, s * (w - 0.06) + 0.03, RAILING); for (let i = 0; i <= legs; i++) { const [x, , z] = p((i * long) / legs, 0, s * (w - 0.2)); pile(f, x, z, y - 0.12, 0.11); } }
  }
  for (const [k, way] of floats.entries()) {
    // Lengths that lie on floats one behind the other, and a boat on each side of most of them, with its bow to the planks.
    const { long, p } = between(way), many = Math.round(long / 10), piece = long / many, turn = Math.atan2(way.to[1] - way.from[1], way.to[0] - way.from[0]); for (let i = 0; i < many; i++) { box(f, p, i * piece + 0.12, (i + 1) * piece - 0.12, -0.25, 0.42, -1.2, 1.2, FLOAT, 0x9a948a); box(f, p, i * piece + 0.12, (i + 1) * piece - 0.12, 0.3, 0.46, -1.26, -1.16, BEAM); box(f, p, i * piece + 0.12, (i + 1) * piece - 0.12, 0.3, 0.46, 1.16, 1.26, BEAM); }
    for (let a = 4, i = 0; a < long; a += 5, i++) for (const s of [-1, 1]) { const m = 900 + k * 80 + i * 2 + (s > 0 ? 1 : 0); if (some(m, 6) < 0.25) continue; const [x, , z] = p(a, 0, s * 7.2); berth(afloat, glass, x, z, turn + Math.PI / 2, m, 4.2); }
  }
  show(f, afloat, glass); return root;
}
