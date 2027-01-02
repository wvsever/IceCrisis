/** Sognefjellshytta: two long wings of dark boards, and between them a hall of wood and glass whose front stands in folds. Place, size and height were measured; the rest follows photographs in a simpler shape, with invented windows. */
import { Group, Mesh, MeshStandardMaterial } from 'three';
import type { Stage } from '../sim/stage.ts';
import { boarded, box, Faces, frame } from './village.ts';

const BOARDS = 0x2f2823, FRAME = 0xd9d8d0, ROOF = 0x3a3d3f, SNOW = 0xe2eaf0, PALE = 0x8a7f70;
/** `dark`: how much the windows shine, 0 to 1. */
export function lodge({ hills }: Stage, dark: number): Group {
  const root = new Group(), f = new Faces(), glass = new Faces(), [west, east, hall] = hills!.lodge!; root.name = 'lodge';
  for (const h of [west!, east!]) {
    const p = frame(h.x, h.z, h.turn), a = h.w / 2, b = h.d / 2, e = h.ridge - 2.6, r = h.ridge, foot = h.foot, over = 0.5, drop = (2.6 / b) * over; box(f, p, -a - 0.05, a + 0.05, foot - 2.5, foot + 0.5, -b - 0.05, b + 0.05, 0x5b5a57);
    for (const s of [1, -1]) {
      f.add(BOARDS, p(-a * s, foot, b * s), p(a * s, foot, b * s), p(a * s, e, b * s), p(-a * s, e, b * s)); f.add(BOARDS, p(a * s, foot, b * s), p(a * s, foot, -b * s), p(a * s, e, -b * s), p(a * s, r, 0), p(a * s, e, b * s));
      // Old snow on the upper half of the roof, and slate under it.
      const roof = (colour: number, from: number, up: number) => { const y = (v: number) => r - (2.6 / b) * v + up; f.add(colour, p(-(a + over) * s, y(from), from * s), p((a + over) * s, y(from), from * s), p((a + over) * s, r + up, 0), p(-(a + over) * s, r + up, 0)); }; roof(ROOF, b + over, 0.12); roof(SNOW, b * 0.62, 0.3);
      f.add(FRAME, p(-(a + over) * s, e - drop - 0.15, (b + over) * s), p((a + over) * s, e - drop - 0.15, (b + over) * s), p((a + over) * s, e - drop + 0.13, (b + over) * s), p(-(a + over) * s, e - drop + 0.13, (b + over) * s));
      for (const v of [1, -1]) { const q = ([[b + over, e - drop - 0.15], [0, r - 0.15], [0, r + 0.14], [b + over, e - drop + 0.14]] as const).map(([c, y]) => p((a + over) * s, y, c * v * s)); f.add(FRAME, ...(v > 0 ? q : q.reverse())); }
      const pane = (on: (u: number, y: number, out: number) => ReturnType<typeof p>, u: number, y: number, lit: boolean) => { f.add(FRAME, on(u - 0.68, y - 0.78, 0.03), on(u + 0.68, y - 0.78, 0.03), on(u + 0.68, y + 0.78, 0.03), on(u - 0.68, y + 0.78, 0.03)); for (const k of [-1, 1]) glass.add(lit ? 0xffffff : 0x666666, on(u + k * 0.3 - 0.27, y - 0.66, 0.06), on(u + k * 0.3 + 0.27, y - 0.66, 0.06), on(u + k * 0.3 + 0.27, y + 0.66, 0.06), on(u + k * 0.3 - 0.27, y + 0.66, 0.06)); };
      for (const [row, y] of [foot + 1.9, foot + 4.6].entries()) { const many = Math.floor(h.w / 2.9); for (let k = 0; k < many; k++) pane((u, y, o) => p(u * s, y, (b + o) * s), ((k + 0.5) / many - 0.5) * (h.w - 1), y, (k * 7 + row * 3 + (s > 0 ? 1 : 0)) % 5 < 2); for (const u of [-0.25, 0.25]) pane((v, y, o) => p((a + o) * s, y, -v * s), u * h.d, y, row === 0); }
    }
  }
  // The hall: each long side is a row of gables of glass between pale boards.
  const h = hall!, p = frame(h.x, h.z, h.turn), a = h.w / 2, b = h.d / 2, folds = 4, wide = (2 * a) / folds, e = h.foot + 4.4, r = h.ridge - 0.6;
  for (let k = 0; k < folds; k++) { const u0 = -a + k * wide, u1 = u0 + wide, m = (u0 + u1) / 2;
    for (const s of [1, -1]) { const out = (b - 0.2) * s, tri = (c: number, q: Faces, i: number, o: number) => { const l = [p(u0 + i, h.foot - (i ? -0.4 : 2), out + o * s), p(u1 - i, h.foot - (i ? -0.4 : 2), out + o * s), p(u1 - i, e - i * 0.4, out + o * s), p(m, r - i * 1.5, out + o * s), p(u0 + i, e - i * 0.4, out + o * s)]; q.add(c, ...(s > 0 ? l : l.reverse())); }; tri(PALE, f, 0, 0); tri(0xbbbbbb, glass, 0.28, 0.05); for (const t of [0.25, 0.5, 0.75]) { const u = u0 + wide * t; box(f, p, u - 0.05, u + 0.05, h.foot, e + (r - e) * (1 - Math.abs(t - 0.5) * 2) - 0.2, out + 0.04 * s - 0.04, out + 0.04 * s + 0.04, PALE); } }
    f.add(ROOF, p(u0, e, b), p(m, r + 0.1, b), p(m, r + 0.1, -b), p(u0, e, -b)); f.add(ROOF, p(m, r + 0.1, b), p(u1, e, b), p(u1, e, -b), p(m, r + 0.1, -b)); }
  for (const s of [1, -1]) f.add(PALE, p(a * s, h.foot - 2, b * s), p(a * s, h.foot - 2, -b * s), p(a * s, e, -b * s), p(a * s, e, b * s));
  const walls = new Mesh(f.shape(), boarded()), panes = new Mesh(glass.shape(), new MeshStandardMaterial({ vertexColors: true, color: 0x39444b, roughness: 0.14, emissive: 0xffb45e, emissiveIntensity: 0.5 * dark })); walls.castShadow = walls.receiveShadow = true; root.add(walls, panes); return root;
}
