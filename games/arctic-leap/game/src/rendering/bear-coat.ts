import { type Camera, Color, type Group, MeshStandardMaterial, type Mesh, type Object3D, type PerspectiveCamera } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { FINE } from '../../../../../arctic-engine/contracts/layers.ts';
import { Coat, coatReady, SIMULATED, weather } from '../../../../../arctic-engine/creatures/coat.ts';
import type { Weathering } from '../../../../../arctic-engine/creatures/fur-weather.ts';
import { comb, FUR } from '../../../../../arctic-engine/creatures/simulated-fur.ts';
import type { NodeCoatReport } from './node-stats';

/** This file comes with `import()`, so whoever asks for it also waits for this. */
await coatReady;

/** Metres from the camera within which the bear wears locks that swing. The camera of the game stays closer. */
const NEAR = 12;
/** Share of the light of the snow that gets between the hairs. */
const SHARE = 0.7;

/** The coat of the engine on the bear of this game: thousands of locks on WebGPU, layers of hair on WebGL 2. */
export class BearCoat {
  private readonly coat: Coat;
  private readonly ground = new Color();

  /** Null for the temporary bear, which has no hair. Put it on before `Detail` collects the shapes of the bear: the coat brings its own simpler ones. */
  static on(bear: Object3D, native: boolean): BearCoat | null {
    const worn = new Set<string>();
    bear.traverse((o) => { const { material } = o as Mesh; if (material instanceof MeshStandardMaterial) worn.add(material.name); });
    return worn.has('bear-coat') && worn.has('bear-fur') ? new BearCoat(bear, native) : null;
  }

  private constructor(private readonly bear: Object3D, native: boolean) {
    FUR.on = native;
    SIMULATED.reach = NEAR;
    bear.traverse((o) => {
      const { material } = o as Mesh;
      // Almost black, as in the wild; the painted brown would glow in the sun.
      if (material instanceof MeshStandardMaterial && material.name === 'bear-eye') material.color.setRGB(0.32, 0.27, 0.25);
    });
    this.coat = new Coat(bear as Group, 1, true, bear);
  }

  /** Light that comes up from the snow, and how much of it reaches the bear. */
  lit(strength: number, ground: Color) { this.ground.copy(ground); (weather.snow ??= new Color()).copy(ground).multiplyScalar(strength * SHARE); }
  /** For checks: the strength is worked out from what the coat really has. */
  lightingInput() { return { strength: (weather.snow?.r ?? 0) / (this.ground.r * SHARE), ground: this.ground.toArray() }; }

  /** Water and snow in the hair, as `CoatHistory` has followed them with the rules. */
  weather({ wet, line, snow, coatSnow }: Weathering) {
    this.coat.state.set(wet, line, coatSnow, snow);
    if (this.coat.locks) this.coat.locks.wet = wet;
  }

  /** Just before a picture, when the bear has its pose: moves the locks. Mirrors see the plain skin, so only this camera gets the fine hair. */
  comb(renderer: WebGPURenderer, camera: Camera, time: number, seconds: number) {
    camera.layers.enable(FINE);
    if (!this.coat.locks) return;
    this.bear.updateWorldMatrix(true, true);
    this.coat.locks.feel(seconds);
    comb(renderer, camera as PerspectiveCamera, time, seconds);
  }

  drawn(): NodeCoatReport { const { layers, locks } = this.coat.drawn; return { shellLayers: layers, shellBudget: 28, locks }; }

  dispose() { this.coat.dispose(); }
}
