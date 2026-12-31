/**
 * Water that answers: waves that boats press up, that cross each other and come back from ice and quays, and the foam that is left behind.
 * The graphics card works it out in a square that goes along with the camera, in fixed steps, whatever the frame rate. It is only a look:
 * the rules know nothing of it. WebGPU only, as WebGL 2 has no compute passes; there boats draw a ribbon of foam (see boat.ts).
 */
import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, Vector2, Vector4, type Vector3 } from 'three';
import { StorageTexture, type ComputeNode, type Node, type WebGPURenderer } from 'three/webgpu';
import { abs, clamp, exp, float, floor, Fn, globalId, If, ivec2, length, Loop, max, min, mix, select, smoothstep, sqrt, texture, textureLoad, textureStore, uniform, uniformArray, uvec2, vec2, vec4 } from 'three/tsl';
import type { Shore } from './water.ts';

type Vec2 = Node<'vec2'>; type Float = Node<'float'>; type Vec4 = Node<'vec4'>;

/** Turns it off, to measure what it costs. */
export const LIVE = { on: true };
/** Points on each side, and metres between them. */
const SIZE = 512, CELL = 0.2, WIDE = SIZE * CELL;
/** Steps in a second; each is done in two halves. More than `MOST` in one picture are left out, so a slow computer does not become slower. */
const RATE = 60, MOST = 4, HALF = 1 / RATE / 2;
/** Metres per second that waves run. Boats are much faster, so their waves trail in a V. */
const RUN = 4.2;
const BOATS = 8, DROPS = 8;

/** A boat in the water. The names with `old` are for the last step. */
export interface Hull { x: number; z: number; fx: number; fz: number; oldX: number; oldZ: number; /** 0 at rest to 1 at full speed. */ fast: number; /** Metres per second to its left. */ slip: number; /** Whether it touches the water. */ wet: boolean }

const picture = (mips: boolean) => {
  const t = new StorageTexture(SIZE, SIZE); t.format = RGBAFormat; t.type = HalfFloatType; t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter;
  t.generateMipmaps = mips; t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter; if (mips) t.anisotropy = 8; return t;
};

export class Live {
  // The pictures repeat over the world, and each point stands for the one place in the square that falls on it. So nothing has to be moved along.
  /** Height, speed upwards, foam, and air under water. */
  private readonly a = picture(false); private readonly b = picture(false);
  /** For the look of the water: slope along x and z, foam, air. */
  private readonly look = picture(true);
  private readonly middle = uniform(new Vector2()); private readonly before = uniform(new Vector2(1e5, 1e5)); private readonly part = uniform(0);
  private readonly at = Array.from({ length: BOATS }, () => new Vector4()); private readonly how = Array.from({ length: BOATS }, () => new Vector4()); private readonly from = Array.from({ length: BOATS }, () => new Vector4());
  private readonly drops = Array.from({ length: DROPS }, () => new Vector4());
  private readonly near = uniform(new Vector2());
  private readonly hulls = new Set<Hull>(); private readonly falling: number[][] = [];
  private readonly steps: ComputeNode[]; private readonly finish: ComputeNode;
  private readonly map; private due = 0; private fresh = true;

  constructor(shore: Shore) {
    this.map = texture(shore.map); this.steps = [this.step(this.a, this.b, shore), this.step(this.b, this.a, shore)]; this.finish = this.show();
  }

  /** Place in the world of a point, in whole points. */
  private place(i: Vec2, middle: Vec2) { const d = i.sub(middle).add(SIZE / 2); return middle.add(d.sub(floor(d.div(SIZE)).mul(SIZE))).sub(SIZE / 2); }

