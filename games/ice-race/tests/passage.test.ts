import { Box3, BoxGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3, type Object3D, type Scene, type Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { PASSAGE, SHIP } from '../src/sim/passage.ts';
import { floe } from '../src/view/floes.ts';
import { Mirror } from '../src/view/mirror.ts';
import { openObjects } from '../src/view/passage-objects.ts';
import { HULL, isFloe, isShip, LAMPS, LIGHT, SHIP_LAMPS, SIZES, SPOTS, type Spot } from '../src/view/passage-plan.ts';
import { PASSAGE_SETTING } from '../src/view/passage.ts';
import { World } from '../src/view/world.ts';

const { bank, movingAt, nearest } = PASSAGE;
const land = Object.create(new (World as unknown as new (s: typeof PASSAGE_SETTING) => { ground(x: number, z: number): number })(PASSAGE_SETTING)) as { ground(x: number, z: number): number }, height = (x: number, z: number) => land.ground(x, z);
/** Points all over the floor of a thing, in the world. */
const floor = ({ thing, x, z, turn }: Spot) => {
  const [w, front, back] = SIZES[thing], c = Math.cos(turn), s = Math.sin(turn), all: { x: number; z: number }[] = [];
  for (let i = -4; i <= 4; i++) for (let k = 0; k <= 8; k++) { const a = (i / 4) * w, b = -back + (k / 8) * (front + back); all.push({ x: x + a * c + b * s, z: z - a * s + b * c }); }
  return all;
};
const dry = (x: number, z: number) => { const p = nearest(x, z); return p.far - bank(p.s, p.side).edge; };

describe('what stands around the passage', () => {
  it('stands on land, clear of the lead', () => { for (const p of SPOTS) expect(Math.min(...floor(p).map((q) => dry(q.x, q.z))), `${p.thing} at ${p.x} ${p.z}`).toBeGreaterThan(p.thing === 'skiff' || p.thing === 'crates' ? 0.8 : 1.5); });
  it('does not stand in something else', () => {
    const inside = (q: { x: number; z: number }, { thing, x, z, turn }: Spot) => { const [w, front, back] = SIZES[thing], c = Math.cos(turn), s = Math.sin(turn), dx = q.x - x, dz = q.z - z, a = dx * c - dz * s, b = dx * s + dz * c; return Math.abs(a) < w && b < front && b > -back; };
    // The wires of the mast reach over what is low, so only its foot counts.
    const solid = SPOTS.filter((p) => p.thing !== 'mast');
    for (const p of solid) for (const o of solid) if (o !== p) expect(floor(p).some((q) => inside(q, o)), `${p.thing} at ${p.x} ${p.z} in ${o.thing} at ${o.x} ${o.z}`).toBe(false);
    for (const p of SPOTS) expect(Math.min(...floor(p).map((q) => Math.hypot(q.x - LIGHT.x, q.z - LIGHT.z))), p.thing).toBeGreaterThan(7);
  });
  it('has ground under all of it that is nearly level', () => {
    for (const p of SPOTS) {
      const all = floor(p).map((q) => height(q.x, q.z)), low = Math.min(...all), high = Math.max(...all), here = p.y ?? height(p.x, p.z), name = `${p.thing} at ${p.x.toFixed(0)} ${p.z.toFixed(0)}: ${low.toFixed(2)} to ${high.toFixed(2)}, at ${here.toFixed(2)}`;
      expect(low, name).toBeGreaterThan(0.25);
      // Houses have a foundation, the wires of a mast find their own ground, and a ship lies in the ice up to its waterline or a little higher.
      if (p.thing === 'mast') continue;
      const deep = p.y !== undefined ? 0.7 : /^(house|hut)/.test(p.thing) ? 1.3 : 0.7; expect(here - low, name).toBeLessThan(deep); expect(high - here, name).toBeLessThan(p.y === undefined ? 1.1 : 3.2);
    }
  });
});

describe('the lamps', () => {
  it('stand still on land, or hang from the gantry and the ramps', () => {
    for (const l of LAMPS) {
      const name = `${l.kind} at ${l.x.toFixed(0)} ${l.z.toFixed(0)}`; expect(l.strength * l.reach * l.size, name).toBeGreaterThan(0); if (l.to) { expect(Math.hypot(...l.to), name).toBeCloseTo(1, 5); expect(l.cone, name).toBeGreaterThan(0); }
      if (!l.pole) continue;
      const g = height(l.x, l.z); expect(dry(l.x, l.z), name).toBeGreaterThan(1.5); expect(g, name).toBeGreaterThan(0.25); expect(l.y - g, name).toBeGreaterThan(l.kind === 'marker' ? 0.9 : 4); expect(l.y - g, name).toBeLessThan(l.kind === 'marker' ? 2.9 : 8);
    }
    expect(LAMPS.filter((l) => l.kind === 'ramp')).toHaveLength(PASSAGE.RAMPS.length * 2);
  });
  it('have the lighthouse on its rock', () => expect(Math.abs(height(LIGHT.x, LIGHT.z) - LIGHT.foot)).toBeLessThan(0.2));
  it('have those of the ship on the ship, red to port and green to starboard', () => {
    const [wide, front, back] = SIZES.icebreaker; for (const l of SHIP_LAMPS) { expect(Math.abs(l.x)).toBeLessThan(wide + 0.3); expect(l.z).toBeLessThan(front); expect(-l.z).toBeLessThan(back); expect(l.y).toBeGreaterThan(5); }
    const at = (colour: number) => SHIP_LAMPS.find((l) => l.colour === colour)!; expect(at(0xff3b1f).x).toBeGreaterThan(5); expect(at(0x2dff7a).x).toBeLessThan(-5);
    expect(SHIP_LAMPS.filter((l) => l.kind === 'search' && l.to![2] > 0.9)).toHaveLength(2);
  });
});

describe('what is hit is what is seen', () => {
  it.each(movingAt(0).filter(isFloe).map((o, n) => [n, o.radius] as const))('floe %i of radius %f', (n, radius) => {
    const at = floe(n * 7 + 3, radius).attributes.position!, around = new Float32Array(24).fill(0); let wide = 0, top = 0, tops = 0;
    for (let k = 0; k < at.count; k++) {
      const x = at.getX(k), y = at.getY(k), z = at.getZ(k), far = Math.hypot(x, z), a = Math.floor(((Math.atan2(z, x) / Math.PI + 1) * 12) % 24); if (y > -0.1) { wide = Math.max(wide, far); around[a] = Math.max(around[a]!, far); }
      if (y > 0.3 && y < 0.75 && far < radius * 0.7) { top += y; tops++; }
    }
    expect(wide).toBeLessThan(radius * 1.05); expect(Math.min(...around)).toBeGreaterThan(radius * 0.88); expect(top / tops).toBeGreaterThan(0.38); expect(top / tops).toBeLessThan(0.6);
  });
  it('the ship has the hull of the rules', async () => {
    const ship = await (await openObjects({} as Texture)).place('icebreaker', [new Matrix4()], () => 0), hull = new Box3(), p = new Vector3(), all = new Box3().setFromObject(ship); ship.updateMatrixWorld(true);
    // Everything that a boat could touch: up to three metres over the water.
    ship.traverse((o) => { if (!(o instanceof Mesh)) return; const at = o.geometry.attributes.position!; for (let n = 0; n < at.count; n++) { p.fromBufferAttribute(at, n).applyMatrix4(o.matrixWorld); if (p.y > -0.2 && p.y < 3) hull.expandByPoint(p); } });
    expect(hull.max.x).toBeGreaterThan(HULL.wide - 1.6); expect(hull.max.x).toBeLessThan(HULL.wide + 0.6); expect(-hull.min.z).toBeGreaterThan(HULL.long - 1.5); expect(-hull.min.z).toBeLessThan(HULL.long + 1); expect(hull.max.z).toBeLessThan(HULL.long + 0.5);
    const [wide, front, back] = SIZES.icebreaker; expect(all.max.x).toBeLessThan(wide + 0.3); expect(all.max.z).toBeLessThan(front + 0.3); expect(-all.min.z).toBeLessThan(back + 0.3);
    expect(movingAt(0).filter(isShip)).toHaveLength(1); expect(movingAt(0).find(isShip)!.half! + HULL.wide).toBeCloseTo(SHIP.long, 5);
  });
  it.each(Object.keys(SIZES).filter((t) => !['icebreaker', 'mast', 'flag'].includes(t)) as Spot['thing'][])('%s fits the place that the plan gives it', async (thing) => {
    const o: Object3D = await (await openObjects({} as Texture)).place(thing, [new Matrix4()], () => 0), box = new Box3(), p = new Vector3(), [w, front, back] = SIZES[thing]; o.updateMatrixWorld(true);
    // Snow may drift against it.
    o.traverse((m) => { if (!(m instanceof Mesh)) return; const at = m.geometry.attributes.position!; for (let n = 0; n < at.count; n++) { p.fromBufferAttribute(at, n).applyMatrix4(m.matrixWorld); if (p.y > 0.35) box.expandByPoint(p); } });
    expect(Math.max(box.max.x, -box.min.x), 'width').toBeLessThan(w + 0.4); expect(box.max.z, 'front').toBeLessThan(front + 0.4); expect(-box.min.z, 'back').toBeLessThan(back + 0.4);
  });
});

describe('the reflection of something that moves', () => {
  const thing = (data: object) => { const root = new Group(), box = new Mesh(new BoxGeometry(6, 8, 20, 6, 8, 20), new MeshStandardMaterial()); box.position.set(1, 3, 0); root.add(box); Object.assign(root.userData, data); return root; };
  const shapes = (m: Mirror) => (m as unknown as { scene: Scene }).scene.children as Mesh[];
  it('is left out, unless it asks for one', () => { expect(shapes(new Mirror([thing({ moves: true })], () => {}))).toHaveLength(0); expect(shapes(new Mirror([thing({ moves: true, mirrors: true })], () => {}))).toHaveLength(1); });
  it('stays under it', () => {
    const o = thing({ moves: true, mirrors: true }); o.position.set(5, 0, -7); o.rotation.y = 0.4; const m = new Mirror([o], () => {}), shape = shapes(m)[0]!;
    for (const [x, turn] of [[5, 0.4], [40, 1.7]] as const) {
      o.position.x = x; o.rotation.y = turn; o.rotation.x = 0.03; o.updateMatrixWorld(true); (m as unknown as { follow(): void }).follow(); const a = new Box3(), b = new Box3(), p = new Vector3(), at = shape.geometry.attributes.position!;
      const from = (o.children[0] as Mesh).geometry.attributes.position!; for (let n = 0; n < from.count; n++) { p.fromBufferAttribute(from, n).applyMatrix4(o.children[0]!.matrixWorld); if (p.y > 0) a.expandByPoint(p); }
      for (let n = 0; n < at.count; n++) b.expandByPoint(p.fromBufferAttribute(at, n).applyMatrix4(shape.matrixWorld));
      expect(-b.min.y).toBeCloseTo(a.max.y, 0); for (const k of ['x', 'z'] as const) { expect(Math.abs(b.min[k] - a.min[k])).toBeLessThan(0.8); expect(Math.abs(b.max[k] - a.max[k])).toBeLessThan(0.8); }
    }
  });
});
