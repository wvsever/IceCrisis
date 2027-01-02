/**
 * Where the things around Icebreaker Passage come from. The game makes them itself, from the shapes of its other courses, with light behind the windows.
 * A test build can put another module in the place of this one, whose `place` then gives all of them.
 */
import { DoubleSide, Group, Matrix4, Mesh, MeshStandardNodeMaterial, type Object3D, type Texture, type Vector3 } from 'three/webgpu';
import { attribute, vec3 } from 'three/tsl';
import { GEAR } from './harbour-gear.ts';
import { settlement, type Plan, type Plot } from '../../../../arctic-engine/built/houses.ts';
import { icebreaker } from './icebreaker.ts';
import { sprayIce } from './quays.ts';
import { chance, joined, Yard } from '../../../../arctic-engine/built/kit.ts';
import { lightUp, shining } from './lamp-bodies.ts';
import type { Thing } from './passage-plan.ts';
import { boat, trawler } from './vessels.ts';

export interface Objects {
  /** The same thing at many places. Each looks along +z and stands on the ground, or floats, at a height of 0. `height` is how high the ground lies. */
  place(thing: Thing, at: readonly Matrix4[], height: (x: number, z: number) => number): Object3D | Promise<Object3D>;
  /** Called for every picture, with the place of the camera and the height of the picture in pixels. */
  update?(eye: Vector3, tall: number): void;
}

/** At dusk somebody is at home nearly everywhere. */
const HOMES: Partial<Record<Thing, readonly Plan[]>> = {
  'house-red': [{ w: 7.4, d: 6, h: 2.9, rise: 3, off: -0.9, colour: 0x8a2620, porch: 'entry', room: 5, side: 4.9, lit: 0.8 }, { w: 7.6, d: 6, h: 2.9, rise: 2.9, off: -0.9, colour: 0x7c231c, porch: 'stoop', dormer: 'small', room: 5, side: 4.9, lit: 0.65, stone: 0x86847d }],
  'house-blue': [{ w: 7.2, d: 5.8, h: 2.8, rise: 2.8, off: -0.6, colour: 0x3a566a, porch: 'veranda', room: 4.9, side: 4.8, lit: 0.7, metal: true, roof: 0x42484a }],
  'house-yellow': [{ w: 7.2, d: 5.8, h: 2.8, rise: 2.8, off: -0.9, colour: 0xa87630, porch: 'stoop', dormer: 'pair', room: 4.9, side: 4.9, lit: 0.7, panes: 2 }],
  'house-large': [{ w: 15.2, d: 7.6, h: 5.2, rise: 3.4, off: -1.4, colour: 0x8a3a22, porch: 'entry', dormer: 'three', chimneys: 2, room: 9.4, side: 9, panes: 1, stone: 0x86847d, lit: 0.7 }],
  hut: [{ w: 4.6, d: 3.5, h: 2.35, rise: 1.6, off: -0.5, colour: 0x9a2c20, trim: 0xd6d4c8, porch: 'step', room: 3.3, side: 3, brick: false, metal: true, roof: 0x4a4e50, lit: 1 }, { w: 4.6, d: 3.5, h: 2.35, rise: 1.6, off: -0.5, colour: 0xb0641f, porch: 'step', room: 3.3, side: 3, brick: false, metal: true, roof: 0x4a4e50, lit: 1 }],
};
let panes: MeshStandardNodeMaterial | null = null;
/** The glass of the houses, whose warm paint says that a window is lit, with the light that it has when it is getting dark outside. */
function duskGlass() {
  if (panes) return panes;
  panes = new MeshStandardNodeMaterial({ roughness: 0.07 }); const c = attribute<'vec3'>('color', 'vec3'), on = c.r.sub(0.5).max(0).mul(2);
  panes.colorNode = vec3(c.mul(on.mul(0.9).oneMinus())); panes.emissiveNode = c.mul(on).mul(vec3(1.9, 1.75, 2.4)); return panes;
}

export const openObjects = (noise: Texture): Promise<Objects> => Promise.resolve({
  async place(thing, at, height) {
    const homes = HOMES[thing], root = new Group();
    if (homes) {
      const plots = at.map((m, n): Plot => ({ what: { ...homes[n % homes.length]!, mirrored: n % 4 > 1 }, x: m.elements[12]!, z: m.elements[14]!, turn: Math.atan2(m.elements[8]!, m.elements[10]!), n: n * 3 + thing.length })), all = joined(settlement(noise, plots, height).root);
      all.traverse((o) => { if (o instanceof Mesh && !o.castShadow) o.material = duskGlass(); }); return all;
    }
    if (thing === 'icebreaker') { const { kit, glow } = icebreaker(), yard = new Yard(400); yard.add(kit); await yard.build(noise, root, sprayIce(noise));
      // The sun stands so low that it lies in the ship from end to end: both its sides have to stop the light, or it comes out on the water beside the hull.
      root.traverse((o) => { if (o instanceof Mesh && o.castShadow) { o.material = o.material.clone(); o.material.shadowSide = DoubleSide; } });
      root.add(shining(glow)); return root;
    }
    const yard = new Yard(), glow = [];
    for (const [n, m] of at.entries()) {
      const { kit } = thing === 'supply-ship' ? trawler() : thing === 'rescue-boat' ? boat(1, 0xb9481c, 0x27506b, 'REDNING') : GEAR[thing as keyof typeof GEAR]!(n), windows = lightUp(kit, chance(n + 31), 0.75, 1.1);
      for (const g of windows) g.applyMatrix4(m); glow.push(...windows); yard.add(kit.move(m));
    }
    await yard.build(noise, root, sprayIce(noise)); if (glow.length) root.add(shining(glow)); return root;
  },
});