  private step(from: StorageTexture, to: StorageTexture, shore: Shore) {
    const boats = uniformArray<'vec4'>(this.at, 'vec4'), how = uniformArray<'vec4'>(this.how, 'vec4'), was = uniformArray<'vec4'>(this.from, 'vec4'), drops = uniformArray<'vec4'>(this.drops, 'vec4');
    return Fn(() => {
      const i = vec2(globalId.xy).toVar(), cell = this.place(i, this.middle).toVar(), old = this.place(i, this.before), p = cell.add(0.5).mul(CELL).toVar();
      const read = (x: number, y: number) => { const c = ivec2(i).add(ivec2(x + SIZE, y + SIZE)).mod(ivec2(SIZE)); return textureLoad(from, c) as unknown as Vec4; };
      /** 1 in open water, 0 in ice, stone, hulls and piles. */
      const open = (x: number, y: number) => {
        const uv = p.add(vec2(x * CELL, y * CELL)).sub(vec2(shore.x, shore.z)).div(vec2(shore.w, shore.h)), d = this.map.sample(uv).level(float(0));
        return smoothstep(0.02, 0.3, min(d.x.mul(shore.far), d.z.mul(shore.line).sub(0.04)));
      };
      const s = read(0, 0).toVar(), l = read(-1, 0).toVar(), r = read(1, 0).toVar(), u = read(0, -1).toVar(), d = read(0, 1).toVar(), c1 = read(-1, -1), c2 = read(1, -1), c3 = read(-1, 1), c4 = read(1, 1);
      const free = open(0, 0).toVar(), ol = open(-1, 0).toVar(), or = open(1, 0).toVar(), ou = open(0, -1).toVar(), od = open(0, 1).toVar();
      // Where a neighbour is solid nothing flows, and the wave comes back.
      const bend = l.sub(s).mul(ol).add(r.sub(s).mul(or)).add(u.sub(s).mul(ou)).add(d.sub(s).mul(od)).mul(4)
        .add(c1.sub(s).mul(min(ol, ou))).add(c2.sub(s).mul(min(or, ou))).add(c3.sub(s).mul(min(ol, od))).add(c4.sub(s).mul(min(or, od))).div(6).toVar();
      const slope = vec2(r.x.sub(l.x), d.x.sub(u.x)).div(2 * CELL).toVar();
      const v = s.y.add(bend.x.mul(RUN * RUN / CELL / CELL * HALF)).add(bend.y.mul(0.012)).mul(Math.exp(-0.42 * HALF)).toVar(), h = s.x.add(v.mul(HALF)).add(bend.x.mul(0.004)).mul(Math.exp(-0.16 * HALF)).toVar();
      // Foam runs down the waves, spreads a little, and tears away over some ten seconds. Air rises sooner.
      const drift = slope.mul(-1.1 * HALF / (2 * CELL)), foam = s.z.add(bend.z.mul(0.011)).sub(r.z.sub(l.z).mul(drift.x).add(d.z.sub(u.z).mul(drift.y))).mul(Math.exp(-0.27 * HALF)).sub(0.03 * HALF).toVar();
      const air = s.w.add(bend.w.mul(0.035)).mul(Math.exp(-0.42 * HALF)).toVar();
      // Steep water breaks.
      foam.addAssign(smoothstep(0.34, 0.75, length(slope)).mul(smoothstep(0, 0.12, h)).mul(5 * HALF).mul(smoothstep(1, 0.6, foam)));

      Loop(BOATS, ({ i: n }) => {
        const boat = boats.element(n).toVar(), look = how.element(n).toVar();
        If(look.x.greaterThanEqual(0), () => {
          const away = p.sub(mix(was.element(n).xy, boat.xy, this.part)).toVar(), w = away.dot(boat.zw).toVar(), side = away.x.mul(boat.w).sub(away.y.mul(boat.z)).toVar(), out = abs(side).toVar();
          If(abs(w.add(1.5)).lessThan(6).and(out.lessThan(3.5)), () => {
            const fast = look.x, bell = (x: Float, wide: number) => { const q = x.div(wide); return exp(q.mul(q).negate()); };
            const nose = clamp(w.sub(0.1).div(2.55), 0, 1), half = sqrt(nose.mul(nose).oneMinus()).mul(0.96).toVar(), along = smoothstep(-2.6, -2.2, w).mul(smoothstep(2.7, 2.4, w)).toVar();
            const inside = smoothstep(half.add(0.12), half.sub(0.12), out).mul(along).toVar();
            // Turned aside, it ploughs up the water on the outer side.
            const push = clamp(look.y.mul(side.sign()).mul(0.11).add(1), 0.25, 2).toVar();
            const bow = bell(out.sub(half).sub(0.3), 0.3).mul(smoothstep(-1.6, 1.2, w)).mul(smoothstep(3, 2.3, w)).mul(push).toVar();
            const hollow = bell(side, 0.75).mul(bell(w.add(3.4), 0.8)), heap = bell(side, 0.6).mul(bell(w.add(5.2), 1));
            const aim = inside.mul(-0.16).add(bow.mul(fast).mul(0.36)).sub(hollow.mul(fast).mul(0.25)).add(heap.mul(fast).mul(0.24));
            const hold = max(inside, max(bow, max(hollow, heap)).mul(fast)).mul(0.55).toVar();
            h.assign(mix(h, aim, hold)); v.mulAssign(hold.oneMinus());
            // White water: behind the propeller, off the bow and along the sides.
            const wash = bell(side, 0.42).mul(smoothstep(-3.7, -3, w)).mul(smoothstep(-2, -2.5, w)), flank = bell(out.sub(half).sub(0.16), 0.17).mul(smoothstep(-2.7, -2.3, w)).mul(smoothstep(2.5, 1.7, w)).mul(push);
            foam.assign(max(foam, wash.mul(1.25).add(flank.mul(0.95)).mul(smoothstep(0.08, 0.5, fast)))); air.assign(max(air, bell(side, 0.75).mul(bell(w.add(3), 0.7)).mul(smoothstep(0.1, 0.6, fast))));
          });
        });
      });
      Loop(DROPS, ({ i: n }) => {
        const o = drops.element(n).toVar();
        If(o.w.greaterThan(0), () => {
          const q = length(p.sub(o.xy)).div(o.z).toVar(), hit = exp(q.mul(q).negate()).toVar();
          v.subAssign(hit.mul(o.w)); foam.assign(max(foam, hit.mul(min(1.3, o.w.mul(0.22))))); air.assign(max(air, hit.mul(min(1, o.w.mul(0.2)))));
        });
      });
      // Below the ice the water goes on a little, so its slope is right at the edge.
      const calm = l.x.add(r.x).add(u.x).add(d.x).mul(0.245); h.assign(mix(calm, h, free)); v.mulAssign(free); foam.mulAssign(free);
      // It runs out at the rim of the square, and starts anew where the square has just arrived.
      const rim = max(abs(cell.x.sub(this.middle.x)), abs(cell.y.sub(this.middle.y))).div(SIZE / 2), keep = smoothstep(1, 0.93, rim).mul(0.1).add(0.9).mul(select(cell.sub(old).abs().dot(vec2(1)).lessThan(0.5), 1, 0));
      textureStore(to, uvec2(globalId.xy), vec4(clamp(h, -1, 1), clamp(v, -8, 8), clamp(foam, 0, 1.3), air).mul(keep)).toWriteOnly();
    })().compute([SIZE / 8, SIZE / 8], [8, 8]) as unknown as ComputeNode;
  }
  private show() {
    return Fn(() => {
      const i = ivec2(globalId.xy), read = (x: number, y: number) => textureLoad(this.a, i.add(ivec2(x + SIZE, y + SIZE)).mod(ivec2(SIZE))) as unknown as Vec4;
      const s = read(0, 0).toVar(), slope = vec2(read(1, 0).x.sub(read(-1, 0).x), read(0, 1).x.sub(read(0, -1).x)).div(2 * CELL);
      textureStore(this.look, uvec2(globalId.xy), vec4(slope, s.z, s.w)).toWriteOnly();
    })().compute([SIZE / 8, SIZE / 8], [8, 8]) as unknown as ComputeNode;
  }

