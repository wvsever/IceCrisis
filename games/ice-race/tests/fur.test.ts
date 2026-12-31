import { expect, it, vi } from 'vitest';
import { Bone, Float32BufferAttribute, Group, MeshStandardMaterial, Skeleton, SkinnedMesh, SphereGeometry, Uint16BufferAttribute } from 'three';
import { locks, swing } from '../src/view/fur.ts';
import { formAt, Forms } from '../src/view/bear-forms.ts';
import { yielding } from '../src/view/see-through.ts';

it('swings the fur the same way at any number of pictures a second', () => {
  const ride = (steps: number) => { let at = 0.4, speed = -1; for (let n = 0; n < steps; n++) { const [a, b, c, d] = swing(0.5 / steps); [at, speed] = [at * a + speed * b, at * c + speed * d]; } return [at, speed] as const; };
  const slow = ride(12), quick = ride(72);
  expect(quick[0]).toBeCloseTo(slow[0], 9); expect(quick[1]).toBeCloseTo(slow[1], 9); expect(Math.abs(slow[0])).toBeLessThan(0.08);
});

it('thins out the fur far away without a visible step', () => {
  for (const mine of [true, false]) for (let far = 1; far < 160; far += 0.25) {
    const now = locks(far, mine), next = locks(far + 0.25, mine);
    expect(now % 64).toBe(0); expect(next).toBeLessThanOrEqual(now); expect(now - next).toBeLessThanOrEqual(Math.max(64, now * 0.07));
  }
  expect(locks(4, true)).toBe(51_200); expect(locks(200, false)).toBeLessThan(1000);
});

it('draws a bear with fewer triangles only where its surface is off by less than a point', () => {
  const sharp = 1000, size = 1.9; let was = 0;
  for (let far = 0; far < 120; far += 0.5) { const k = formAt(far, size, sharp), off = [0, 0.002, 0.005, 0.014][k]! * size; expect(k).toBeGreaterThanOrEqual(was); expect((off * sharp) / Math.max(far, 1e-6)).toBeLessThan(1 + 1e-9); was = k; }
  expect(was).toBe(3);
});

it('lets every form of a bear fade with its boat, also those that are made later', async () => {
  const g = new SphereGeometry(1, 48, 32), many = g.getAttribute('position').count, bone = new Bone(), skin = new SkinnedMesh(g, new MeshStandardMaterial()), boat = new Group();
  g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(many * 4), 4)); g.setAttribute('skinWeight', new Float32BufferAttribute(Float32Array.from({ length: many * 4 }, (_, n) => (n % 4 ? 0 : 1)), 4));
  boat.add(bone, skin); skin.bind(new Skeleton([bone])); new Forms([skin], 1, true); const there = yielding(boat);
  const all = () => { const found: SkinnedMesh[] = []; boat.traverse((o) => { if (o instanceof SkinnedMesh) found.push(o); }); return found; };
  await vi.waitFor(() => expect(all().length).toBeGreaterThan(1)); for (const o of all()) expect(o.userData.there).toBe(there);
});
