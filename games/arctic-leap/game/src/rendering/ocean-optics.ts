import { Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import { float, mix, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { absorptionTransmission } from './shaders/optics';

/** Explicit approximation: one horizontal elliptical submerged ice section.
 * It is a visual input, not a measured mesh, terrain depth or collision shape.
 * The caller may update from an interpolated floe pose, or disable it entirely.
 */
export interface SubmergedIceSection {
  x: number; z: number; radiusX: number; radiusZ: number;
  yaw: number; depth: number; strength: number;
}

export const WATER_IOR = 1.333;
export const WATER_EXTINCTION = [0.85, 0.26, 0.12] as const;
const MAX_DEPTH = 12;
const MIN_DOWNWARD = 0.05;
const MAX_VIEW_PATH = MAX_DEPTH * 4;
const PATH_FADE_START = MAX_VIEW_PATH * 0.75;
const DEPTH_FADE_END = 0.05;

function smoothUnit(edge0: number, edge1: number, value: number) {
  const x = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return x * x * (3 - 2 * x);
}

/** CPU witness for the bounded proxy intersection and two-leg absorption.
 * Incident illumination is approximated as vertical diffuse light, not a
 * traced sun ray. Visibility excludes emergent or unreachable sections.
 */
export function submergedIcePath(surfaceY: number, depth: number, rayY: number) {
  const separation = surfaceY + depth;
  const downward = -rayY;
  const raw = Math.max(0, separation) / Math.max(MIN_DOWNWARD, downward);
  const viewPath = Math.min(MAX_VIEW_PATH, raw);
  const visibility = smoothUnit(0, DEPTH_FADE_END, separation) *
    smoothUnit(MIN_DOWNWARD, 0.10, downward) *
    (1 - smoothUnit(PATH_FADE_START, MAX_VIEW_PATH, raw));
  return { viewPath, opticalPath: viewPath + Math.max(0, separation), visibility };
}

/** Reference air-to-water refracted ray, for normalized vectors and upward normal. */
export function refractedWaterRay(view: readonly [number, number, number], normal: readonly [number, number, number]) {
  const eta = 1 / WATER_IOR;
  const facing = Math.max(0, Math.min(1, view[0] * normal[0] + view[1] * normal[1] + view[2] * normal[2]));
  const k = Math.sqrt(Math.max(0, 1 - eta * eta * (1 - facing * facing)));
  return view.map((v, i) => -eta * v + (eta * facing - k) * normal[i]!) as [number, number, number];
}

export function iceTransmissionAt(path: number) {
  return WATER_EXTINCTION.map(c => Math.exp(-c * Math.max(0, path)));
}

function valid(section: SubmergedIceSection) {
  return Object.values(section).every(Number.isFinite) && section.radiusX > 0 && section.radiusZ > 0 &&
    section.depth >= 0.15 && section.depth <= MAX_DEPTH && section.strength >= 0 && section.strength <= 1;
}

/** Owns only two uniform vectors; no texture, extra scene pass or geometry.
 * Ray/plane intersection at explicit depth; edge mask fades outside the ellipse.
 * A later real scene color/depth pass may replace this bounded proxy.
 */
export function createSubmergedIceOptics() {
  const shape = uniform(new Vector4(0, 0, 1, 1));
  const pose = uniform(new Vector4(1, 0, 0.5, 0));
  return {
    setSection(section: SubmergedIceSection | null) {
      if (!section) { pose.value.w = 0; return; }
      if (!valid(section)) throw new Error('Invalid submerged ice section');
      shape.value.set(section.x, section.z, section.radiusX, section.radiusZ);
      pose.value.set(Math.cos(section.yaw), Math.sin(section.yaw), section.depth, section.strength);
    },
    shade(world: Node<'vec3'>, view: Node<'vec3'>, normal: Node<'vec3'>, body: Node<'vec3'>) {
      const eta = 1 / WATER_IOR;
      const facing = normal.dot(view).clamp(0, 1).toVar();
      const k = float(1).sub(float(1).sub(facing.mul(facing)).mul(eta * eta)).max(0).sqrt();
      const ray = view.mul(-eta).add(normal.mul(facing.mul(eta).sub(k))).toVar();
      // The proxy lies at a fixed world-space depth below simulation water.
      const separation = world.y.add(pose.z).toVar();
      const downward = ray.y.negate().toVar();
      const rawPath = separation.max(0).div(downward.max(MIN_DOWNWARD)).toVar();
      const path = rawPath.min(MAX_VIEW_PATH).toVar();
      const hit = world.xz.add(ray.xz.mul(path)).sub(shape.xy).toVar();
      const local = vec2(hit.x.mul(pose.x).sub(hit.y.mul(pose.y)),
        hit.x.mul(pose.y).add(hit.y.mul(pose.x)));
      const radius = local.div(shape.zw).length();
      const mask = smoothstep(0.78, 1.05, radius).oneMinus().mul(pose.w)
        .mul(smoothstep(0, DEPTH_FADE_END, separation))
        .mul(smoothstep(MIN_DOWNWARD, 0.10, downward))
        .mul(smoothstep(PATH_FADE_START, MAX_VIEW_PATH, rawPath).oneMinus());
      // Extinguish both the incident diffuse light (vertical approximation)
      // and the outgoing refracted ray. Never sample a clamped, false hit.
      const transmission = absorptionTransmission(vec3(...WATER_EXTINCTION), path.add(separation.max(0)));
      // Linear-radiance ice, attenuated by absorption plus water in-scattering.
      const ice = vec3(0.44, 0.69, 0.78).mul(transmission)
        .add(body.mul(vec3(1, 1, 1).sub(transmission)));
      return mix(body, ice, mask);
    },
  };
}
