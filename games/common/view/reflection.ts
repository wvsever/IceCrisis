/** The flat mirror of the engine for the sea of the games on foot: how it gets light back from the finished colours of their scene. */
import { Matrix3 } from 'three';
import { mat3, sRGBTransferEOTF } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { FlatMirror } from '../../../arctic-engine/water/flat-mirror.ts';
import { asPass, lightOf as leftOf } from '../../../arctic-engine/picture/film.ts';
import { exposure } from './finish.ts';

type Vec3 = Node<'vec3'>;
/** Things on this layer are not mirrored: what is too fine to be seen in broken water, or lies flat on the ice. Every camera of the game sees it. */
export const FINE = 1;
// The scene gives finished colours (see film.ts of Ice Race). Water needs the light again, so this goes the way of the film backwards.
const inverse = (...m: [number, number, number, number, number, number, number, number, number]) => { const e = new Matrix3().set(...m).invert().elements; return mat3(e[0], e[3], e[6], e[1], e[4], e[7], e[2], e[5], e[8]) as unknown as Node<'mat3'>; };
const INPUT = inverse(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777), OUTPUT = inverse(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602), EXPOSURE = 0.95;
export const lightOf = (shown: Vec3): Vec3 => asPass((pass) => {
  // For the last pass materials leave their light in a way that is simpler to read.
  if (pass) return leftOf(shown.clamp(0, 0.985) as unknown as Vec3).div(exposure).max(0) as unknown as Vec3;
  const y = OUTPUT.mul(sRGBTransferEOTF(shown.clamp(0, 0.985)) as unknown as Vec3).clamp(0, 0.985).toVar() as unknown as Vec3, a = y.mul(-0.983729).add(1).toVar(), b = y.mul(-0.432951).add(0.0245786).toVar(), c = y.mul(0.238081).add(0.000090537);
  return INPUT.mul(b.negate().add(b.mul(b).add(a.mul(c).mul(4)).sqrt()).div(a.mul(2))).mul(0.6 / EXPOSURE).div(exposure).max(0) as unknown as Vec3;
});
/** One is enough, as one scene is shown at a time. */
export const reflections = new FlatMirror({ light: lightOf });
