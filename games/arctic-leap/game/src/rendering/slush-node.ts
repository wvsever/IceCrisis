import { DoubleSide } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, cameraPosition, Fn, max, mix, positionWorld, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { horizonNode, whiteUnder } from './horizon-node';
import { DAYLIGHT, type LightProfile } from './light';
import { valueNoise2D as noise } from '../../../../../arctic-engine/tsl/value-noise.ts';

/** Metres from the ice that the ring around an iceberg reaches. */
export const BERG_FOOT = 6;

/** Where a near iceberg stands in the sea: its own ice shows blue through the water, a dark wet line where the two meet, a thin wash of foam,
 * and slush that has drifted together on some sides and is missing on others. Three noises, no texture. */
export function createSlushNodeMaterial(light: LightProfile = DAYLIGHT) {
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false });
  const time = uniform(0), lit = (r: number, g: number, b: number) => vec3(...whiteUnder(light, r, g, b));
  const foot = Fn(() => {
    const p = positionWorld.xz.add(vec2(400, 700)).toVar(), wash = time.mul(0.9).add(p.x.mul(0.35)).add(p.y.mul(0.27)).sin().mul(0.12);
    const off = attribute('aOut', 'float').clamp(0, 1).mul(BERG_FOOT).toVar();
    const broad = noise(p.mul(0.13)).toVar(), middle = noise(p.mul(0.62).add(time.mul(0.02))).toVar(), fine = noise(p.mul(2.3).sub(time.mul(0.05))).toVar();
    const reach = smoothstep(0.25, 0.75, broad).mul(5.6).add(0.12).toVar(), lies = off.add(wash).add(middle.sub(0.5).mul(2.2)).toVar();
    const slush = smoothstep(reach.mul(0.4), reach, lies).oneMinus().toVar();
    // Loose lumps with water between them, closer together near the ice.
    const lumps = smoothstep(0.50, 0.62, middle.mul(0.45).add(fine.mul(0.55)).add(slush.mul(0.20)).sub(off.mul(0.03)));
    const surf = off.sub(wash.max(0)).mul(-7).exp().mul(smoothstep(0.45, 0.70, fine.mul(0.6).add(middle.mul(0.4))));
    const foam = max(slush.mul(lumps).mul(0.8), surf.mul(0.75)).clamp(0, 1).toVar();
    const below = off.add(wash).mul(-0.75).exp().mul(broad.mul(0.5).add(0.35)).toVar(), line = off.mul(-2.6).exp().mul(0.85);
    const body = mix(lit(0.045, 0.27, 0.36), lit(0.010, 0.085, 0.14), line).toVar();
    const color = mix(body, lit(0.72, 0.82, 0.88).mul(fine.mul(0.3).add(0.78)), foam).toVar();
    const cover = max(max(below, line), foam).mul(smoothstep(0, 0.5, off.oneMinus().add(BERG_FOOT - 1)));
    const view = positionWorld.sub(cameraPosition).toVar(), haze = view.length().div(230).pow(1.6).negate().exp().oneMinus();
    return vec4(mix(color, horizonNode(view, light), haze), cover);
  })().toVar();
  material.colorNode = foot.rgb;
  material.opacityNode = foot.a;
  return { material, setTime(seconds: number) { time.value = seconds; } };
}
