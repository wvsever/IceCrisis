/** The sea around the bears, out of the parts in arctic-engine/water/: its waves and wind, and what a swimming bear does to it. */
import type { Texture, Vector3 } from 'three';
import { exp, length, max, sin, smoothstep, uniform, vec2 } from 'three/tsl';
import type { MeshStandardNodeMaterial, Node, WebGPURenderer } from 'three/webgpu';
import type { Releasable } from '../../../arctic-engine/contracts/memory.ts';
import { DAYLIGHT } from '../../../arctic-engine/sky/light.ts';
import { iceWater } from '../../../arctic-engine/water/ice-water.ts';
import { canLive, LiveWater, type Beside, type Body } from '../../../arctic-engine/water/live-water.ts';
import { ShoreMap } from '../../../arctic-engine/water/shore-map.ts';
import { Trails } from '../../../arctic-engine/water/trails.ts';
import { waveTexture } from '../../../arctic-engine/water/water-waves.ts';
import { reflections } from './reflection.ts';
import { seaTime, SWELL } from './swell.ts';

type Float = Node<'float'>;
const bell = (x: Float, wide: number) => { const q = x.div(wide); return exp(q.mul(q).negate()); };
/** Half the width and half the length of the water that a bear fills, in metres. */
const HALF = [0.5, 1.1] as const;
function bear({ ahead, side, much }: Beside) {
  const d = length(vec2(side.div(HALF[0]), ahead.div(HALF[1]))).toVar(), inside = smoothstep(1.15, 0.75, d).toVar();
  // The chest pushes a wave ahead, the back leaves a hollow. A bear that treads the water keeps it moving too.
  const bow = bell(d.sub(1.25), 0.3).mul(smoothstep(-0.3, 0.9, ahead)).mul(much).toVar(), hollow = bell(side, 0.4).mul(bell(ahead.add(1.7), 0.5)).mul(much).toVar(), tread = sin(seaTime.mul(5.5)).mul(0.035);
  const churned = bell(d.sub(1.05), 0.2).mul(much.mul(0.5).add(0.12)), paddled = bell(side, 0.3).mul(bell(ahead.add(1.3), 0.4)).mul(much).toVar();
  return { height: inside.mul(tread.sub(0.05)).add(bow.mul(0.12)).sub(hollow.mul(0.07)), hold: max(inside, max(bow, hollow)).mul(0.4), foam: max(churned, paddled.mul(0.6)), air: max(inside.mul(0.35), paddled.mul(0.7)) };
}
/** The picture of waves at four sizes. */
const LAYERS = [{ size: 34, turn: 0.2, speed: 2.6, steep: 0.05 }, { size: 14.3, turn: -0.52, speed: 1.7, steep: 0.062 }, { size: 5.3, turn: 0.71, speed: 1.05, steep: 0.07 }, { size: 2.1, turn: -0.17, speed: 0.6, steep: 0.075 }] as const;
/** Bears whose waves are drawn at the same time. */ const MOST = 8;
export const swimmer = (): Body => ({ x: 0, z: 0, fx: 0, fz: 1, oldX: 1e5, oldZ: 0, much: 0, slip: 0, wet: true });

/** The sea around the ice, and everything that bears and falling ice do to it. */
export class Sea implements Releasable {
  /** Where the ice is. */ readonly shore = new ShoreMap(); readonly material: MeshStandardNodeMaterial;
  /** The wind on the water, from 0 to 1. */ readonly wind = uniform(0.1);
  private readonly live: LiveWater | null; private readonly trails: Trails | undefined; private readonly picture = waveTexture();
  constructor(renderer: WebGPURenderer, noise: Texture) {
    const { shore, wind, picture } = this;
    // Points of ten centimetres, for rings around something as small as a bear.
    this.live = canLive(renderer) ? new LiveWater({ size: 512, cell: 0.1, run: 2.2, bodies: MOST, touch: bear, reach: { middle: -0.4, along: 2.6, aside: 1.8 }, lead: 6, shaped: [10, 14], open: (p) => smoothstep(0.02, 0.2, shore.at(p).x) }) : null;
    if (!this.live) this.trails = new Trails(MOST, seaTime);
    this.material = iceWater({ noise, picture, way: 0.38, layers: LAYERS, wind, waves: SWELL, shore, reflections, live: this.live, trails: this.trails, daylight: DAYLIGHT });
  }
  /** A bear that is in the water in this picture. `speed` in metres a second. */
  swims(b: Body, x: number, z: number, yaw: number, speed: number) {
    const much = Math.min(1, speed / 2.7); if (!this.live) { this.trails!.add(x, z, yaw, 0.3 + much * 0.7); return; }
    if (Math.hypot(x - b.oldX, z - b.oldZ) > 3) { b.oldX = x; b.oldZ = z; } b.x = x; b.z = z; b.fx = Math.sin(yaw); b.fz = Math.cos(yaw); b.much = much; this.live.press(b);
  }
  /** Something falls into the water. `size` is about that of what falls, in metres. */
  splash(x: number, z: number, size: number) { this.live?.drop(x, z, size * 0.5, 2 + size); }
  update(eye: Vector3, focus: Vector3, passed: number, storm: number) { this.wind.value = storm; this.live?.aim(eye, focus, passed); }
  /** Brings the sea to the present: where its ice is, and what moves in it. */
  flow(renderer: WebGPURenderer) { this.trails?.close(); this.shore.draw(renderer); this.live?.run(renderer); }
  dispose() { this.shore.dispose(); this.live?.dispose(); this.material.dispose(); this.picture.dispose(); }
}
