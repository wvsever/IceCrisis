import { BoxGeometry, Group, Matrix4, OctahedronGeometry, SphereGeometry, Vector3 } from 'three';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { frame, Spot } from './ship-outside-parts';
import { lip } from './ship-outside-ice';
import { rope } from './ship-outside-deck';
import type { Paint, Signs } from './ship-outside-paint';
import type { Stage } from './stage';

/** The foremast: a welded column and a working platform on a frame of beams. The level's boxes are the column (0.8 wide) and the plate (y 14.4 to 14.8). */
export function foremast(stage: Stage, paint: Paint, signs: Signs, b: Batch, trim: Batch) {
  const { white, steel, dark, yellow, grate, chain, snow, wire } = paint, drops = paint.drops!, x0 = 2.5, z0 = 3.5, z1 = 8.5, corners = [[-0.4, 5.6], [0.4, 5.6], [-0.4, 6.4], [0.4, 6.4]] as const;
  // Column: corner angles, seams where its plates meet, a stiffened foot that is bolted down.
  for (const [x, z] of corners) { const s = Math.sign(x), t = z < 6 ? -1 : 1; b.box(steel, [0.14, 5.3, 0.016], [x - s * 0.05, 11.7, z + t * 0.006]).box(steel, [0.016, 5.3, 0.14], [x + s * 0.006, 11.7, z - t * 0.05]); b.beam(steel, [x + s * 0.01, 9.05, z + t * 0.09], [x + s * 0.01, 9.55, z + t * 0.02], 0.02, 0.12); }
  for (const y of [10.4, 11.9, 13.3]) b.box(steel, [0.83, 0.07, 0.83], [0, y, 6]); b.box(steel, [1.12, 0.05, 1.12], [0, 9.025, 6]); for (const o of [-0.5, 0.5]) { trim.bolts(steel, [-0.5, 9.05, 6 + o], [0.5, 9.05, 6 + o], 6, [0, 1, 0], 0.032).bolts(steel, [o, 9.05, 5.7], [o, 9.05, 6.3], 4, [0, 1, 0], 0.032); }
  // Under the plate: main beams, joists, knees with gussets.
  for (const x of [-1.55, 1.55]) b.girder(steel, [x, 14.26, z0 + 0.1], [x, 14.26, z1 - 0.1], 0.28); for (let z = z0 + 0.35; z < z1; z += 0.86) b.girder(steel, [-x0 + 0.1, 14.32, z], [x0 - 0.1, 14.32, z], 0.15);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const p = (o: number, y: number): V3 => [dx * o, y, 6 + dz * o]; b.girder(steel, p(0.4, 12.6), p(dx ? 1.6 : 1.95, 14.15), 0.17); b.box(steel, dx ? [0.02, 0.5, 0.34] : [0.34, 0.5, 0.02], p(0.415, 12.62)); trim.bolts(steel, dx ? [dx * 0.425, 12.45, 5.88] : [-0.12, 12.45, 6 + dz * 0.425], dx ? [dx * 0.425, 12.45, 6.12] : [0.12, 12.45, 6 + dz * 0.425], 3, [dx, 0, dz], 0.022).bolts(steel, dx ? [dx * 0.425, 12.8, 5.88] : [-0.12, 12.8, 6 + dz * 0.425], dx ? [dx * 0.425, 12.8, 6.12] : [0.12, 12.8, 6 + dz * 0.425], 3, [dx, 0, dz], 0.022); }
  // Around it: a channel with a worn yellow edge, bolted at every joist.
  const edge = (a: V3, c: V3, o: V3) => { const at = (p: V3, k: number, y: number): V3 => [p[0] + o[0] * k, y, p[2] + o[2] * k]; b.beam(white, at(a, 0.02, 14.58), at(c, 0.02, 14.58), 0.03, 0.4); for (const y of [14.39, 14.775]) b.beam(y > 14.5 ? yellow : white, at(a, 0.05, y), at(c, 0.05, y), 0.1, 0.022); trim.bolts(steel, at(a, 0.035, 14.58), at(c, 0.035, 14.58), 9, o, 0.022); drops.hang(at(a, 0.08, 14.38), at(c, 0.08, 14.38), 0.75, 9); lip(b, snow, at(a, 0.075, 14.4), at(c, 0.075, 14.4), 0.07, 0.05, 0.3); };
  edge([-x0, 0, z0], [x0, 0, z0], [0, 0, -1]); edge([x0, 0, z1], [-x0, 0, z1], [0, 0, 1]); edge([-x0, 0, z1], [-x0, 0, z0], [-1, 0, 0]); edge([x0, 0, z0], [x0, 0, z1], [1, 0, 0]);
  // On top: gratings in panels, clipped down, with a patch of old snow. All lower than a paw is thick.
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { b.box(grate, [0.95, 0.024, 0.95], [-2 + i, 14.815, 4 + j]); for (const d of [-0.44, 0.44]) trim.box(steel, [0.06, 0.012, 0.03], [-2 + i + d, 14.832, 4 + j + d]); }
  for (let i = 0; i <= 5; i++) b.box(steel, [0.035, 0.03, 5], [-2.5 + i, 14.813, 6]).box(steel, [5, 0.03, 0.035], [0, 14.813, 3.5 + i]);
  // Services on the column: ladder, conduit, junction box, a small light.
  trim.ladder(steel, [0, 9.05, 6.4], 5.2, 0); const fore = new Spot(trim, paint, [0, 0, 5.6], Math.PI); for (const [x, r] of [[-0.28, 0.02], [-0.22, 0.014], [0.3, 0.026]] as const) { fore.rod(r > 0.018 ? dark : steel, [x, 9.05, 0.04], [x, 14.3, 0.04], r, 7); for (let y = 9.5; y < 14.3; y += 0.8) fore.box(steel, [r * 2 + 0.05, 0.03, 0.05], [x, y, 0.03]); }
  fore.box(steel, [0.32, 0.4, 0.1], [0, 10.9, 0.05]).put(steel, frame(0.26, 0.34, 0, 0.015, 0.02), [0, 10.9, 0.1]).rod(dark, [0.12, 10.9, 0.11], [0.12, 10.9, 0.13], 0.02, 8).put(signs.material, signs.words('FOREMAST', 0.12, 0.5, '#e8ece8', 150, '#1b3550'), [0, 11.25, 0.03]).put(signs.material, signs.words('440 V', 0.07, 0.2, '#15181a', 170, '#c9921d'), [0, 10.95, 0.117]); fore.rod(dark, [0, 10.7, 0.05], [-0.22, 9.2, 0.04], 0.012, 6);
  // Outrigger at a corner: radar reflector, wind vane and cups that turn, a fog bell below.
  const p: V3 = [-2.95, 0, 3.1]; b.beam(steel, [-2.45, 14.5, 3.6], [p[0], 14.5, p[2]], 0.07).beam(steel, [-2.2, 14.32, 3.9], [p[0], 14.05, p[2]], 0.05).rod(steel, [p[0], 13.7, p[2]], [p[0], 17.4, p[2]], 0.03, 10);
  const plates = new Matrix4().makeRotationY(0.4).setPosition(p[0], 15.9, p[2]), diamond = (turn: Matrix4) => b.put(steel, new BoxGeometry(0.42, 0.42, 0.006), plates.clone().multiply(turn).multiply(new Matrix4().makeRotationZ(Math.PI / 4))); diamond(new Matrix4()); diamond(new Matrix4().makeRotationY(Math.PI / 2)); diamond(new Matrix4().makeRotationX(Math.PI / 2)); b.put(chain, new OctahedronGeometry(0.05), plates);
  b.put(paint.redLight, new SphereGeometry(0.05, 10, 8), new Matrix4().makeTranslation(p[0], 17.45, p[2])); drops.hang([-2.5, 14.46, 3.55], [p[0], 14.46, p[2]], 0.4, 14);
  const cups = new Batch(1e4), own = paint.part(0x2b3033, true), O = 500, spin = new Group(); for (let k = 0; k < 3; k++) { const a = k * 2.094; cups.rod(own, [O, 0, O], [O + Math.cos(a) * 0.2, 0, O + Math.sin(a) * 0.2], 0.008, 5).put(own, new SphereGeometry(0.05, 10, 6, 0, Math.PI), new Matrix4().makeRotationY(-a).setPosition(O + Math.cos(a) * 0.22, 0, O + Math.sin(a) * 0.22)); }
  const mesh = cups.build(false); mesh.position.set(-O, 0, -O); spin.add(mesh); spin.position.set(p[0], 17, p[2] - 0.16); stage.scene.add(spin); b.rod(steel, [p[0], 16.9, p[2]], [p[0], 16.9, p[2] - 0.16], 0.012, 6).rod(steel, [p[0], 16.9, p[2] - 0.16], [p[0], 17, p[2] - 0.16], 0.012, 6); stage.each(({ seconds }) => { spin.rotation.y += seconds * (2.5 + 14 * Math.max(0, stage.game.blowing())); });
  rope(b, wire, [new Vector3(-2.45, 14.3, 3.6), new Vector3(-2, 13.9, 4.6), new Vector3(-1.2, 13.95, 5.3), new Vector3(-0.42, 13.4, 5.75)], 0.016); rope(b, wire, [new Vector3(2.3, 14.2, 8.3), new Vector3(1.7, 13.75, 7.6), new Vector3(0.9, 13.9, 6.9), new Vector3(0.44, 13.2, 6.3)], 0.014);
}
