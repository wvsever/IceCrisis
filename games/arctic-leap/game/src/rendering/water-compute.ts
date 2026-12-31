import { HalfFloatType, LinearFilter, Vector2, Vector4 } from 'three';
import { StorageBufferAttribute, StorageTexture, type Node } from 'three/webgpu';
import { exp, float, Fn, If, instanceIndex, int, ivec2, Loop, min, mix, smoothstep, storage, texture, textureStore, uniform, uniformArray, uvec2, vec2, vec4 } from 'three/tsl';
import { DT } from '../simulation/constants';
import { floePose, type Course } from '../simulation/course';
import type { GameState } from '../simulation/simulation';
import { floeDistanceNode } from './floe-distance-node';
import type { NativeCompute } from './native-compute';
import { valueNoise2D } from './shaders/noise';
import { PUSHES, WaterEvents, type WaterPush } from './water-events';

type Float = Node<'float'>;
type Vec2 = Node<'vec2'>;

/** Cells along one side of the window, and the metres of one. */
export const WATER_CELLS = 256, WATER_CELL = 0.1;
/** The camera looks along the course, so the window lies a little ahead of the bear. */
const AHEAD = 3;
/** Metres per second of the rings: that of waves about a metre long in deep water. */
const SPEED = 1.5;
/** Share of its speed that the water loses in a second, and of its foam. */
const DAMPING = 0.5, FADING = 0.15;
/** A longer gap than this has no trace left that anyone could see. In ticks. */
const LONGEST = 240;
/** Drift of the foam with the wind, in metres per second. Both parts are positive; `drift` below relies on it. */
const DRIFT = [0.10, 0.05] as const;

/** Corner of the window in whole cells, so that it moves without smearing what lies in it. */
export const waterCorner = (x: number, z: number) => [Math.floor(x / WATER_CELL) - WATER_CELLS / 2, Math.floor((z + AHEAD) / WATER_CELL) - WATER_CELLS / 2] as const;

interface Tick { readonly time: number; readonly corner: readonly [number, number]; readonly floes: readonly (readonly [number, number, number, number])[]; readonly pushes: readonly WaterPush[] }

/**
 * Water around the bear that moves by itself: height, speed and foam on a grid, one step per tick of the game. Rings run out from
 * whatever touches the water, are thrown back by the floes and die out. It follows ticks and nothing else, so a replay gives the
 * same water however often it is drawn, and a pause holds it.
 * 2 MB for the last two steps and 0.5 MB for the picture of it; one pass per tick and one per drawn picture, 65536 cells each.
 */
export class WaterCompute {
  private readonly picture = new StorageTexture(WATER_CELLS, WATER_CELLS);
  private readonly events: WaterEvents;
  private readonly floes: readonly Vector4[];
  private readonly pushed = Array.from({ length: PUSHES }, () => new Vector4());
  private readonly foamed = Array.from({ length: PUSHES }, () => new Vector4());
  /** Cells that the window has moved since the last step, which half of the storage is the older one, and 1 for still water. */
  private readonly move = uniform(new Vector4());
  private readonly corner = uniform(new Vector2());
  private readonly now = uniform(new Vector2());
  private readonly count = uniform(0);
  /** Corner of the window in the picture, in metres, and 0 until there is a picture. */
  private readonly shown = uniform(new Vector2());
  private readonly live = uniform(0);
  private waiting: Tick[] = [];
  private last: readonly [number, number] | null = null;
  private half = 0;
  private first = true;
  private drawnShare = -1;
  private steps = 0;

