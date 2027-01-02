/** The sea around the bears, out of the parts in arctic-engine/water/: its waves and wind, and what a swimming bear does to it. */
import type { Texture, Vector3 } from 'three';
import { smoothstep, uniform } from 'three/tsl';
import type { MeshStandardNodeMaterial, WebGPURenderer } from 'three/webgpu';
import type { Releasable } from '../contracts/memory.ts';
import { DAYLIGHT } from '../sky/light.ts';
import { FallsBack } from '../water/falls-back.ts';
import { iceWater } from '../water/ice-water.ts';
import { canLive, LiveWater, type Body } from '../water/live-water.ts';
import { ShoreMap } from '../water/shore-map.ts';
import { paddling, REACH } from '../water/swimmer.ts';
import { Trails } from '../water/trails.ts';
import { waveTexture } from '../water/water-waves.ts';
import { reflections } from './reflection.ts';
import { seaTime, SWELL } from './swell.ts';

/** The picture of waves at four sizes. */
const LAYERS = [{ size: 34, turn: 0.2, speed: 2.6, steep: 0.05 }, { size: 14.3, turn: -0.52, speed: 1.7, steep: 0.062 }, { size: 5.3, turn: 0.71, speed: 1.05, steep: 0.07 }, { size: 2.1, turn: -0.17, speed: 0.6, steep: 0.075 }] as const;
/** Bears whose waves are drawn at the same time. */ const MOST = 8;

/** The sea around the ice, and everything that bears and falling ice do to it. */
export class Sea implements Releasable {
  /** Where the ice is. */ readonly shore = new ShoreMap(); readonly material: MeshStandardNodeMaterial;
  /** The wind on the water, from 0 to 1. */ readonly wind = uniform(0.1);
  private readonly live: LiveWater | null; private readonly trails: Trails | undefined; private readonly picture = waveTexture();
  constructor(renderer: WebGPURenderer, noise: Texture) {
    const { shore, wind, picture } = this;
    // Points of ten centimetres, for rings around something as small as a bear.
    this.live = canLive(renderer) ? new LiveWater({ size: 512, cell: 0.1, run: 2.2, bodies: MOST, touch: paddling(seaTime), reach: REACH, lead: 6, shaped: [10, 14], open: (p) => smoothstep(0.02, 0.2, shore.at(p).x) }) : null;
    if (!this.live) this.trails = new Trails(MOST, seaTime);
    this.material = iceWater({ noise, picture, way: 0.38, layers: LAYERS, wind, waves: SWELL, shore, reflections, live: this.live, trails: this.trails, daylight: DAYLIGHT });
  }
  /** A bear that is in the water in this picture. `speed` in metres a second. */
  swims(b: Body, x: number, z: number, yaw: number, speed: number) {
    const much = Math.min(1, speed / 2.7); if (!this.live) { this.trails!.add(x, z, yaw, 0.3 + much * 0.7); return; }
    if (Math.hypot(x - b.oldX, z - b.oldZ) > 3) { b.oldX = x; b.oldZ = z; } b.x = x; b.z = z; b.fx = Math.sin(yaw); b.fz = Math.cos(yaw); b.much = much; this.live.press(b);
  }
  /** Something falls into the water. `size` is about that of what falls, in metres. */
  splash(x: number, z: number, size: number) { if (!this.live) return; this.live.drop(x, z, size * 0.5, 2 + size); this.back.from(x, z, size); }
  private readonly back = new FallsBack((...d) => this.live?.drop(...d));
  update(eye: Vector3, focus: Vector3, passed: number, storm: number) { this.wind.value = storm; this.back.update(passed); this.live?.aim(eye, focus, passed); }
  /** Brings the sea to the present: where its ice is, and what moves in it. */
  flow(renderer: WebGPURenderer) { this.trails?.close(); this.shore.draw(renderer); this.live?.run(renderer); }
  dispose() { this.shore.dispose(); this.live?.dispose(); this.material.dispose(); this.picture.dispose(); }
}
