import { describe, expect, it } from 'vitest';
import { COURSES, type CourseId } from '../src/sim/courses.ts';
import type { Body } from '../src/sim/solid.ts';
import { EDGE, smaller, whole, WHOLE, type Picture } from '../src/view/tree-pictures.ts';
import { OF, reachOf, SHAPES } from '../src/view/tree-shapes.ts';
import { around, CHANGES, treeOf } from '../src/view/trees.ts';

const body = (id: number, x: number, z: number, top: number) => ({ id, kind: 'tree', x, z, r: 0.2, top }) as unknown as Body;
const wood = (id: CourseId, ground: number, many = 1500) => Array.from({ length: many }, (_, n) => treeOf(id, body(n, (n % 40) * 9, Math.floor(n / 40) * 9, ground + 4 + (n % 11)), ground));
const share = (list: readonly { shape: number }[], sort: keyof typeof OF) => list.filter((t) => t.shape >= OF[sort].first && t.shape < OF[sort].first + OF[sort].many).length / list.length;

describe('the shapes of the trees', () => {
  it.each(SHAPES.map((s, n) => [n, s] as const))('number %i is one metre tall, whole, and lighter from afar', (_, s) => {
    const full = s.make(true), light = s.make(false);
    for (const g of [full, light]) { const p = g.attributes.position!; for (const a of Object.values(g.attributes)) { expect(a.count).toBe(p.count); expect(Array.from(a.array).every(Number.isFinite)).toBe(true); } let top = -1, low = 1; for (let k = 0; k < p.count; k++) { top = Math.max(top, p.getY(k)); low = Math.min(low, p.getY(k)); } expect(top).toBeGreaterThan(0.94); expect(top).toBeLessThan(1.17); expect(low).toBeGreaterThan(-0.25); expect(reachOf(g)).toBeLessThan(0.6); }
    expect(full.attributes.position!.count / 3).toBeLessThan(4500); expect(light.attributes.position!.count / 3).toBeLessThan(1100); expect(light.attributes.position!.count).toBeLessThan(full.attributes.position!.count / 2); expect(Math.abs(reachOf(full) - reachOf(light))).toBeLessThan(0.1);
  });
  it('is the same each time, and no two are alike', () => { const all = SHAPES.map((s) => Array.from(s.make(false).attributes.position!.array).join()); expect(Array.from(SHAPES[0]!.make(false).attributes.position!.array).join()).toBe(all[0]); expect(new Set(all).size).toBe(SHAPES.length); });
});

describe('the pictures of the trees', () => {
  const dots = (): Picture => { const data = new Uint8Array(64 * 32 * 4); for (let n = 0; n < 64 * 32; n++) if ((n * 7919) % 10 < 3) data.set([200, 50, 0, 255], n * 4); return { data, width: 64, height: 32 }; };
  const held = (p: Picture, from: number, to: number) => { let n = 0, all = 0; for (let y = 0; y < p.height; y++) for (let x = from * p.width; x < to * p.width; x++) { all++; if (p.data[(y * p.width + x) * 4 + 3]! >= EDGE) n++; } return n / all; };
  it('keeps as much of a tree when it gets smaller, but lets fine twigs fade', () => {
    const all = smaller(dots(), 2, 1, (n) => n === 1); expect(all.length).toBeGreaterThan(3); expect(held(all[2]!, 0, 0.5)).toBeGreaterThan(0.2); expect(held(all[2]!, 0, 0.5)).toBeLessThan(0.45); expect(held(all[2]!, 0.5, 1)).toBeLessThan(0.1);
    let sum = 0; const p = all[2]!; for (let y = 0; y < p.height; y++) for (let x = p.width / 2; x < p.width; x++) sum += p.data[(y * p.width + x) * 4 + 3]!; expect(sum / (p.width * p.height / 2) / 255).toBeCloseTo(0.3, 1);
  });
  it('holds every whole tree within its own part', () => {
    const solid: Picture = { data: new Uint8Array(4 * 4 * 4).fill(255), width: 4, height: 4 }, p = whole(SHAPES.map((s) => s.make(false)), solid); expect(p.width).toBe(WHOLE.across * WHOLE.px);
    SHAPES.forEach((_, n) => { const x0 = (n % WHOLE.across) * WHOLE.px, y0 = Math.floor(n / WHOLE.across) * WHOLE.py; let inside = 0, rim = 0; for (let y = 0; y < WHOLE.py; y++) for (let x = 0; x < WHOLE.px; x++) if (p.data[((y0 + y) * p.width + x0 + x) * 4 + 3]! > 0) { inside++; if (x === 0 || x === WHOLE.px - 1) rim++; } expect(inside).toBeGreaterThan(WHOLE.px * WHOLE.py * 0.05); expect(rim).toBe(0); });
  });
});

describe('the woods', () => {
  it('stands each tree where the rules have its body, and gives the same one each time', () => { const b = body(7, 31, -12, 19), t = treeOf('finnskogen', b, 8); expect([t.x, t.z]).toEqual([31, -12]); expect(Math.abs(t.y - 8)).toBeLessThan(0.1); expect(treeOf('finnskogen', b, 8)).toEqual(t); });
  it('has mostly spruces in Finnskogen, with some pines and few birches', () => { const list = wood('finnskogen', 10); expect(share(list, 'spruce')).toBeGreaterThan(0.5); expect(share(list, 'pine')).toBeGreaterThan(0.05); expect(share(list, 'birch')).toBeLessThan(0.3); });
  it('has only birches near the line where trees end, and those are low', () => { const list = wood('trollstigen-rv63', 300); expect(share(list, 'birch')).toBe(1); expect(Math.max(...list.map((t) => t.tall))).toBeLessThan(8); expect(share(wood('trollstigen-rv63', 40), 'spruce')).toBeGreaterThan(0.05); });
  it('varies them, but not beyond what a tree can be', () => { for (const c of COURSES) { const list = wood(c.id, 20, 400); expect(new Set(list.map((t) => t.shape)).size).toBeGreaterThan(2); for (const t of list) { expect(t.tall).toBeGreaterThan(2); expect(t.tall).toBeLessThan(18); expect(Math.abs(t.lean)).toBeLessThan(0.2); expect(SHAPES[t.shape]).toBeDefined(); } } });
  it('draws each tree around the eye in the level of its distance, and in both where one gives way to the other', () => {
    const list = wood('finnskogen', 0), [full, light] = around(list, 100, 100), has = (l: readonly (readonly object[])[], t: object) => l.some((s) => s.includes(t)); for (const t of list) { const far = Math.hypot(t.x - 100, t.z - 100); if (far < CHANGES[0][1]) expect(has(full, t)).toBe(true); if (far > CHANGES[0][0] && far < CHANGES[1][1]) expect(has(light, t)).toBe(true); if (far > 150) expect(has(full, t) || has(light, t)).toBe(false); }
  });
});
