/**
 * Foam that stays on the water. A wave that breaks leaves it behind, and so does whatever moves through the water or stands in it; then it slowly comes apart.
 * The graphics card keeps it in a picture of the place from above, and works out each frame from the one before. Red is fresh white water,
 * green what is left of it later.
 */
import { HalfFloatType, LinearFilter, NoBlending, RenderTarget, RGFormat, Vector4, type Texture } from 'three';
import { NodeMaterial, QuadMesh, RendererUtils, type Node, type WebGPURenderer } from 'three/webgpu';
import { exp, float, Fn, length, Loop, max, min, smoothstep, texture, uniform, uniformArray, uv, vec2, vec4 } from 'three/tsl';
import type { Sea } from '../sim/sea.ts';
import type { Releasable } from '../contracts/memory.ts';
import type { Shared } from '../tsl/uniforms.ts';
import { breaking, trainsAt } from './wave-trains.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>;
/** A map of how far things are: 0 at the thing, 1 at `far` metres or more. Red counts all ice, green only the banks. Blue: what stands in the water, 1 at `line` metres. */
export interface Edges { map: Texture; line: number; /** Corner and size of the map in the world. */ x: number; z: number; w: number; h: number; far: number }
/** What the foam borrows from the game, and how fine it is. */
export interface FoamOptions { sea: Sea; /** Seconds, the same that the waves have. `step` sets them. */ time: Shared<'float', number>; noise: Texture; edges: Edges; /** Points of the picture. */ width: number; height: number; /** Most things that leave a trail at one time. */ movers: number }
/** After a jump in time the foam of the last seconds is made in steps this long. */
const WARM = 14, STRIDE = 0.35;
const STATE = RendererUtils as unknown as { resetRendererState(r: WebGPURenderer, s?: object): object; restoreRendererState(r: WebGPURenderer, s: object): void };
const target = (wide: number, high: number) => { const t = new RenderTarget(wide, high, { format: RGFormat, type: HalfFloatType, depthBuffer: false, generateMipmaps: false }); t.texture.minFilter = t.texture.magFilter = LinearFilter; return t; };

export class FoamField implements Releasable {
  private readonly edges: Edges; private readonly clock: { value: number }; private readonly material = new NodeMaterial();
  private now: RenderTarget; private next: RenderTarget; private readonly picture; private readonly before;
  private readonly pace = uniform(0);
  /** Where each of them is and was, and how wide and how white its trail is. */
  private readonly ways: Vector4[]; private readonly much: Vector4[];
  private readonly quad: QuadMesh;
  private time = NaN; private noted = new Set<number>();

  constructor({ sea, time, noise, edges, width, height, movers }: FoamOptions) {
    this.edges = edges; this.clock = time; this.now = target(width, height); this.next = target(width, height); this.picture = texture(this.now.texture); this.before = texture(this.now.texture);
    this.ways = Array.from({ length: movers }, () => new Vector4()); this.much = Array.from({ length: movers }, () => new Vector4());
    const open = trainsAt(sea, time), ways = uniformArray<'vec4'>(this.ways, 'vec4'), much = uniformArray<'vec4'>(this.much, 'vec4'), m = this.material;
    m.blending = NoBlending; m.depthTest = m.depthWrite = false; m.fog = false;
    m.fragmentNode = Fn(() => {
      const at = uv().toVar(), p = at.mul(vec2(edges.w, edges.h)).add(vec2(edges.x, edges.z)).toVar(), was = this.before.sample(at).level(float(0)).xy.toVar(), wave = open(p).toVar();
      const read = texture(edges.map, at).level(float(0)).xyz.toVar(), wind = (scale: number, x: number, z: number) => float(texture(noise, p.mul(scale).sub(time.mul(vec2(x, z)))).level(float(0)).r);
      const gust = wind(0.0075, 0.008, 0.004), old = wind(0.043, 0.004, 0.011);
      const fresh = breaking(sea, wave, gust, old).toVar();
      // The sea breaks on whatever stands in it, most where the water slopes against it.
      const wash = smoothstep(0.05, 0.3, length(wave.yz)).mul(0.6).add(0.3), foot = max(smoothstep(0.1, 0.95, read.z).oneMinus(), smoothstep(0, 1.6, read.x.mul(edges.far)).oneMinus().mul(0.7));
      fresh.assign(max(fresh, foot.mul(wash)));
      Loop(movers, ({ i }) => {
        const way = ways.element(i), has = much.element(i), step = way.zw.sub(way.xy).toVar(), k = p.sub(way.xy).dot(step).div(max(step.dot(step), 0.0001)).clamp(0, 1), d = length(p.sub(way.xy).sub(step.mul(k)));
        fresh.assign(max(fresh, smoothstep(has.x.mul(0.2), max(has.x, 0.01), d.add(old.sub(0.5).mul(0.9))).oneMinus().mul(has.y)));
      });
      const white = max(was.x.mul(exp(this.pace.mul(-1 / 1.1))), fresh).toVar();
      return vec4(white, min(was.y.mul(exp(this.pace.mul(-1 / 9))).add(white.mul(white).mul(this.pace).mul(0.75)), 1), 0, 1);
    })();
    this.quad = new QuadMesh(m);
  }

  private at(p: Vec2) { const { x, z, w, h } = this.edges; return p.sub(vec2(x, z)).div(vec2(w, h)) as Vec2; }
  /** Fresh and old foam at this place. */
  read(p: Vec2): Vec2 { return this.picture.sample(this.at(p)).level(float(0)).xy as Vec2; }
  /** 1 on the picture, 0 outside it. */
  near(p: Vec2): Float { const q = this.at(p).sub(0.5).abs(); return smoothstep(0.46, 0.5, max(q.x, q.y)).oneMinus() as Float; }

  /** Something moves through the water in this picture and leaves a trail. `n` is its own number. */
  churn(n: number, x: number, z: number, wide: number, power: number) {
    const way = this.ways[n], much = this.much[n]; if (!way || !much) return;
    // Who comes from far away was put back there and leaves no line.
    if (much.y <= 0 || Math.hypot(way.z - x, way.w - z) > 6) way.set(x, z, x, z); else way.set(way.z, way.w, x, z);
    much.set(wide, power, 0, 0); this.noted.add(n);
  }

  /** Brings the foam to this time. The time may also jump, as when a race starts. */
  step(renderer: WebGPURenderer, time: number) {
    if (time === this.time) return;
    this.much.forEach((m, n) => { if (!this.noted.has(n)) m.set(0, 0, 0, 0); }); this.noted.clear();
    const jump = !(time > this.time && time < this.time + 1), state = STATE.resetRendererState(renderer), pass = (at: number, pace: number) => {
      this.clock.value = at; this.pace.value = pace; this.before.value = this.now.texture; renderer.setRenderTarget(this.next); this.quad.render(renderer); [this.now, this.next] = [this.next, this.now];
    };
    try { if (jump) { pass(time - WARM, 99); for (let t = time - WARM + STRIDE; t < time - 0.01; t += STRIDE) pass(t, STRIDE); pass(time, STRIDE); } else pass(time, time - this.time); }
    finally { STATE.restoreRendererState(renderer, state); this.clock.value = time; this.time = time; this.picture.value = this.now.texture; }
  }
  dispose() { this.now.dispose(); this.next.dispose(); this.material.dispose(); }
}