  /** The square lies mostly before the camera, where there is something to see. */
  aim(eye: Vector3, focus: Vector3, seconds: number) {
    const x = focus.x - eye.x, z = focus.z - eye.z, k = 10 / Math.max(1, Math.hypot(x, z)); this.middle.value.set(Math.round((focus.x + x * k) / CELL), Math.round((focus.z + z * k) / CELL)); this.near.value.set(focus.x, focus.z); this.due += seconds;
  }
  /** Says where a boat is now; once for every picture. */
  press(h: Hull) { this.hulls.add(h); }
  /** Something falls into the water: `wide` metres across, and `power` metres per second. */
  drop(x: number, z: number, wide: number, power: number) { if (this.falling.length < DROPS) this.falling.push([x, z, wide, power]); }
  /** Whether foam that is made here now will be in the square for some time. */
  covers(x: number, z: number) { const m = this.middle.value; return Math.max(Math.abs(x / CELL - m.x), Math.abs(z / CELL - m.y)) < SIZE * 0.46; }

  /** Goes on to the present. */
  run(renderer: WebGPURenderer, shore: Shore) {
    if (this.map.value !== shore.map) { this.map.value = shore.map; this.before.value.set(1e5, 1e5); }
    let n = Math.floor(this.due * RATE); this.due -= n / RATE; n = Math.min(MOST, n);
    if (n) {
      const list = [...this.hulls]; this.how.forEach((v, k) => {
        const o = list[k]; if (!o?.wet) { v.x = -1; return; }
        if (Math.hypot(o.x - o.oldX, o.z - o.oldZ) > 12) { o.oldX = o.x; o.oldZ = o.z; }
        this.at[k]!.set(o.x, o.z, o.fx, o.fz); this.from[k]!.set(o.oldX, o.oldZ, 0, 0); v.set(o.fast, o.slip, 0, 0);
      });
      this.drops.forEach((v, k) => { const o = this.falling[k]; if (o) v.set(o[0]!, o[1]!, o[2]!, o[3]!); else v.w = 0; }); this.falling.length = 0;
      for (let k = 0; k < n * 2; k++) { this.part.value = (k + 1) / (n * 2); renderer.compute(this.steps[k % 2]!); this.before.value.copy(this.middle.value); if (!k) for (const v of this.drops) v.w = 0; }
      for (const o of list) { o.oldX = o.x; o.oldZ = o.z; }
    }
    this.hulls.clear(); if (n || this.fresh) { this.fresh = false; renderer.compute(this.finish); }
  }

  /** Height at a place in the world, for a vertex shader. Only waves near by have a shape; farther away there are too few points for it. */
  readonly height = (p: Vec2): Float => { const d = abs(p.sub(this.near)); return (texture(this.a, p.div(WIDE)).level(float(0)) as unknown as Vec4).x.mul(smoothstep(29, 22, max(d.x, d.y))); };
  /** Slope along x and z, foam and air at a place in the world. */
  readonly seen = (p: Vec2): Vec4 => { const d = abs(p.div(CELL).sub(this.middle)), inside = smoothstep(SIZE / 2, SIZE * 0.46, max(d.x, d.y)); return (texture(this.look, p.div(WIDE)) as unknown as Vec4).mul(inside); };
}

let made: { renderer: WebGPURenderer; live: Live } | null = null;
/** The one for this renderer, or null where it cannot be. All courses share it, as only one is seen at a time. */
export function liveWater(renderer: WebGPURenderer, shore: Shore): Live | null {
  if (!LIVE.on || !(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) return null;
  if (made?.renderer !== renderer) made = { renderer, live: new Live(shore) };
  return made.live;
}
/** For those who only have something to say to it. */
export const live = () => made?.live ?? null;