  constructor(private readonly compute: NativeCompute, private readonly course: Course) {
    const N = WATER_CELLS, all = N * N, bytes = all * 2 * 16;
    this.events = new WaterEvents(course);
    this.floes = course.floes.map(() => new Vector4());
    Object.assign(this.picture, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    // Height, speed, foam and the share of the cell that is ice.
    const attribute = new StorageBufferAttribute(new Float32Array(all * 2 * 4), 4), cells = storage(attribute, 'vec4'), kept = storage(attribute, 'vec4').toReadOnly();
    const { move, corner, now, count } = this, shore = floeDistanceNode(course, this.floes);
    const here = ivec2(int(instanceIndex.mod(N)), int(instanceIndex.div(N)));
    type Cell = Node<'ivec2'>;
    const reader = (from: { element(i: Node<'int'>): unknown }, half: Float) => (at: Cell): Node<'vec4'> => {
      const inside = at.x.greaterThanEqual(0).and(at.y.greaterThanEqual(0)).and(at.x.lessThan(N)).and(at.y.lessThan(N)), index = inside.select(at.y.mul(N).add(at.x), int(0));
      // Water outside the window is still, and nobody knows whether it is ice.
      return inside.select(from.element(index.add(int(half).mul(all))) as Node<'vec4'>, vec4(0, 0, 0, -1)).toVar();
    };
    /** Height next to a cell. Ice throws the wave back, as if the water behind it stood as high as here. */
    const beside = (cell: Node<'vec4'>, height: Float) => mix(cell.x, height, cell.w.max(0));
    const pushed = uniformArray(this.pushed, 'vec4'), foamed = uniformArray(this.foamed, 'vec4');

    const step = Fn(() => {
      const read = reader(cells, move.z), at = here.add(ivec2(int(move.x), int(move.y))).toVar();
      const c = read(at), l = read(at.sub(ivec2(1, 0))), r = read(at.add(ivec2(1, 0))), d = read(at.sub(ivec2(0, 1))), u = read(at.add(ivec2(0, 1)));
      const p = corner.add(vec2(here).add(0.5).mul(WATER_CELL)).toVar(), edge = shore(p).x.toVar(), ice = smoothstep(-0.08, 0.08, edge).oneMinus().toVar();
      const h = c.x, v = c.y.toVar();
      v.addAssign(beside(l, h).add(beside(r, h)).add(beside(d, h)).add(beside(u, h)).sub(h.mul(4)).mul((SPEED / WATER_CELL) ** 2 * DT));
      // Ripples as fine as the grid die first.
      v.addAssign(l.y.add(r.y).add(d.y).add(u.y).sub(v.mul(4)).mul(0.012));
      // The swell laps against the ice and sends small waves back.
      const lap = exp(edge.abs().mul(-7)).toVar(), phase = p.dot(vec2(1.05, 0.55)).sub(now.x.mul(5.2)).add(p.dot(vec2(-1.9, 2.7)).add(now.x.mul(0.35)).sin().mul(1.7));
      v.addAssign(lap.mul(phase.sin()).mul(0.55 * DT));
      const place = vec2(here), rim = min(min(place.x, place.y), min(place.x.oneMinus().add(N - 2), place.y.oneMinus().add(N - 2)));
      v.mulAssign(float(1 - DAMPING * DT).mul(mix(0.88, 1, smoothstep(0, 14, rim))));
      const height = h.add(v.mul(DT)).mul(1 - 0.35 * DT).toVar(), foam = c.z.toVar();
      // Drifting ice pushes the water in front of it up and leaves a hollow behind.
      height.addAssign(c.w.lessThan(0).select(float(0), ice.sub(c.w).mul(0.12)));
      foam.subAssign(c.z.sub(l.z).mul(DRIFT[0]).add(c.z.sub(d.z).mul(DRIFT[1])).mul(DT / WATER_CELL));
      foam.addAssign(l.z.add(r.z).add(d.z).add(u.z).sub(c.z.mul(4)).mul(0.006));
      // Dense foam bursts sooner than its last threads.
      foam.mulAssign(float(1).sub(foam.mul(0.8).add(FADING).mul(DT)));
      // Water that is thrown up breaks and takes air in, here more and there less.
      const rough = valueNoise2D(p.mul(3.1).add(now.x.mul(vec2(0.9, -0.7)))).toVar();
      foam.addAssign(v.abs().sub(rough.mul(1.4).add(0.5)).max(0).mul(3.5 * DT).mul(foam.oneMinus().max(0)));
      foam.addAssign(lap.mul(v.abs().sub(0.05).max(0)).mul(0.9 * DT));
      Loop(int(count), ({ i }) => {
        const spot = pushed.element(i) as unknown as Node<'vec4'>, off = p.sub(spot.xy).toVar(), q = off.dot(off).div(spot.z.mul(spot.z)).mul(rough.mul(0.9).add(0.55)).toVar();
        If(q.lessThan(1), () => {
          const bump = q.oneMinus().pow(2).toVar();
          // What goes down in the middle comes up around it: the sum over the spot is nearly zero. Its border is ragged.
          v.addAssign(spot.w.mul(bump).mul(q.mul(4).oneMinus()));
          // Bubbles pile up on open water, not on each other.
          foam.addAssign((foamed.element(i) as unknown as Node<'vec4'>).x.mul(bump).mul(foam.oneMinus().max(0)));
        });
      });
      const open = ice.oneMinus().toVar();
      const next = vec4(height.clamp(-0.3, 0.3), v.clamp(-5, 5).mul(open), foam.clamp(0, 1).mul(open), ice).toVar();
      cells.element(int(instanceIndex).add(int(move.z.oneMinus()).mul(all))).assign(move.w.greaterThan(0.5).select(vec4(0, 0, 0, ice), next));
    })().compute(all, [64]);

    // `now.y` lies between the last two steps, as in all other motion of the picture.
    const show = Fn(() => {
      const older = reader(kept, move.z), newer = reader(kept, move.z.oneMinus()), at = here.add(ivec2(int(move.x), int(move.y))).toVar();
      const look = (read: (at: Cell) => Node<'vec4'>, at: Cell) => {
        const c = read(at), side = (x: number, y: number) => beside(read(at.add(ivec2(x, y))), c.x);
        return vec4(side(1, 0).sub(side(-1, 0)).div(2 * WATER_CELL), side(0, 1).sub(side(0, -1)).div(2 * WATER_CELL), c.x, c.z);
      };
      textureStore(this.picture, uvec2(here), mix(look(older, at), look(newer, here), now.y));
    })().compute(all, [64]);
    compute.registerTsl('water-step', step, bytes);
    compute.registerTsl('water-show', show, all * 8);
  }

  /** Slope of the water in xy, its height in z and foam in w at a place in the world. Zero, with a soft border, outside the window. */
  readonly at = (p: Vec2): Node<'vec4'> => {
    const uv = p.sub(this.shown).div(WATER_CELLS * WATER_CELL).toVar(), margin = min(uv, uv.oneMinus());
    return texture(this.picture, uv).level(float(0)).mul(smoothstep(0, 0.09, min(margin.x, margin.y)).mul(this.live));
  };

  /** Once for every tick of the game, whether it is drawn or not. */
  advance(state: GameState) {
    const time = state.tick * DT, { x, z } = state.bear.position;
    this.waiting.push({ time, corner: waterCorner(x, z), pushes: this.events.step(state),
      floes: this.course.floes.map((f) => { const p = floePose(f, time); return [p.x, p.z, p.cos, p.sin] as const; }) });
    if (this.waiting.length > LONGEST) this.waiting.shift();
  }

  /** Before the water is drawn. `share`: how far the picture lies between the last two ticks. */
  prepare(share: number) {
    for (const tick of this.waiting) this.step(tick);
    if (!this.last || (!this.waiting.length && share === this.drawnShare)) return;
    this.waiting.length = 0;
    this.drawnShare = share;
    // The first step of a game has none before it.
    this.now.value.y = this.first ? 1 : share;
    this.compute.submitTsl('water-show');
    this.shown.value.set(this.last[0] * WATER_CELL, this.last[1] * WATER_CELL);
    this.live.value = 1;
  }

  private step({ time, corner, floes, pushes }: Tick) {
    const { last } = this;
    this.half = 1 - this.half;
    this.move.value.set(last ? corner[0] - last[0] : 0, last ? corner[1] - last[1] : 0, this.half, last ? 0 : 1);
    this.corner.value.set(corner[0] * WATER_CELL, corner[1] * WATER_CELL);
    this.now.value.x = time;
    floes.forEach((f, i) => this.floes[i]!.set(...f));
    this.count.value = pushes.length;
    pushes.forEach((p, i) => { this.pushed[i]!.set(p.x, p.z, p.radius, p.push); this.foamed[i]!.set(p.foam, 0, 0, 0); });
    this.compute.submitTsl('water-step');
    this.first = !last;
    this.last = corner;
    this.steps++;
  }

  /** Still water for a new game. */
  reset() {
    this.waiting.length = 0;
    this.last = null;
    this.drawnShare = -1;
    this.live.value = 0;
    this.events.reset();
  }

  snapshot() { return { steps: this.steps, waiting: this.waiting.length, live: this.live.value === 1, corner: this.last }; }

  dispose() { this.picture.dispose(); }
}
