/** Glass with light behind it: the lamps of a course at dusk, and windows. The light that falls on other things is not made here. */
import { BufferAttribute, Group, Matrix4, Mesh, Vector3, type BufferGeometry, type Texture } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, exp, float, fract, length, max, mix, sin, smoothstep, varying, vec2 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GALV, Kit, lathe, rod, slab, tint, v, Yard, type Stuff } from '../../../../arctic-engine/built/kit.ts';
import type { Lamp } from './passage-plan.ts';

/** Light that leaves the glass, as a share of its colour. The colours are much brighter than paint, so they also show in the water: the mirror sees them under a dim sky. */
const SHARE = 0.25;
let glass: MeshStandardNodeMaterial | null = null;
/** Lit glass. `color` is the light behind it, zero where it is dark, and `pane` the place on the window from 0 to 1, with a number of its own in the third. */
export function litGlass() {
  if (glass) return glass;
  glass = new MeshStandardNodeMaterial({ color: 0x141c20, roughness: 0.09, metalness: 0.15 }); glass.name = 'lit glass';
  const light = varying(attribute<'vec3'>('color', 'vec3')), at = varying(attribute<'vec3'>('pane', 'vec3')).toVar(), own = fract(sin(at.z.mul(91.7)).mul(437.5)).toVar();
  // A lamp under the ceiling, furniture as darker shapes along the lower edge, and less light in the corners of the pane.
  const lamp = exp(length(vec2(at.x.sub(own.mul(0.5).add(0.25)), at.y.sub(0.86).mul(0.8))).mul(-4.5)), high = own.mul(0.2).add(0.2).add(sin(at.x.mul(own.mul(9).add(5)).add(own.mul(40))).mul(0.07));
  const room = mix(0.45, 1, smoothstep(high.sub(0.05), high.add(0.05), at.y)).mul(at.y.mul(0.35).add(0.65)).add(lamp.mul(1.5));
  glass.emissiveNode = light.mul(SHARE).mul(mix(room, float(1), max(at.z.negate(), 0).min(1))) as unknown as Node<'vec3'>; return glass;
}
/** Marks a part as lit glass. Corners of a window come in the order of `faces`; anything else shines evenly. */
export function lit(g: BufferGeometry, colour: number, bright: number, own = -1) {
  tint(g, colour); const c = g.attributes.color as BufferAttribute, n = c.count, pane = new Float32Array(n * 3), window = own >= 0 && n === 4;
  for (let k = 0; k < n; k++) { c.setXYZ(k, c.getX(k) * bright / SHARE, c.getY(k) * bright / SHARE, c.getZ(k) * bright / SHARE); pane.set(window ? [k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0, own] : [0.5, 0.5, -1], k * 3); }
  g.setAttribute('pane', new BufferAttribute(pane, 3)); return g;
}
/** Takes all glass out of a kit and puts light behind a part of it. */
export function lightUp(kit: Kit, random: () => number, share: number, bright: number, colour = 0xffb568) {
  const panes = kit.parts.get('glass') ?? []; kit.parts.delete('glass');
  return panes.map((g) => { const on = random() < share; return lit(g, on && random() < 0.16 ? 0xffe0b8 : colour, on ? bright * (0.65 + random() * 0.6) : 0.004, random() * 0.99 + 0.005); });
}
/** All lit glass of a thing in one call. It throws no shadow. */
export function shining(list: readonly BufferGeometry[]) { const o = new Mesh(mergeGeometries(list.map((g) => { for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'pane'].includes(name)) g.deleteAttribute(name); return g; }))!, litGlass()); o.name = 'lit glass'; return o; }

