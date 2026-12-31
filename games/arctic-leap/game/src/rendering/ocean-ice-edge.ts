import { DataTexture, LinearFilter, RGBAFormat, UnsignedByteType, Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import { float, mix, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { FLOE_MODELS as MODELS, ICE_EDGE, type FloeModel } from '../simulation/shapes';
import { valueNoise2D } from '../../../../../arctic-engine/tsl/value-noise.ts';
import { DAYLIGHT, type LightProfile } from './light';
import type { QualityName } from './quality';

/** Measured cosmetic waterline, not a collision outline. Pose is supplied
 * at presentation time. Strength controls only surface froth/slush.
 */
export interface OceanIceEdge {
  model: FloeModel;
  x: number; z: number; yaw: number; strength: number;
}
export const ICE_EDGE_SLOTS: Readonly<Record<QualityName, number>> = { low: 1, medium: 2, high: 3 };
const SAMPLES = 32, WIDTH = SAMPLES + 1, RANGE = 4;
const encode = (radius: number) => Math.round(radius / RANGE * 255);
const decode = (byte: number) => byte * RANGE / 255;

/** Duplicate the first texel at the seam. Unorm8 radius error <= 8 mm.
 * One row for each model shares the texture without filtering across model boundaries.
 */
export function iceEdgeProfileBytes() {
  const data = new Uint8Array(WIDTH * MODELS.length * 4);
  MODELS.forEach((model, row) => {
    for (let i = 0; i < WIDTH; i++) {
      const o = 4 * (row * WIDTH + i);
      data[o] = encode(ICE_EDGE[model][i % SAMPLES]!);
      data[o + 3] = 255;
    }
  });
  return data;
}

export function iceEdgeRadiusAt(model: FloeModel, angle: number) {
  const t = ((angle / (2 * Math.PI) * SAMPLES) % SAMPLES + SAMPLES) % SAMPLES;
  const i = Math.floor(t), f = t - i;
  const a = decode(encode(ICE_EDGE[model][i]!));
  const b = decode(encode(ICE_EDGE[model][(i + 1) % SAMPLES]!));
  return a + (b - a) * f;
}

export function iceEdgeDistanceAt(edge: OceanIceEdge, x: number, z: number) {
  const dx = x - edge.x, dz = z - edge.z, c = Math.cos(edge.yaw), s = Math.sin(edge.yaw);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.hypot(lx, lz) - iceEdgeRadiusAt(edge.model, Math.atan2(lz, lx));
}

function valid(e: OceanIceEdge) {
  return MODELS.includes(e.model) && [e.x, e.z, e.yaw, e.strength].every(Number.isFinite)
    && e.strength >= 0 && e.strength <= 1;
}

/** Bounded surface-only waterline shading. No particles, displacement,
 * render passes, collision queries or per-frame texture uploads.
 * Caller chooses nearby floes and supplies interpolated visual poses.
 */
export function createOceanIceEdges(quality: QualityName, light: LightProfile = DAYLIGHT) {
  const profile = new DataTexture(iceEdgeProfileBytes(), WIDTH, MODELS.length, RGBAFormat, UnsignedByteType);
  profile.minFilter = profile.magFilter = LinearFilter;
  profile.generateMipmaps = false;
  profile.needsUpdate = true;
  const slots = Array.from({ length: ICE_EDGE_SLOTS[quality] }, () => ({
    transform: uniform(new Vector4(0, 0, 1, 0)), // centre x,z, cosine,sine
    state: uniform(new Vector4(0.25, 0, 0, 0)), // profile row, strength
  }));
  let disposed = false;
  return {
    capacity: slots.length,
    setEdges(edges: readonly OceanIceEdge[]) {
      if (disposed || edges.length > slots.length || !edges.every(valid)) throw new Error('Invalid ocean ice-edge update');
      slots.forEach((slot, i) => {
        const e = edges[i];
        if (!e) { slot.state.value.y = 0; return; }
        slot.transform.value.set(e.x, e.z, Math.cos(e.yaw), Math.sin(e.yaw));
        slot.state.value.set((MODELS.indexOf(e.model) + 0.5) / MODELS.length, e.strength, 0, 0);
      });
    },
    shade(world: Node<'vec3'>, time: Node<'float'>, distance: Node<'float'>, water: Node<'vec3'>) {
      let foam: Node<'float'> = float(0), slush: Node<'float'> = float(0);
      const lod = smoothstep(25, 55, distance).oneMinus();
      for (const { transform, state } of slots) {
        const delta = world.xz.sub(transform.xy);
        const local = vec2(delta.x.mul(transform.z).sub(delta.y.mul(transform.w)),
          delta.x.mul(transform.w).add(delta.y.mul(transform.z))).toVar();
        const length = local.length().toVar();
        // acos plus hemisphere selection avoids a discontinuity at the
        // wrapped seam, and is finite even at the exact floe centre.
        const half = local.x.div(length.max(0.0001)).clamp(-1, 1).acos();
        const angle = mix(float(2 * Math.PI).sub(half), half, step(0, local.y));
        const u = angle.mul(SAMPLES / (2 * Math.PI)).add(0.5).div(WIDTH);
        const radius = texture(profile, vec2(u, state.x)).r.mul(RANGE);
        const edge = length.sub(radius).toVar();
        // Use local coordinates: the broken slush moves with the floe;
        // oscillating thin wash follows deterministic presentation time.
        const pattern = valueNoise2D(local.mul(3.1)).toVar();
        const pulse = local.dot(vec2(1.7, 2.3)).sub(time.mul(2.2)).sin().mul(0.065);
        const outward = smoothstep(-0.10, 0.02, edge);
        const band = outward.mul(smoothstep(0.05, 0.38, edge.sub(pulse)).oneMinus());
        const broken = smoothstep(0.28, 0.78, pattern);
        const shore = band.mul(mix(float(0.38), float(0.95), broken)).mul(state.y).mul(lod);
        const loose = outward.mul(smoothstep(0.20, 0.85, edge).oneMinus())
          .mul(smoothstep(0.58, 0.92, pattern)).mul(state.y).mul(lod);
        foam = foam.max(shore);
        slush = slush.max(loose);
      }
      // Radiance derived from the current environment, not emissive white.
      const ambient = vec3(...light.sky.horizon);
      const frost = mix(ambient.mul(0.38), ambient.mul(0.82), slush);
      return mix(mix(water, frost, slush.mul(0.34)), ambient.mul(0.94), foam.mul(0.78));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      profile.dispose();
    },
  };
}
