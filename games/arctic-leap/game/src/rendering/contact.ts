import { Vector2, Vector3, Vector4, type Object3D } from 'three';
import { clamp } from '../simulation/math';

/** Joints near the middle of what shades the snow, half the width and length of the shade in metres, how dark it is and up to which height. */
const PARTS = [
  { joint: 'fingers.L', size: [0.17, 0.20], depth: 0.6, reach: 0.16 },
  { joint: 'fingers.R', size: [0.17, 0.20], depth: 0.6, reach: 0.16 },
  { joint: 'toes.L', size: [0.16, 0.22], depth: 0.6, reach: 0.16 },
  { joint: 'toes.R', size: [0.16, 0.22], depth: 0.6, reach: 0.16 },
  // The body takes away part of the sky.
  { joint: 'belly', size: [0.42, 0.72], depth: 0.3, reach: 0.5 },
  // Only a chest that is laid on the snow, as in climbing out; `lies` is how high its joint then is.
  { joint: 'chest', size: [0.24, 0.34], depth: 0.5, reach: 0.14, lies: 0.1 },
] as const;

/** A paw stands this deep in the snow, in metres; and a height that no snow reaches. */
const DEEP = 0.018, NOWHERE = 100;

/** Review candidate: reuse the existing snow-compression height envelope, in
 * metres, for ambient contact visibility. This is not a measured penumbra. */
export const CONTACT_AO_HEIGHT = { inner: 0.06, outer: 0.14 } as const;

/** CPU witness of the TSL support-plane gate; no gameplay or physics input. */
export function contactAOHeightWeight(surfaceY: number, supportY: number): number {
  if (!Number.isFinite(surfaceY) || !Number.isFinite(supportY)) return 0;
  const { inner, outer } = CONTACT_AO_HEIGHT;
  const t = clamp((Math.abs(surfaceY - supportY) - inner) / (outer - inner), 0, 1);
  return 1 - t * t * (3 - 2 * t);
}

/** How dark the snow is under a part that is lifted by this height. */
export const shadeAt = (lift: number, depth: number, reach: number) => depth * clamp(1 - Math.max(lift, 0) / reach, 0, 1) ** 2;

/** `contactLight` is the light left on the snow, `contactRim` the slope of the snow that the paws have pushed up. */
export const CONTACT_GLSL = /* glsl */ `
uniform vec4 uContact[${PARTS.length}]; // place, half width, half length
uniform float uContactDepth[${PARTS.length}];
uniform vec2 uContactTurn; // sine and cosine of the heading
varying vec2 vContactAt, vSnowTurn;
float contactLight() {
  float light = 1.0;
  for (int i = 0; i < ${PARTS.length}; i++) {
    vec2 d = vContactAt - uContact[i].xy;
    d = vec2(d.x * uContactTurn.y - d.y * uContactTurn.x, d.x * uContactTurn.x + d.y * uContactTurn.y) / uContact[i].zw;
    light *= 1.0 - uContactDepth[i] * smoothstep(1.0, 0.2, length(d));
  }
  return light;
}
vec2 contactRim() {
  vec2 slope = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 d = vContactAt - uContact[i].xy;
    vec2 q = vec2(d.x * uContactTurn.y - d.y * uContactTurn.x, d.x * uContactTurn.x + d.y * uContactTurn.y) / uContact[i].zw;
    float r = length(q), off = (r - 0.72) / 0.17;
    slope -= normalize(d + 1e-5) * off * exp(-off * off) * uContactDepth[i] * 0.8;
  }
  return slope;
}
`;

/** Snow above a paw gives way: `contactYield(place, height)` is the height that is left. */
export const CONTACT_VERTEX_GLSL = /* glsl */ `
uniform vec4 uContact[${PARTS.length}];
uniform vec2 uContactTurn;
uniform float uContactSole[4];
float contactYield(vec2 place, float height) {
  float left = height;
  for (int i = 0; i < 4; i++) {
    vec2 d = place - uContact[i].xy;
    d = vec2(d.x * uContactTurn.y - d.y * uContactTurn.x, d.x * uContactTurn.x + d.y * uContactTurn.y) / uContact[i].zw;
    // Only what lies on top, not the underside of the ice.
    float near = smoothstep(1.7, 0.85, length(d)) * step(uContactSole[i] - 0.12, height);
    left = min(left, mix(height, min(height, uContactSole[i] + ${DEEP.toFixed(3)}), near));
  }
  return left;
}
`;

/** Where the bear touches the snow: the soft dark edge that the shadow of the sun is too coarse to show, and the snow pushed up around the paws. Used by the snow's own shading, so it follows every bump and costs no draw call. */
export interface PawContactDiagnostic {
  joint: string;
  supported: boolean;
  x: number | null;
  z: number | null;
  soleY: number | null;
  supportY: number | null;
  clearanceMetres: number | null;
  shade: number;
}

