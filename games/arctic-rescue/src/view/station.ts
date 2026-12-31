/** The rescue station: a few wooden houses at the foot of the hill, with what people need here. It is the way home, so its light and its mast show from far out on the ice. */
import { Group, InstancedBufferAttribute, Mesh, Vector3, type BufferGeometry, type Matrix4 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { attribute, cameraViewMatrix, exp, float, fract, length, max, min, mix, sin, smoothstep, vec3, vec4, viewportSize } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { haze } from '../../../../arctic-engine/client/finish.ts';
import { seaTime } from '../../../../arctic-engine/client/swell.ts';
import { SHORE } from '../../../../arctic-engine/built/gear.ts';
import { settlement, type Plan, type Plot } from '../../../../arctic-engine/built/houses.ts';
import { block, Kit, lathe, materials, rod, v, type Stuff } from '../../../../arctic-engine/built/kit.ts';
import { NOISE } from '../../../../arctic-engine/tsl/noise.ts';
import { cloud, inPoint, whole } from '../../../../arctic-engine/effects/particles.ts';
import { compact } from '../../../../arctic-engine/built/weathered.ts';
import { stood, type Pad } from './coast.ts';

const RED = 0x86281f, plan = (p: Partial<Plan>): Plan => ({ w: 6.4, d: 5, h: 2.6, rise: 2.6, colour: RED, porch: 'stoop', room: 6, side: 4.6, lit: 0.6, ...p });
/** Houses with their fronts to the ice: x, z, turn and form. */
const HOUSES: readonly (readonly [number, number, number, Plan])[] = [
  [-13, -56.5, 0.06, plan({ w: 9.4, d: 6, h: 3, rise: 3.1, porch: 'veranda', dormer: 'gable', chimneys: 2, side: 6, panes: 2, lit: 0.85 })],
  [-28, -59, 0.24, plan({ colour: 0xb1832f, gable: true, rise: 2.8, door: 0x33413a, lit: 0.5 })],
  [2.5, -61, -0.14, plan({ colour: 0x2f5878, porch: 'entry', dormer: 'small', panes: 3, lit: 0.7 })],
  [-37, -71, 0.3, plan({ w: 6, colour: 0x4b6650, metal: true, roof: 0x44494b, porch: 'step' })],
  [-41, -53.5, 0.42, plan({ w: 4.6, d: 3.6, h: 2.3, rise: 1.8, colour: RED, porch: 'step', brick: false, room: 4, side: 3.2 })],
];
const BOATS = [13.5, -50.5, 0.05] as const;
/** The rest: what, x, z, turn and number. */
const THINGS = [['mast', 24, -62, 0.5, 0], ['rack', -52, -58, 0.35, 0], ['skiff', -3.5, -46.8, 1.2, 0], ['skiff', 7.6, -45.8, 0.5, 1], ['crates', 9, -51.6, 0.4, 0], ['flag', -4.6, -51.5, 1.9, 0], ['snowmobile', -20.5, -49.8, 1.1, 0]] as const;
const LIGHT = [31, -47.5] as const, ROOM: Record<string, number> = { mast: 9, rack: 6.5, skiff: 2.4, crates: 2, flag: 0.8, snowmobile: 2.6 };
/** The ground that the station has levelled for itself. */
export const PADS: readonly Pad[] = [...HOUSES.map(([x, z, , p]): Pad => [x, z, Math.max(p.w, p.d) * 0.62]), [BOATS[0], BOATS[1], 3.5], ...THINGS.map(([thing, x, z]): Pad => [x, z, ROOM[thing]! * 0.8]), [...LIGHT, 1.6, 0.35]];
/** Whether a stone may lie here: not in a house, nor on the way to its door. */
export const free = (x: number, z: number, size: number) => PADS.every(([px, pz, r]) => Math.hypot(x - px, z - pz) > r + size + 0.6) && !(size > 0.7 && x > -44 && x < 30 && z > -68);

/** A light on the point: a white tower as high as two bears with a red band, a rail and a lantern. */
function beacon() {
  const kit = new Kit(), WHITE = 0xd8d6cc, DARK = 0x2c3134;
  kit.add('concrete', block(2.6, 1.6, 2.6, 0, -0.4, 0, 0x8d8c86, 0.08)); kit.add('paint', lathe([[0.95, 0], [0.78, 3.4], [0.78, 3.44]], 20, WHITE, 0, 0.4, 0), lathe([[0.885, 1.35], [0.845, 2.35]], 20, 0x9c2a22, 0, 0.4, 0), lathe([[0, 0], [1.15, 0], [1.15, 0.1], [0, 0.1]], 20, DARK, 0, 3.8, 0), lathe([[0.72, 0], [0.66, 0.1], [0.1, 0.62], [0.06, 0.8], [0, 0.8]], 16, 0x9c2a22, 0, 4.85, 0), block(0.7, 1.55, 0.1, 0, 1.2, 0.9, 0x2d4b3d, 0.02));
  for (let n = 0; n < 6; n++) { const a = (n / 6) * Math.PI * 2; kit.add('paint', rod(0.03, v(Math.cos(a) * 0.55, 3.9, Math.sin(a) * 0.55), v(Math.cos(a) * 0.55, 4.88, Math.sin(a) * 0.55), DARK, 5)); }
  kit.rail(Array.from({ length: 13 }, (_, n) => { const a = (n / 12) * Math.PI * 2; return v(Math.cos(a) * 1.06, 3.9, Math.sin(a) * 1.06); }), 0.75, DARK, 'paint', 0.6, 2); kit.snow(0, 1.18 - 0.78, 1.0, 1.6, 0.5, 0.1, 3);
  return kit.root(9);
}

export function station(height: (x: number, z: number) => number) {
  const root = new Group(), heaps = new Map<Stuff, BufferGeometry[]>(), look = materials(NOISE), lamp = v(LIGHT[0], height(...LIGHT) + 4.38, LIGHT[1]);
  const put = (kit: Kit, m: Matrix4) => { for (const [stuff, list] of kit.root(9).move(m).parts) { const kind = stuff === 'hull' ? 'paint' : stuff; heaps.set(kind, [...(heaps.get(kind) ?? []), ...list]); } };
  for (const [thing, x, z, turn, n] of THINGS) put(SHORE[thing](n), stood(x, height(x, z), z, turn)); put(beacon(), stood(LIGHT[0], height(...LIGHT), LIGHT[1], 0.2));
  // All that is made of one stuff is one thing to draw.
  for (const [stuff, list] of heaps) { const o = new Mesh(compact(mergeGeometries(list)!), look[stuff]); o.name = `station ${stuff}`; o.castShadow = stuff !== 'glass'; o.receiveShadow = true; root.add(o); }
  const plots: Plot[] = [...HOUSES.map(([x, z, turn, what], n): Plot => ({ what, x, z, turn, n })), { what: 'boathouse', x: BOATS[0], z: BOATS[1], turn: BOATS[2], n: 2 }], built = settlement(NOISE, plots, height); root.add(built.root);
  root.add(shine(lamp), smoke(built.smoke.filter((_, n) => n !== 1))); return root;
}

const seenAt = (p: Node<'vec3'>) => cameraViewMatrix.mul(vec4(p, 1)).toVar();
/** The lamp as the eye sees it from far away: a small bright spot, and in thick air a warm ring around it, which reaches further through a storm than the houses do. */
function shine(at: Vector3) {
  const view = seenAt(attribute<'vec3'>('lamp', 'vec3')), far = length(view.xyz), r = length(inPoint.sub(0.5)).mul(2).toVar(), core = exp(r.mul(r).mul(-34)), pulse = smoothstep(0.1, 0.95, sin(seaTime.mul(1.25)).mul(0.5).add(0.5)).mul(0.5).add(0.5), air = far.mul(haze).mul(0.3);
  const glow = cloud({ lamp: new InstancedBufferAttribute(new Float32Array(at.toArray()), 3) }, 4, { view, size: max(viewportSize.y.mul(0.06), viewportSize.y.mul(4.5).div(max(far, 1))), colour: mix(vec3(1, 0.5, 0.14), vec3(1, 0.96, 0.84), core), alpha: whole(pulse.mul(exp(air.mul(air).negate()))).mul(max(core, exp(r.mul(-3)).mul(smoothstep(0.002, 0.009, haze).mul(0.65).add(0.25))).mul(smoothstep(1, 0.6, r))) });
  glow.name = 'light'; return glow;
}
/** Smoke from the chimneys: puffs that go up with the wind and thin out. */
function smoke(from: readonly Vector3[]) {
  const MANY = 12, at = from.flatMap((p, n) => Array.from({ length: MANY }, (_, k) => [p, k / MANY + n * 0.13] as const)), chimney = attribute<'vec3'>('chimney', 'vec3'), phase = attribute<'float'>('phase', 'float'), t = fract(phase.add(seaTime.mul(0.07))).toVar();
  const view = seenAt(chimney.add(vec3(t.mul(t).mul(6).add(sin(t.mul(9).add(phase.mul(40))).mul(t).mul(0.3)), t.mul(6), t.mul(t).mul(2)))), far = length(view.xyz).mul(haze), r = length(inPoint.sub(0.5)).mul(2);
  const o = cloud({ chimney: new InstancedBufferAttribute(new Float32Array(at.flatMap(([p]) => p.toArray())), 3), phase: new InstancedBufferAttribute(new Float32Array(at.map(([, k]) => k)), 1) }, 3, { view, size: min(300, t.mul(3).add(0.6).mul(viewportSize.y).div(max(float(1), view.z.negate()))), colour: vec3(0.8, 0.83, 0.86), alpha: whole(smoothstep(0, 0.06, t).mul(t.oneMinus().mul(t.oneMinus())).mul(0.32).mul(exp(far.mul(far).negate()))).mul(smoothstep(1, 0, r)) });
  o.name = 'smoke'; return o;
}
