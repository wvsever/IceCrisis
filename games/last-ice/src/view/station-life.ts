import { DoubleSide, Float32BufferAttribute, Mesh, PlaneGeometry, CylinderGeometry, Sphere, type BufferGeometry } from 'three';
import type { V3 } from '../sim/solid';
import { Solid } from './solid';
import { PAINT, type Kit } from './station-steel';

const P = PAINT;
/** Cloth is dyed in stripes at its points; the wind moves its points. */
function cloth(kit: Kit, g: BufferGeometry, m: Solid, at: V3, bend: (rest: Float32Array, out: Float32Array, time: number, wind: number) => void) {
  const mesh = new Mesh(g, m), rest = new Float32Array(g.attributes.position!.array), moved = g.attributes.position!; mesh.position.set(...at); mesh.castShadow = mesh.receiveShadow = mesh.userData.alive = true; g.computeBoundingBox(); g.boundingBox!.expandByScalar(2); g.boundingSphere = g.boundingBox!.getBoundingSphere(new Sphere()); kit.stage.scene.add(mesh); let time = at[0];
  kit.stage.each(({ seconds, eye }) => { time += seconds * (0.3 + 0.7 * kit.wind.value); if (Math.abs(eye.z - at[2]) > 60) return; bend(rest, moved.array as Float32Array, time, kit.wind.value); moved.needsUpdate = true; g.computeVertexNormals(); });
}
/** An orange and white windsock on a pole. It fills while the wind blows and hangs when it drops. */
export function windsock(kit: Kit, foot: V3, high: number) {
  const { solid, fine } = kit, top: V3 = [foot[0], foot[1] + high, foot[2]], long = 1.9; solid.rod(P.zinc.under(1), foot, top, 0.032, 10, 0.024); fine.rod(P.zinc, [foot[0], top[1] - 0.42, foot[2]], [foot[0], top[1] + 0.04, foot[2]], 0.04, 10).box(P.red.light(0.5), [0.07, 0.07, 0.07], [foot[0], top[1] + 0.08, foot[2]]);
  const g = new CylinderGeometry(0.24, 0.13, long, 18, 20, true).translate(0, -long / 2, 0), n = g.attributes.position!.count, color: number[] = []; for (let k = 0; k < n; k++) { const t = -g.attributes.position!.getY(k) / long; color.push(...(Math.floor(t * 4.999) % 2 ? [0.58, 0.6, 0.6] : [0.62, 0.17, 0.035])); } g.setAttribute('color', new Float32BufferAttribute(color, 3));
  cloth(kit, g, new Solid({ vertexColors: true, side: DoubleSide, roughness: 0.92 }), [top[0], top[1] - 0.18, top[2]], (rest, out, time, wind) => {
    for (let k = 0; k < rest.length; k += 3) {
      const t = -rest[k + 1]! / long, x = rest[k]!, z = rest[k + 2]!, lift = wind * (1.12 + 0.12 * Math.sin(time * 1.1)), angle = lift * (0.72 + 0.28 * t) - t * 0.25 * (1.2 - wind) + Math.sin(time * 6 - t * 5) * 0.09 * t * wind, sway = Math.sin(time * 2.2 - t * 2.4) * 0.2 * t * (0.2 + wind), c = Math.cos(angle), s = Math.sin(angle), r = 1 + Math.sin(time * 11 - t * 14 + x * 9) * 0.06 * t - (1 - wind) * 0.35 * t;
      // It points where the wind goes, away from the drifts' windward side.
      const along = t * long, u = x * r, a = 0.15 + s * along + u * c, y = -c * along + u * s; out[k] = a * 0.8 - (z * r + sway * long) * 0.6; out[k + 1] = y; out[k + 2] = a * 0.6 + (z * r + sway * long) * 0.8;
    }
  });
}
/** The company's flag, frayed at its end. */
export function flag(kit: Kit, foot: V3, high: number) {
  const { solid, fine } = kit, top = foot[1] + high, wide = 1.7, tall = 0.95; solid.rod(P.zinc.under(1), foot, [foot[0], top, foot[2]], 0.03, 10, 0.022); fine.rod(P.brass, [foot[0], top, foot[2]], [foot[0], top + 0.05, foot[2]], 0.04, 10).rod(P.rubber, [foot[0] + 0.035, foot[1] + 0.3, foot[2]], [foot[0] + 0.03, top, foot[2]], 0.005, 4);
  const g = new PlaneGeometry(wide, tall, 26, 20).translate(wide / 2, -tall / 2, 0), p = g.attributes.position!; const tint: number[] = []; for (let k = 0; k < p.count; k++) { const x = p.getX(k) / wide; if (x > 0.9) p.setX(k, wide * (x - 0.06 * Math.abs(Math.sin(p.getY(k) * 21)) * (x - 0.9) * 10)); const y = -p.getY(k) / tall; tint.push(...(y > 0.35 && y < 0.65 ? [0.6, 0.62, 0.62] : y >= 0.65 && y < 0.75 ? [0.55, 0.14, 0.03] : [0.025, 0.07, 0.13])); } g.setAttribute('color', new Float32BufferAttribute(tint, 3));
  cloth(kit, g, new Solid({ vertexColors: true, side: DoubleSide, roughness: 0.95 }), [foot[0], top - 0.03, foot[2]], (rest, out, time, wind) => {
    for (let k = 0; k < rest.length; k += 3) { const x = rest[k]!, y = rest[k + 1]!, t = x / wide, slack = 1 - wind, w = Math.sin(t * 9 - time * 7 + y * 1.4) * 0.13 * t * wind + Math.sin(t * 15 - time * 11) * 0.03 * t * wind + Math.sin(t * 14) * 0.09 * slack * t, fall = t * t * (0.18 + 0.95 * slack) + 0.04 * Math.sin(time * 3 + t * 4) * t, reach = x * (0.95 - 0.72 * slack * t ** 0.3); out[k] = reach * 0.8 - w * 0.6; out[k + 1] = y - fall; out[k + 2] = reach * 0.6 + w * 0.8; }
  });
}
export const life = (kit: Kit) => { if (!kit.stage.first) return; windsock(kit, [13.04, 7.4, 45.94], 3.5); flag(kit, [18.96, 7.4, 72.06], 3.9); kit.solid.box(P.steel, [0.12, 0.3, 0.1], [13.04, 7.25, 45.95]).box(P.steel, [0.12, 0.3, 0.1], [18.96, 7.25, 72.05]); };
