import { MeshStandardMaterial, Vector2, Vector3, Vector4, type Material, type Mesh, type Object3D } from 'three';
import { clamp } from '../simulation/math';
import { SUN_GLSL } from './sky';

/** Joints near the middle of what shades the snow, half the width and length of the shade in metres, how dark it is and up to which height. */
const PARTS = [
  { joint: 'fingers.L', size: [0.17, 0.20], depth: 0.6, reach: 0.16 },
  { joint: 'fingers.R', size: [0.17, 0.20], depth: 0.6, reach: 0.16 },
  { joint: 'toes.L', size: [0.16, 0.22], depth: 0.6, reach: 0.16 },
  { joint: 'toes.R', size: [0.16, 0.22], depth: 0.6, reach: 0.16 },
  // The body takes away part of the sky.
  { joint: 'belly', size: [0.42, 0.72], depth: 0.3, reach: 0.5 },
] as const;

/** How dark the snow is under a part that is lifted by this height. */
export const shadeAt = (lift: number, depth: number, reach: number) => depth * clamp(1 - Math.max(lift, 0) / reach, 0, 1) ** 2;

const PARS = /* glsl */ `
${SUN_GLSL}
uniform vec4 uContact[${PARTS.length}]; // place, half width, half length
uniform float uContactDepth[${PARTS.length}];
uniform vec2 uContactTurn; // sine and cosine of the heading
varying vec2 vContactAt;
float contactLight() {
  float light = 1.0;
  for (int i = 0; i < ${PARTS.length}; i++) {
    vec2 d = vContactAt - uContact[i].xy;
    d = vec2(d.x * uContactTurn.y - d.y * uContactTurn.x, d.x * uContactTurn.x + d.y * uContactTurn.y) / uContact[i].zw;
    light *= 1.0 - uContactDepth[i] * smoothstep(1.0, 0.2, length(d));
  }
  return light;
}
`;

function replace(source: string, find: string, by: string): string {
  if (!source.includes(find)) throw new Error(`Contact: the shader has no ${find}`);
  return source.replace(find, by);
}

/** The soft dark edge where paws press into the snow, which the shadow of the sun is too coarse to show. Also the light that comes through the edges of the ice. Part of the snow's own shading, so it follows every bump and costs no draw call. */
export class Contact {
  readonly uniforms = {
    uContact: { value: PARTS.map(({ size }) => new Vector4(0, 0, ...size)) },
    uContactDepth: { value: PARTS.map(() => 0) },
    uContactTurn: { value: new Vector2(0, 1) },
  };
  private readonly parts: { joint: Object3D; rest: number }[] = [];
  private readonly at = new Vector3();

  constructor(bear: Object3D, ground: readonly Object3D[]) {
    bear.updateMatrixWorld(true);
    for (const { joint: name } of PARTS) {
      // The loader takes the dots out of the names of joints.
      const joint = bear.getObjectByName(name) ?? bear.getObjectByName(name.replace('.', ''));
      // A bear without these joints, such as the temporary one, has no shade.
      if (joint) this.parts.push({ joint, rest: bear.worldToLocal(joint.getWorldPosition(new Vector3())).y });
    }
    if (this.parts.length !== PARTS.length) { this.parts.length = 0; return; }
    const done = new Set<Material>();
    for (const model of ground) model.traverse((o) => {
      for (const material of [(o as Mesh).material ?? []].flat()) {
        if (!(material instanceof MeshStandardMaterial) || done.has(material)) continue;
        done.add(material);
        this.darken(material);
      }
    });
  }

  private darken(material: MeshStandardMaterial) {
    material.customProgramCacheKey = () => 'contact';
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = replace(replace(shader.vertexShader, '#include <common>', '#include <common>\nvarying vec2 vContactAt;'),
        '#include <project_vertex>', '#include <project_vertex>\nvContactAt = (modelMatrix * vec4(transformed, 1.0)).xz;');
      shader.fragmentShader = replace(replace(shader.fragmentShader, '#include <common>', `#include <common>\n${PARS}`),
        '#include <aomap_fragment>', `#include <aomap_fragment>
  // What light is left has come through the snow, so it is blue.
  vec3 contact = pow(vec3(contactLight()), vec3(1.25, 1.0, 0.8));
  reflectedLight.directDiffuse *= contact;
  reflectedLight.indirectDiffuse *= contact;
  // Light from the sun that has come through the ice shows on steep faces turned away from it, most where one looks towards the sun.
  vec3 iceNormal = inverseTransformDirection(normal, viewMatrix), iceView = inverseTransformDirection(-geometryViewDir, viewMatrix);
  float through = smoothstep(0.75, 0.2, abs(iceNormal.y)) * smoothstep(-0.2, 0.8, -dot(iceNormal, SUN));
  reflectedLight.directDiffuse += through * (0.45 + 0.55 * max(dot(iceView, SUN), 0.0)) * vec3(0.05, 0.30, 0.40);`);
    };
  }

  /** `top` is the height of the ice under the bear, or null when there is none. */
  update(bear: Object3D, top: number | null) {
    const { uContact, uContactDepth, uContactTurn } = this.uniforms;
    if (top === null || !this.parts.length) { uContactDepth.value.fill(0); return; }
    bear.updateMatrixWorld(true);
    uContactTurn.value.set(Math.sin(bear.rotation.y), Math.cos(bear.rotation.y));
    this.parts.forEach(({ joint, rest }, i) => {
      joint.getWorldPosition(this.at);
      uContact.value[i]!.x = this.at.x;
      uContact.value[i]!.y = this.at.z;
      uContactDepth.value[i] = shadeAt(this.at.y - rest - top, PARTS[i]!.depth, PARTS[i]!.reach);
    });
  }
}