export class Contact {
  readonly uniforms = {
    uContact: { value: PARTS.map(({ size }) => new Vector4(0, 0, ...size)) },
    uContactDepth: { value: PARTS.map(() => 0) },
    uContactTurn: { value: new Vector2(0, 1) },
    uContactSole: { value: [NOWHERE, NOWHERE, NOWHERE, NOWHERE] },
  };
  /** Current supporting snow height for each part (including belly/chest).
   * Consumers must also use the corresponding depth; zero means inactive. */
  readonly supportHeights = PARTS.map(() => NOWHERE);
  private readonly parts: { joint: Object3D; rest: number }[] = [];
  private readonly at = new Vector3();

  constructor(bear: Object3D) {
    bear.updateMatrixWorld(true);
    for (const part of PARTS) {
      const { joint: name } = part;
      // The loader takes the dots out of the names of joints.
      const joint = bear.getObjectByName(name) ?? bear.getObjectByName(name.replace('.', ''));
      // A bear without these joints, such as the temporary one, has no shade.
      if (joint) this.parts.push({ joint, rest: 'lies' in part ? part.lies : bear.worldToLocal(joint.getWorldPosition(new Vector3())).y });
    }
    if (this.parts.length !== PARTS.length) this.parts.length = 0;
  }

  /** Read the actual last contact uniforms, with the same supplied snow-height
   * function. A rendering proxy, not a force/contact solver or measured mesh gap. */
  pawDiagnostics(top: number | null, higher: ((x: number, z: number) => number) | null): PawContactDiagnostic[] {
    if (this.parts.length !== PARTS.length) throw Error('Missing diagnostic paw contact joints');
    return PARTS.slice(0, 4).map(({ joint }, i) => {
      const sole = this.uniforms.uContactSole.value[i]!, shade = this.uniforms.uContactDepth.value[i]!;
      const { x, y: z } = this.uniforms.uContact.value[i]!;
      const supported = top !== null && sole !== NOWHERE;
      if (!supported) return { joint, supported, x: null, z: null, soleY: null, supportY: null, clearanceMetres: null, shade };
      const supportY = top! + (higher?.(x, z) ?? 0);
      if (![x, z, sole, shade, supportY].every(Number.isFinite)) throw Error('Nonfinite diagnostic paw contact');
      return { joint, supported, x, z, soleY: sole, supportY, clearanceMetres: sole - supportY, shade };
    });
  }

  /** `top` is the height of the ice under the bear, or null when there is none. `over` tells how far a part is over the ice, from 0 to 1, for a bear that is only partly on it. */
  update(bear: Object3D, top: number | null, higher?: ((x: number, z: number) => number) | null, over?: ((x: number, z: number) => number) | null) {
    const { uContact, uContactDepth, uContactTurn, uContactSole } = this.uniforms;
    this.supportHeights.fill(NOWHERE);
    if (top === null || !Number.isFinite(top) || !this.parts.length) { uContactDepth.value.fill(0); uContactSole.value.fill(NOWHERE); return; }
    bear.updateMatrixWorld(true);
    uContactTurn.value.set(Math.sin(bear.rotation.y), Math.cos(bear.rotation.y));
    this.parts.forEach(({ joint, rest }, i) => {
      joint.getWorldPosition(this.at);
      // Keep invalid coordinates out of the shader even when depth is zero:
      // multiplication by zero does not neutralize NaN.
      if (![this.at.x, this.at.y, this.at.z].every(Number.isFinite)) {
        uContact.value[i]!.x = 0;
        uContact.value[i]!.y = 0;
        if (i < 4) uContactSole.value[i] = NOWHERE;
        uContactDepth.value[i] = 0;
        return;
      }
      uContact.value[i]!.x = this.at.x;
      uContact.value[i]!.y = this.at.z;
      const rawShare = over ? over(this.at.x, this.at.z) : 1;
      const support = top + (higher?.(this.at.x, this.at.z) ?? 0);
      const sole = this.at.y - rest;
      const share = [rawShare, support, sole, this.at.x, this.at.z].every(Number.isFinite) ? clamp(rawShare, 0, 1) : 0;
      if (i < 4) uContactSole.value[i] = share > 0 ? sole : NOWHERE;
      if (share <= 0) { uContactDepth.value[i] = 0; return; }
      this.supportHeights[i] = support;
      uContactDepth.value[i] = share * shadeAt(sole - support, PARTS[i]!.depth, PARTS[i]!.reach);
    });
  }
}
