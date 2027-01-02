import { Vector3, Vector4 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { FallsBack } from '../../../../arctic-engine/water/falls-back.ts';
import { canLive, LiveWater } from '../../../../arctic-engine/water/live-water.ts';
import { paddling, REACH, swimmer } from '../../../../arctic-engine/water/swimmer.ts';
import type { Game } from '../sim/game';
import type { Water } from '../sim/level';
import type { V3 } from '../sim/solid';
import { SHARE } from './light-shade';
import { abs, float, length, max, min, select, smoothstep, step, uniform, uniformArray, vec4, type N } from './tsl';

/** Up to eight pieces of ice in the water: middle x and z, half width and half depth; with a depth below 0 it is round. */
const NOWHERE = new Vector4(9999, 0, 1, 1);
const ice = uniformArray(Array.from({ length: 8 }, () => NOWHERE.clone()), 'vec4'), room = uniform(new Vector4(0, 0, 1, 1)), high = uniform(0), on = uniform(0), time = uniform(0);
/** How far a place is from the edge of a piece of ice, in metres; below 0 inside it. */
const outside = (p: N, land: N): N => {
  const c = p.sub(land.xy), half = abs(land.zw), d = abs(c).sub(half); return select(land.w.lessThan(0), length(c.div(half)).sub(1).mul(min(half.x, half.y)), length(max(d, 0)).add(min(max(d.x, d.y), 0)));
};
/** There is only ever one, around her, in whichever water she is nearest to. Kept for the next level, as its programs are in the water of both. */
let water: LiveWater | null = null;
/** For the material of the water: slope along x and z, foam and air at a place; nothing in other water, or where the graphics card cannot work it out. */
export const answered = (at: N): N => water ? (water.seen(at.xz) as N).mul(on).mul(step(abs(at.y.sub(high)), 0.06)) : vec4(0);

/** Water that answers to her: a wave before her chest, rings and foam behind, and a splash where she falls in. WebGPU with high graphics only. */
export class Live {
  private readonly body = swimmer(); private was = ''; private readonly back = new FallsBack((...d) => water?.drop(...d)); private now: Water | undefined;
  /** `shores`: the ice in the open sea, which may move. */
  constructor(private readonly renderer: WebGPURenderer, private readonly game: Game, private readonly shores: readonly Vector4[]) {
    on.value = 0; if (!canLive(renderer)) return;
    water ??= new LiveWater({ size: 512, cell: 0.08, run: 2.4, bodies: 1, touch: paddling(time as never), reach: REACH, lead: 5, shaped: [8, 12], open: (p) => {
      const p_ = p as N; let free: N = outside(p_, room).negate(); for (let n = 0; n < 8; n++) free = min(free, outside(p_, ice.element(n))); return smoothstep(float(0.02), 0.2, free);
    } });
    water.still();
  }
  update(seconds: number, clock: number, eye: Vector3, her: V3) {
    const { game } = this; if (!water || SHARE.lite.value) { on.value = 0; return; }
    const [x, , z] = her, away = (w: Water) => Math.hypot(Math.max(w.min[0] - x, x - w.max[0], 0), Math.max(w.min[2] - z, z - w.max[2], 0)), near = game.level.water.reduce((a, b) => (away(b) < away(a) ? b : a));
    if (near !== this.now) {
      this.now = near; const { min: a, max: b } = near; room.value.set((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (b[0] - a[0]) / 2, (b[2] - a[2]) / 2); high.value = b[1];
      (ice.array as Vector4[]).forEach((v, n) => v.copy((near === game.level.water[0] && this.shores[n]) || NOWHERE)); water.still();
    }
    if (near === game.level.water[0]) this.shores.forEach((s, n) => (ice.array as Vector4[])[n]?.copy(s));
    const swims = game.mode === 'swim', b = this.body; on.value = away(near) < 25 ? 1 : 0; if (!on.value) return; time.value = clock;
    if (swims && this.was !== 'swim') { water.drop(x, z, 0.8, 4); this.back.from(x, z, 1.6); } this.back.update(seconds);
    this.was = game.mode;
    if (swims && !game.under) {
      if (Math.hypot(x - b.oldX, z - b.oldZ) > 3) { b.oldX = x; b.oldZ = z; }
      b.x = x; b.z = z; b.fx = Math.sin(game.yaw); b.fz = Math.cos(game.yaw); b.much = Math.min(1, Math.hypot(game.vel[0], game.vel[2]) / 2.7); water.press(b);
    }
    water.aim(eye, FOCUS.set(...her), seconds); water.run(this.renderer);
  }
}
const FOCUS = new Vector3();
