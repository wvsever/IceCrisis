import { Mesh, Vector3, type SphereGeometry } from 'three';
import type { Node, WebGPURenderer } from 'three/webgpu';
import { aurora } from '../../../../../arctic-engine/sky/aurora.ts';
import { useLight } from '../../../../../arctic-engine/sky/light.ts';
import { skyMaterial } from '../../../../../arctic-engine/sky/sky.ts';
import type { LightState, Rgb } from '../../../../../arctic-engine/sky/state.ts';
import { AURORA as VEIL, DAY, NIGHT } from '../../../../../arctic-engine/sky/states.ts';
import type { LightProfile, Radiance } from './light';
import { lowerSkyRadiance } from './webgpu-lighting';

const share = (c: Radiance, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
/** Of the glow around the sun, how much lies low over the horizon and how much wide around it. */
const LOW = 0.5, WIDE = 0.25;
/** Thin cloud hides the stars less than it catches the moon. */
const MOONLIT = 0.25;
/** The northern lights stand over the course, where the player looks, and so away from here. */
const BEHIND = new Vector3(0.25, 0, -1);
/** The lights of the engine are thin lines and not broad bands, so they have to be brighter to light up as much. */
const LINES = 2.6;

/** The sky of a light of this game, in the words of the engine. Its clouds are between `cloud` and `cloudAtSun`. */
export function stateOf(light: LightProfile): LightState {
  const { sky, night, sun, exposure } = light, base = night ? NIGHT : DAY, clouds = night ? MOONLIT : 1;
  return {
    ...base, sun: sun.direction.clone(), horizon: sky.horizon, high: sky.middle, top: sky.zenith, glow: share(sky.glow, LOW), shine: share(sky.glow, WIDE),
    dim: share(sky.cloud, clouds), lit: share(sky.cloudAtSun, clouds), glare: sky.discStrength > 0 ? sky.disc : [0, 0, 0], below: lowerSkyRadiance(light), exposure,
    // There is no dusk in this game: only stars and northern lights.
    night: { ...base.night, rose: [0, 0, 0], belt: [0, 0, 0], shade: sky.horizon, stars: night?.stars ?? 0, aurora: (night?.aurora ?? 0) * LINES },
  };
}

/** The engine's sky has open blue between its clouds. A thick, even deck and the plain grey of the inspection light are not in it. */
export const hasOpenSky = (light: LightProfile) => light.sky.discStrength > 0;

/** The northern lights of this sky in a direction of length 1, for the water that mirrors them; null by day. Shared with the sky, which moves them. */
export function northernLights(renderer: WebGPURenderer, light: LightProfile): ((direction: Node<'vec3'>) => Node<'vec3'>) | null {
  const { night } = light;
  return night ? (d) => aurora(renderer, BEHIND, VEIL).of(d).mul(night.aurora * LINES) : null;
}

/** The sky that one sees: that of the engine, in the light of this game. The light that it throws on things is made by `createNodeSkyLight`, and waves mirror a simpler one. */
export class GameSky {
  readonly mesh: Mesh;
  private readonly made;

  /** `dome` is the shape around the camera; what lies below it is left to the colour that the picture starts with. */
  constructor(private readonly renderer: WebGPURenderer, light: LightProfile, dome: SphereGeometry) {
    useLight(stateOf(light));
    this.made = skyMaterial(renderer, { shown: (color: Node<'vec3'>) => color, night: !!light.night, ...(light.night ? { aurora: { ...VEIL, from: BEHIND } } : {}) });
    this.mesh = new Mesh(dome, this.made.material);
    this.mesh.frustumCulled = false;
    // After the other solid objects, so that hidden sky costs nothing.
    this.mesh.renderOrder = 1;
  }

  /** Before anything of the picture is drawn. `time` in seconds of the game. */
  update(time: number) { this.made.time.value = time; this.made.veil?.update(this.renderer, time); }

  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.made.material.dispose(); }
}