/** What the lamps of a list are made of. `ground` is how high the land is, for those on poles. */
export async function lampBodies(lamps: readonly Lamp[], noise: Texture, ground: (x: number, z: number) => number = () => 0) {
  const yard = new Yard(400), glow: BufferGeometry[] = [];
  for (const l of lamps) {
    if (l.kind === 'beacon') continue; // The lantern of the lighthouse is part of its tower.
    const kit = new Kit(), at = v(l.x, l.y, l.z), s = l.size, add = (stuff: Stuff, ...g: BufferGeometry[]) => kit.add(stuff, ...g);
    // How bright the glass itself looks has little to do with how far its light reaches.
    if (l.to) {
      const to = new Vector3(...l.to), side = v(0, 1, 0).cross(to).normalize(), turn = new Matrix4().makeBasis(side, to.clone().cross(side), to).setPosition(at), round = l.kind === 'search', put = (g: BufferGeometry) => g.applyMatrix4(turn), D = 0x2b3134;
      if (round) { add('paint', put(lathe([[0, -0.75], [s * 0.3, -0.72], [s * 0.5, -0.45], [s * 0.54, 0], [s * 0.5, 0.03], [s * 0.46, 0]], 20, D).rotateX(Math.PI / 2)), rod(0.07, at.clone().add(v(0, -1.1, 0)), at.clone().add(v(0, -s * 0.55, 0)), 0xb9bdba, 8), ...[-1, 1].map((k) => rod(0.035, at.clone().add(v(0, -s * 0.72, 0)), at.clone().addScaledVector(side, k * s * 0.6), GALV, 6))); glow.push(lit(put(rod(s * 0.47, v(0, 0, -0.03), v(0, 0, 0.005), 0, 24, s * 0.47, true)), l.colour, 9)); }
      else {
        if (!l.bare) add('paint', ...[slab(s, s * 0.74, s * 0.34, 0, 0, -s * 0.18, D), ...[-0.3, 0, 0.3].map((k) => slab(0.03, s * 0.66, s * 0.12, k * s, 0, -s * 0.4, D)), slab(s * 1.08, 0.03, s * 0.5, 0, s * 0.39, -s * 0.1, D)].map(put));
        glow.push(lit(put(slab(s * 0.88, s * 0.62, 0.012, 0, 0, 0.004, 0)), l.colour, 6));
      }
    } else {
      // A lantern: glass between a foot and a cap.
      add('paint', rod(s * 0.62, at.clone().add(v(0, -s * 0.72, 0)), at.clone().add(v(0, -s * 0.5, 0)), 0x2b3134, 10, s * 0.55, true), lathe([[s * 0.6, 0], [s * 0.6, s * 0.12], [0, s * 0.34]], 10, 0x2b3134, l.x, l.y + s * 0.5, l.z));
      glow.push(lit(rod(s * 0.42, at.clone().add(v(0, -s * 0.5, 0)), at.clone().add(v(0, s * 0.52, 0)), 0, 12, s * 0.42), l.colour, l.kind === 'marker' ? 5 : 6));
    }
    if (l.pole) {
      const y = ground(l.x, l.z), top = l.y - s * (l.to ? 0.75 : 0.7), foot = v(l.x, y - 0.7, l.z), tall = l.kind === 'flood';
      if (tall) {
        const back = l.to ? v(-l.to[0], 0, -l.to[2]).normalize().multiplyScalar(0.36) : v(0, 0, 0), up = v(l.x + back.x, top, l.z + back.z); foot.add(back);
        add('paint', rod(0.075, foot, up, 0xa9afae, 9, 0.05), rod(0.032, up, at.clone().add(v(back.x * 0.3, 0, back.z * 0.3)), 0xa9afae, 6), slab(0.34, 0.5, 0.22, foot.x, y + 1.25, foot.z, 0xb0641f)); add('timber', slab(1.3, 0.16, 0.22, foot.x, y + 0.02, foot.z, 0x74675a), slab(0.22, 0.16, 1.3, foot.x, y + 0.05, foot.z, 0x74675a));
        // Wires that keep it upright, and a drift at its foot.
        for (let k = 0; k < 3; k++) { const a = k * 2.094 + l.x, p = v(foot.x + Math.cos(a) * 2.4, 0, foot.z + Math.sin(a) * 2.4); p.y = ground(p.x, p.z) - 0.05; add('steel', rod(0.012, p, v(foot.x, y + (top - y) * 0.72, foot.z), 0x2b2f32, 4)); }
      } else {
        // A stake with bands that shine back, on three legs.
        add('paint', rod(0.05, foot, v(l.x, top + 0.05, l.z), 0xc8501e, 8)); for (const [h, c] of [[0.45, 0xe8e6dc], [0.75, 0xe8e6dc]] as const) add('paint', rod(0.056, v(l.x, top - h, l.z), v(l.x, top - h + 0.14, l.z), c, 8));
        for (let k = 0; k < 3; k++) { const a = k * 2.094 + l.z, p = v(l.x + Math.cos(a) * 0.55, 0, l.z + Math.sin(a) * 0.55); p.y = ground(p.x, p.z) - 0.1; add('paint', rod(0.026, p, v(l.x, y + 0.95, l.z), 0xc8501e, 5)); }
      }
      kit.snow(foot.x, y - 0.04, foot.z, 1.3, 1.1, 0.24, l.x);
    }
    yard.add(kit.root(9));
  }
  const root = new Group(); await yard.build(noise, root); if (glow.length) root.add(shining(glow)); return root;
}
