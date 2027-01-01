/** The light of the sky on everything, as a picture that three.js can use for its materials. It is taken anew when the time of day has changed so much that it shows. */
import { Mesh, Scene, SphereGeometry, type Texture } from 'three';
import { PMREMGenerator, type CubeRenderTarget, type WebGPURenderer } from 'three/webgpu';
import type { LightState, Rgb } from './state.ts';
import { skyMaterial, type SkyOptions } from './sky.ts';

/** What the sky on things depends on. The clouds that close in are not in it: whoever uses it mixes `cover` in, see `NOW.closed`. */
const LOOK = ['horizon', 'glow', 'high', 'top', 'shine', 'dim', 'lit', 'below'] as const;
const change = (a: Rgb, b: Rgb) => Math.max(...a.map((v, n) => Math.abs(v - b[n]!) / Math.max(v, b[n]!, 0.02)));

export class SkyAround {
  private readonly scene = new Scene(); private readonly pmrem: PMREMGenerator; private readonly target: CubeRenderTarget; private readonly dome: Mesh;
  private had: LightState;
  /** `now`: the light that is on; see `useLight`. */
  constructor(renderer: WebGPURenderer, now: LightState, { night, volumetricClouds }: Pick<SkyOptions, 'night' | 'volumetricClouds'> = {}) {
    this.had = now; this.pmrem = new PMREMGenerator(renderer);
    const { material } = skyMaterial(renderer, { night, volumetricClouds });
    this.dome = new Mesh(new SphereGeometry(900, 40, 24), material); this.scene.add(this.dome); this.target = this.pmrem.fromScene(this.scene, 0, 1, 2000);
  }
  get texture(): Texture { return this.target.texture; }
  /** Call it after `useLight`, before anything of the picture is drawn. `step`: how much a colour may change first, as a share of it. */
  follow(now: LightState, step = 0.04) {
    const { had } = this; if (now === had || (now.sun.angleTo(had.sun) < step && LOOK.every((n) => change(now[n], had[n]) < step))) return;
    this.had = now; this.pmrem.fromScene(this.scene, 0, 1, 2000, { renderTarget: this.target });
  }
  dispose() { this.target.dispose(); this.pmrem.dispose(); this.dome.geometry.dispose(); (this.dome.material as { dispose(): void }).dispose(); }
}
