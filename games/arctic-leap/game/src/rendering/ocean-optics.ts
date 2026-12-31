import { Vector4 } from 'three';
import type { Node } from 'three/webgpu';
import { float, fwidth, mix, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { absorptionTransmission } from '../../../../../arctic-engine/tsl/optics.ts';
import { WATER_EXTINCTION } from './water-extinction';

/** Explicit approximation: one horizontal elliptical submerged ice section.
 * It is a visual input, not a measured mesh, terrain depth or collision shape.
 * The caller may update from an interpolated floe pose, or disable it entirely.
 */
export interface SubmergedIceSection {
  x: number; z: number; radiusX: number; radiusZ: number;
  yaw: number; depth: number; strength: number;
}

export const WATER_IOR = 1.333;
const MAX_DEPTH = 12;
const MIN_DOWNWARD = 0.05;
const MAX_VIEW_PATH = MAX_DEPTH * 4;
const PATH_FADE_START = MAX_VIEW_PATH * 0.75;
const DEPTH_FADE_END = 0.05;

// Initial artistic edge-softness estimate in metres, not measured ice geometry.
// Limit the normalized footprint so an unresolved ellipse cannot bleed broadly.
const ICE_EDGE_FEATHER = 0.08;
const MIN_EDGE_WIDTH = 0.005;
const MAX_EDGE_WIDTH = 0.25;

/** CPU witness of the filtered ellipse mask. The footprint is the sum of
 * absolute screen-space derivatives of normalized radius, per pixel.
 * Inputs are ellipse-local coordinates in metres and positive semiaxes.
 */
export function submergedIceEdgeMask(x: number, z: number, radiusX: number, radiusZ: number, footprint: number) {
  const nx = x / radiusX, nz = z / radiusZ;
  const radius = Math.hypot(nx, nz);
  // Gradient magnitude converts a metric edge width to normalized radius.
  const gradient = Math.hypot(nx / radiusX, nz / radiusZ) / Math.max(radius, 0.0001);
  const width = Math.min(MAX_EDGE_WIDTH, Math.max(MIN_EDGE_WIDTH,
    ICE_EDGE_FEATHER * gradient, 0.5 * Math.max(0, footprint)));
  return 1 - smoothUnit(1 - width, 1 + width, radius);
}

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
      const normalized = local.div(shape.zw).toVar();
      const radius = normalized.length().toVar();
      // Scale the near edge in metres rather than a fixed percentage of
      // floe size. Widen it only when the projected footprint requires it.
      // Derivatives are evaluated unconditionally in the fragment stage.
      const gradient = normalized.div(shape.zw).length().div(radius.max(0.0001));
      const width = gradient.mul(ICE_EDGE_FEATHER).max(fwidth(radius).mul(0.5))
        .clamp(MIN_EDGE_WIDTH, MAX_EDGE_WIDTH).toVar();
      const mask = smoothstep(float(1).sub(width), float(1).add(width), radius).oneMinus().mul(pose.w)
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
