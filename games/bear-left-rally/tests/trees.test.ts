import { DataTexture, Vector3, type InstancedBufferAttribute, type InstancedBufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { COURSES, type CourseId } from '../src/sim/courses.ts';
import type { Body } from '../src/sim/solid.ts';
import { EDGE, smaller, whole, WHOLE, type Picture } from '../src/view/tree-pictures.ts';
import { OF, reachOf, SHAPES } from '../src/view/tree-shapes.ts';
import { around, CHANGES, shades, treeOf } from '../src/view/trees.ts';

const body = (id: number, x: number, z: number, top: number) => ({ id, kind: 'tree', x, z, r: 0.2, top }) as unknown as Body;
const wood = (id: CourseId, ground: number, many = 1500) => Array.from({ length: many }, (_, n) => treeOf(id, body(n, (n % 40) * 9, Math.floor(n / 40) * 9, ground + 4 + (n % 11)), ground));
const share = (list: readonly { shape: number }[], sort: keyof typeof OF) => list.filter((t) => t.shape >= OF[sort].first && t.shape < OF[sort].first + OF[sort].many).length / list.length;

describe('the shapes of the trees', () => {
  it.each(SHAPES.map((s, n) => [n, s] as const))('number %i is one metre tall, whole, and lighter from afar', (_, s) => {
    const full = s.make(true), light = s.make(false);
    for (const g of [full, light]) { const p = g.attributes.position!; for (const a of Object.values(g.attributes)) { expect(a.count).toBe(p.count); expect(Array.from(a.array).every(Number.isFinite)).toBe(true); } let top = -1, low = 1; for (let k = 0; k < p.count; k++) { top = Math.max(top, p.getY(k)); low = Math.min(low, p.getY(k)); } expect(top).toBeGreaterThan(0.94); expect(top).toBeLessThan(1.17); expect(low).toBeGreaterThan(-0.25); expect(reachOf(g)).toBeLessThan(0.6); }
    expect(full.attributes.position!.count / 3).toBeLessThan(5000); expect(light.attributes.position!.count / 3).toBeLessThan(1200); expect(light.attributes.position!.count).toBeLessThan(full.attributes.position!.count / 2); expect(Math.abs(reachOf(full) - reachOf(light))).toBeLessThan(0.1);
  });
  it('lets a pine stand on a bare trunk, and a spruce in its boughs', () => { const needles = (n: number) => { const g = SHAPES[n]!.make(true), p = g.attributes.position!, k = g.attributes.kind!; let low = 1; for (let m = 0; m < p.count; m++) if (k.getW(m) > 0.1) low = Math.min(low, p.getY(m)); return low; }; expect(needles(OF.pine.first)).toBeGreaterThan(0.33); expect(needles(OF.pine.first + 1)).toBeGreaterThan(0.42); expect(needles(0)).toBeLessThan(0.1); });
  it('gives a birch a pale foot, brown ends and twigs that count as finer than a point, and no spruce a closed core', () => { for (const full of [true, false]) { const g = SHAPES[OF.birch.first]!.make(full), p = g.attributes.position!, k = g.attributes.kind!; let low = 1, fine = 0; for (let m = 0; m < p.count; m++) { const w = k.getW(m); if (p.getY(m) < 0.15) expect(w).toBeLessThan(0.15); if (w > 0.54) { fine++; low = Math.min(low, p.getY(m)); } } expect(low).toBeGreaterThan(0.1); expect(fine).toBeGreaterThan(p.count * 0.3); } const s = SHAPES[0]!.make(true), k = s.attributes.kind!; let dark = 1; for (let m = 0; m < k.count; m++) dark = Math.min(dark, k.getX(m)); expect(dark).toBeGreaterThan(0.25); });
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
    expect(SHAPES.length * WHOLE.sides).toBeLessThanOrEqual(WHOLE.across * WHOLE.down); Array.from({ length: SHAPES.length * WHOLE.sides }).forEach((_, n) => { const x0 = (n % WHOLE.across) * WHOLE.px, y0 = Math.floor(n / WHOLE.across) * WHOLE.py; let inside = 0, rim = 0; for (let y = 0; y < WHOLE.py; y++) for (let x = 0; x < WHOLE.px; x++) if (p.data[((y0 + y) * p.width + x0 + x) * 4 + 3]! > 0) { inside++; if (x === 0 || x === WHOLE.px - 1) rim++; } expect(inside).toBeGreaterThan(WHOLE.px * WHOLE.py * 0.05); expect(rim).toBe(0); });
    // From another side it looks otherwise, and a shape that no wood uses takes no time.
    const part = (q: Picture, n: number) => { const out: number[] = []; for (let y = 0; y < WHOLE.py; y += 4) for (let x = 0; x < WHOLE.px; x += 4) out.push(q.data[((Math.floor(n / WHOLE.across) * WHOLE.py + y) * q.width + (n % WHOLE.across) * WHOLE.px + x) * 4 + 3]! > 127 ? 1 : 0); return out; }, other = (a: number[], b: number[]) => a.filter((v, k) => v !== b[k]).length / a.filter((v) => v).length; expect(other(part(p, 12), part(p, 13))).toBeGreaterThan(0.1); expect(part(whole([null, SHAPES[1]!.make(false)], solid), 0).every((v) => v === 0)).toBe(true);
  });
});

