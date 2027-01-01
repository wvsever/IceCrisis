import { Vector2, Vector4 } from 'three';
import type { ComputeNode, Node } from 'three/webgpu';
import { exp, If, int, Loop, min, smoothstep, uniform, uniformArray, vec2, vec4 } from 'three/tsl';
import { LiveWater, type Stirred, type Worker } from '../../../../../arctic-engine/water/live-water.ts';
import { DT } from '../simulation/constants';
import { floePose, type Course } from '../simulation/course';
import type { GameState } from '../simulation/simulation';
import { floeDistanceNode } from './floe-distance-node';
import type { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';
import { valueNoise2D } from '../../../../../arctic-engine/tsl/value-noise.ts';
import { PUSHES, WaterEvents, type WaterPush } from './water-events';
import type { TslSpectralBands } from '../../../../../arctic-engine/water/ocean-tsl-fft.ts';
import { spectralFoamRateNode } from '../../../../../arctic-engine/water/spectral-breaking.ts';

type Float = Node<'float'>;
type Vec2 = Node<'vec2'>;

/** Cells along one side of the window, and the metres of one. */
export const WATER_CELLS = 256, WATER_CELL = 0.1;
/** The camera looks along the course, so the window lies a little ahead of the bear. */
const AHEAD = 3;
/** Metres per second of the rings: that of waves about a metre long in deep water. */
const SPEED = 1.5;
/** A longer gap than this has no trace left that anyone could see. In ticks. */
const LONGEST = 240;
/** Metres from the middle of the window within which the surface itself follows the waves, from whole to none. */
const SHAPED = [8.5, 11] as const;

interface Tick { readonly time: number; readonly x: number; readonly z: number; readonly floes: readonly (readonly [number, number, number, number])[]; readonly pushes: readonly WaterPush[] }

/**
 * Water around the bear that moves by itself: the live water of the engine, with what this game does to it. Rings run out from whatever
 * touches the water, are thrown back by the floes and die out. It follows ticks and nothing else, so a replay gives the same water
 * however often it is drawn, and a pause holds it.
 */
export class WaterCompute {
  private readonly water: LiveWater;
  private readonly events: WaterEvents;
  /** Places of the floes in this tick and in the one before. */
  private readonly floes: readonly Vector4[];
  private readonly earlier: readonly Vector4[];
  private readonly pushed = Array.from({ length: PUSHES }, () => new Vector4());
  private readonly foamed = Array.from({ length: PUSHES }, () => new Vector4());
  private readonly time = uniform(0);
  private readonly count = uniform(0);
  /** Middle of the window in the picture, in metres, and 0 until there is a picture. */
  private readonly middle = uniform(new Vector2());
  private readonly live = uniform(0);
  private readonly worker: Worker;
  private waiting: Tick[] = [];
  private started = false;
  private steps = 0;

  constructor(compute: NativeCompute, private readonly course: Course, private readonly spectral?: TslSpectralBands) {
    this.events = new WaterEvents(course);
    this.floes = course.floes.map(() => new Vector4());
    this.earlier = course.floes.map(() => new Vector4());
    const shore = floeDistanceNode(course, this.floes), before = floeDistanceNode(course, this.earlier), ice = (edge: Float) => smoothstep(-0.08, 0.08, edge).oneMinus();
    this.water = new LiveWater({
      size: WATER_CELLS, cell: WATER_CELL, run: SPEED, lead: 0, shaped: SHAPED, stir: this.stir,
      // Open water, how much further the ice has come over this place in one tick, and metres to its edge.
      coast: (p) => { const edge = shore(p).x.toVar(), now = ice(edge).toVar(); return vec4(now.oneMinus(), now.sub(ice(before(p).x)), edge, 0); },
    });
    // Four numbers of two bytes for each cell: the edge of the ice, two steps of the water, and the picture of it with its smaller copies.
    const names = new Map<ComputeNode, string>(), layer = WATER_CELLS ** 2 * 8, bytes: Record<string, number> = { show: Math.ceil(layer / 3) * 4 };
    for (const [name, node] of Object.entries(this.water.programs)) { const id = `water-${name}`; names.set(node, id); compute.registerTsl(id, node, bytes[name] ?? layer); }
    this.worker = { compute: (node) => { compute.submitTsl(names.get(node as ComputeNode)!); } } as Worker;
  }

  private readonly stir = ({ p, speed, foam, coast }: Stirred) => {
    const pushed = uniformArray(this.pushed, 'vec4'), foamed = uniformArray(this.foamed, 'vec4'), { time, count } = this;
    // Drifting ice pushes the water in front of it up and leaves a hollow behind.
    const up = coast.y.mul(0.12);
    // The swell laps against the ice and sends small waves back.
    const lap = exp(coast.z.abs().mul(-7)).toVar(), phase = p.dot(vec2(1.05, 0.55)).sub(time.mul(5.2)).add(p.dot(vec2(-1.9, 2.7)).add(time.mul(0.35)).sin().mul(1.7));
    const fast = lap.mul(phase.sin()).mul(0.55 * DT).toVar();
    // Water that is thrown up breaks and takes air in, here more and there less. Dense foam bursts sooner than its last threads.
    const rough = valueNoise2D(p.mul(3.1).add(time.mul(vec2(0.9, -0.7)))).toVar(), room = foam.oneMinus().max(0).toVar();
    const white = speed.abs().sub(rough.mul(1.4).add(0.5)).max(0).mul(3.5 * DT).mul(room).add(lap.mul(speed.abs().sub(0.05).max(0)).mul(0.9 * DT)).sub(foam.mul(foam).mul(0.8 * DT)).toVar();
    // The short FFT field was prepared at this fixed simulation tick. Add
    // whitecap propensity to the existing transported/decaying foam channel,
    // never to height, velocity or authoritative state.
    if (this.spectral) If(coast.x.greaterThan(0.01), () => {
      const field = this.spectral!.sampleBreaking(p).toVar();
      white.addAssign(spectralFoamRateNode(field, coast.z, coast.x, room).mul(DT));
    });
    Loop(int(count), ({ i }) => {
      const spot = pushed.element(i) as unknown as Node<'vec4'>, off = p.sub(spot.xy).toVar(), q = off.dot(off).div(spot.z.mul(spot.z)).mul(rough.mul(0.9).add(0.55)).toVar();
      If(q.lessThan(1), () => {
        const bump = q.oneMinus().pow(2).toVar();
        // What goes down in the middle comes up around it: the sum over the spot is nearly zero. Its border is ragged.
        fast.addAssign(spot.w.mul(bump).mul(q.mul(4).oneMinus()));
        // Bubbles pile up on open water, not on each other.
        white.addAssign((foamed.element(i) as unknown as Node<'vec4'>).x.mul(bump).mul(room));
      });
    });
    return { height: up, speed: fast, foam: white };
  };

  /** Slope of the water in xy and foam in z at a place in the world, and air below it in w. Zero, with a soft border, outside the window. */
  readonly seen = (p: Vec2): Node<'vec4'> => this.water.seen(p).mul(this.edge(p));
  /** Height of the water there, close to the bear. */
  readonly height = (p: Vec2): Float => this.water.height(p).mul(this.live);
  private edge(p: Vec2) { const uv = p.sub(this.middle).div(WATER_CELLS * WATER_CELL).add(0.5).toVar(), margin = min(uv, uv.oneMinus()); return smoothstep(0, 0.09, min(margin.x, margin.y)).mul(this.live); }

  /** Once for every tick of the game, whether it is drawn or not. */
  advance(state: GameState) {
    const time = state.tick * DT, { x, z } = state.bear.position;
    this.waiting.push({ time, x, z: z + AHEAD, pushes: this.events.step(state),
      floes: this.course.floes.map((f) => { const p = floePose(f, time); return [p.x, p.z, p.cos, p.sin] as const; }) });
    if (this.waiting.length > LONGEST) this.waiting.shift();
  }

  /** Before the water is drawn. */
  prepare() {
    if (!this.waiting.length) return;
    for (const tick of this.waiting) this.step(tick);
    this.waiting.length = 0;
    this.water.show(this.worker);
    this.live.value = 1;
  }

  private step({ time, x, z, floes, pushes }: Tick) {
    this.water.centre(x, z);
    this.middle.value.set(x, z);
    this.time.value = time;
    this.spectral?.prepareBreaking(time);
    floes.forEach((f, i) => { const at = this.floes[i]!, was = this.earlier[i]!; if (this.started) was.copy(at); at.set(...f); if (!this.started) was.copy(at); });
    this.count.value = pushes.length;
    pushes.forEach((p, i) => { this.pushed[i]!.set(p.x, p.z, p.radius, p.push); this.foamed[i]!.set(p.foam, 0, 0, 0); });
    this.water.advance(this.worker);
    this.started = true;
    this.steps++;
  }

  /** Still water for a new game. */
  reset() {
    this.waiting.length = 0;
    this.started = false;
    this.live.value = 0;
    this.water.still();
    this.events.reset();
  }

  snapshot() { return { steps: this.steps, waiting: this.waiting.length, live: this.live.value === 1 }; }

  dispose() { this.water.dispose(); }
}