describe('the woods', () => {
  it('stands each tree where the rules have its body, and gives the same one each time', () => { const b = body(7, 31, -12, 19), t = treeOf('finnskogen', b, 8); expect([t.x, t.z]).toEqual([31, -12]); expect(Math.abs(t.y - 8)).toBeLessThan(0.1); expect(treeOf('finnskogen', b, 8)).toEqual(t); });
  it('has mostly spruces in Finnskogen, with some pines and few birches', () => { const list = wood('finnskogen', 10); expect(share(list, 'spruce')).toBeGreaterThan(0.5); expect(share(list, 'pine')).toBeGreaterThan(0.05); expect(share(list, 'birch')).toBeLessThan(0.3); });
  it('has only birches near the line where trees end, and those are low', () => { const list = wood('trollstigen-rv63', 300); expect(share(list, 'birch')).toBe(1); expect(Math.max(...list.map((t) => t.tall))).toBeLessThan(8); expect(share(wood('trollstigen-rv63', 40), 'spruce')).toBeGreaterThan(0.05); });
  it('has hardly anything but low birches by the sea of Lofoten', () => { const list = wood('hamnoy', 3); expect(share(list, 'birch')).toBeGreaterThan(0.85); expect(share(list, 'spruce')).toBeLessThan(0.1); expect(Math.max(...list.filter((t) => t.shape >= OF.birch.first).map((t) => t.tall))).toBeLessThan(9.5); });
  it('varies them, but not beyond what a tree can be', () => { for (const c of COURSES) { const list = wood(c.id, 20, 400); expect(new Set(list.map((t) => t.shape)).size).toBeGreaterThan(2); for (const t of list) { expect(t.tall).toBeGreaterThan(2); expect(t.tall).toBeLessThan(18); expect(Math.abs(t.lean)).toBeLessThan(0.2); expect(SHAPES[t.shape]).toBeDefined(); } } });
  it('lays the shadow of each tree on the ground, away from the sun, and not without end', () => {
    const list = wood('finnskogen', 0, 50), sun = new Vector3(-0.72, 0.15, 0.5).normalize(), v = { value: new Vector3() }, g = shades(list, () => 0.3, new DataTexture(), v, v, { sun, sky: [0.1, 0.2, 0.4], across: 42, along: 60, height: (x) => x * 0.1 }, 0.6).geometry as InstancedBufferGeometry, foot = g.getAttribute('foot') as InstancedBufferAttribute, ends = g.getAttribute('ends') as InstancedBufferAttribute;
    expect(g.instanceCount).toBe(50); list.forEach((t, n) => { expect(foot.getX(n)).toBeCloseTo(t.x, 3); expect(foot.getY(n)).toBeCloseTo(t.z, 3); expect(foot.getW(n)).toBeGreaterThan(3); expect(foot.getW(n)).toBeLessThan(40); /* The sun stands at low x, so the end of the shadow lies at a higher one, where this ground is higher. */ expect(ends.getZ(n) + ends.getW(n)).toBeGreaterThan(ends.getX(n) + ends.getY(n)); });
  });
  it('draws each tree around the eye in the level of its distance, and in both where one gives way to the other', () => {
    const list = wood('finnskogen', 0), [full, light] = around(list, 100, 100), has = (l: readonly (readonly object[])[], t: object) => l.some((s) => s.includes(t)); for (const t of list) { const far = Math.hypot(t.x - 100, t.z - 100); if (far < CHANGES[0][1]) expect(has(full, t)).toBe(true); if (far > CHANGES[0][0] && far < CHANGES[1][1]) expect(has(light, t)).toBe(true); if (far > 150) expect(has(full, t) || has(light, t)).toBe(false); }
  });
});
