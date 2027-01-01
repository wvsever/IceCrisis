/**
 * Water that answers: waves that something in the water presses up, that cross each other and come back from ice and walls, and the foam that is left behind.
 * The graphics card works it out in a square that goes along with the camera, in fixed steps, whatever the frame rate. It is only a look: the rules know
 * nothing of it. WebGPU only, as WebGL 2 has no compute passes; there a game draws its own simpler trail.
 */
import { HalfFloatType, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, Vector2, Vector4, type Vector3 } from 'three';
import { StorageTexture, type ComputeNode, type Node, type WebGPURenderer } from 'three/webgpu';
import { abs, clamp, exp, float, floor, Fn, globalId, If, ivec2, length, Loop, max, min, mix, select, smoothstep, texture, textureLoad, textureStore, uniform, uniformArray, uvec2, vec2, vec4 } from 'three/tsl';
import { isNative } from '../gpu/three-internals.ts';
import type { Releasable } from '../contracts/memory.ts';

type Vec2 = Node<'vec2'>; type Float = Node<'float'>; type Vec4 = Node<'vec4'>;

/** Steps in a second; each is done in two halves. More than `MOST` in one picture are left out, so a slow computer does not become slower. */
const RATE = 60, MOST = 4, HALF = 1 / RATE / 2;
const DROPS = 8;

/** Something in the water, such as a boat or a swimmer. The names with `old` are for the last step; whoever makes it sets them to its place. */
export interface Body { x: number; z: number; /** The way it heads, one long. */ fx: number; fz: number; oldX: number; oldZ: number; /** How hard it works the water, 0 to 1. */ much: number; /** Metres per second to its left. */ slip: number; /** Whether it touches the water. */ wet: boolean }
/** A place in the water as seen from a body: metres ahead of its middle and to its side. */
export interface Beside { ahead: Float; side: Float; much: Float; slip: Float }
/** What a body does there: the height at which it holds the water and how firmly (0 to 1), white water, and air under it. */
export interface Touch { height: Float; hold: Float; foam: Float; air: Float }
/** The water at one point, and what `coast` said there. */
export interface Stirred { p: Vec2; height: Float; speed: Float; foam: Float; coast: Vec4 }
/** Who does the work on the graphics card: the renderer, or whatever a game keeps between. */
export type Worker = Pick<WebGPURenderer, 'compute'>;
export interface LiveOptions {
  /** Points on each side, a multiple of 8, and metres between them. */ size: number; cell: number;
  /** Metres per second that waves run. Above 80 times `cell` the steps are too long for them. */ run: number;
  /** 1 in open water, 0 in ice, stone and hulls. It is asked in a compute program, so a read has to name its level. */ open?(p: Vec2): Float;
  /** In place of `open`, where it is a lot of work to find: it is asked once for each point in a step, and kept. x: as `open`; the others are for `stir`. */ coast?(p: Vec2): Vec4;
  /** What else moves the water: how much height, speed upwards and foam a point gets in one whole step. */ stir?(at: Stirred): { height: Float; speed: Float; foam: Float };
  /** Bodies at most, what they do, and how far from them: metres along around `middle`, and to each side. Leave all three out where nothing calls `press`. */ bodies?: number; touch?(at: Beside): Touch; reach?: { middle: number; along: number; aside: number };
  /** Metres that the square lies ahead of what the camera looks at. */ lead: number;
  /** Metres from there within which the waves have a shape, from whole to none. */ shaped: readonly [number, number];
}

const picture = (size: number, mips: boolean) => {
  const t = new StorageTexture(size, size); t.format = RGBAFormat; t.type = HalfFloatType; t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter;
  t.generateMipmaps = mips; t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter; if (mips) t.anisotropy = 8; return t;
};
/** White water on the surface: it tears into lace as it gets old. `white`: the foam of `seen`; `covered`: see `lace` in surface.ts. */
export const tornFoam = (white: Float, covered: (share: Float) => Float): Float => covered(min(white.mul(0.8), 0.9)).mul(smoothstep(0.03, 0.3, white)).mul(white.mul(0.3).add(0.6)).min(0.92);
/** Whether this renderer can have live water. */
export const canLive = isNative;

export class LiveWater implements Releasable {
  // The pictures repeat over the world, and each point stands for the one place in the square that falls on it. So nothing has to be moved along.
  /** Height, speed upwards, foam, and air under water. */
  private readonly a: StorageTexture; private readonly b: StorageTexture;
  /** For the look of the water: slope along x and z, foam, air. */
  private readonly look: StorageTexture;
  private readonly middle = uniform(new Vector2()); private readonly before = uniform(new Vector2(1e5, 1e5)); private readonly part = uniform(0);
  private readonly at = [] as Vector4[]; private readonly how = [] as Vector4[]; private readonly from = [] as Vector4[];
  private readonly drops = Array.from({ length: DROPS }, () => new Vector4());
  private readonly near = uniform(new Vector2());
  private readonly hulls = new Set<Body>(); private readonly falling: number[][] = [];
  private readonly steps: ComputeNode[]; private readonly finish: ComputeNode;
  private readonly o: LiveOptions; private due = 0; private fresh = true;
  /** What `coast` says, for the points of `a`. */
  private readonly shore: StorageTexture | null = null; private readonly survey: ComputeNode | null = null;

  constructor(options: LiveOptions) {
    const { size, bodies = 0 } = this.o = options; if (size % 8) throw new Error(`Live water has ${size} points on a side, which is not a multiple of 8`); if (options.run > 80 * options.cell) throw new Error(`Waves of ${options.run} metres per second are too fast for points ${options.cell} metres apart`);
    for (let n = 0; n < bodies; n++) { this.at.push(new Vector4()); this.how.push(new Vector4(-1)); this.from.push(new Vector4()); }
    if (!options.open === !options.coast) throw new Error('Live water needs either open or coast');
    if (options.coast) { this.shore = picture(size, false); this.survey = this.chart(this.shore, options.coast); }
    this.a = picture(size, false); this.b = picture(size, false); this.look = picture(size, true);
    this.steps = [this.step(this.a, this.b), this.step(this.b, this.a)]; this.finish = this.paint();
  }

  /** Place in the world of a point, in whole points. */
  private place(i: Vec2, middle: Vec2) { const SIZE = this.o.size; const d = i.sub(middle).add(SIZE / 2); return middle.add(d.sub(floor(d.div(SIZE)).mul(SIZE))).sub(SIZE / 2); }

  private chart(to: StorageTexture, coast: (p: Vec2) => Vec4) {
    const { size: SIZE, cell: CELL } = this.o;
    return Fn(() => { textureStore(to, uvec2(globalId.xy), coast(this.place(vec2(globalId.xy), this.middle).add(0.5).mul(CELL).toVar())).toWriteOnly(); })().compute([SIZE / 8, SIZE / 8], [8, 8]).setName('Live water: coast') as unknown as ComputeNode;
  }
  private step(from: StorageTexture, to: StorageTexture) {
    const { size: SIZE, cell: CELL, run: RUN, bodies = 0, touch, reach, stir } = this.o, shore = this.shore;
    const list = (of: Vector4[]) => uniformArray<'vec4'>(of.length ? of : [new Vector4()], 'vec4'), boats = list(this.at), how = list(this.how), was = list(this.from), drops = uniformArray<'vec4'>(this.drops, 'vec4');
    return Fn(() => {
      const i = vec2(globalId.xy).toVar(), cell = this.place(i, this.middle).toVar(), old = this.place(i, this.before), p = cell.add(0.5).mul(CELL).toVar();
      const spot = (x: number, y: number) => ivec2(i).add(ivec2(x + SIZE, y + SIZE)).mod(ivec2(SIZE)), read = (x: number, y: number) => textureLoad(from, spot(x, y)) as unknown as Vec4;
      const coast = shore ? (textureLoad(shore, spot(0, 0)) as unknown as Vec4).toVar() : null;
      /** 1 in open water, 0 in ice, stone, hulls and piles. */
      const open = (x: number, y: number) => (shore ? (textureLoad(shore, spot(x, y)) as unknown as Vec4).x : this.o.open!(p.add(vec2(x * CELL, y * CELL))));
      const s = read(0, 0).toVar(), l = read(-1, 0).toVar(), r = read(1, 0).toVar(), u = read(0, -1).toVar(), d = read(0, 1).toVar(), c1 = read(-1, -1), c2 = read(1, -1), c3 = read(-1, 1), c4 = read(1, 1);
      const free = (coast ? coast.x : open(0, 0)).toVar(), ol = open(-1, 0).toVar(), or = open(1, 0).toVar(), ou = open(0, -1).toVar(), od = open(0, 1).toVar();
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

      if (bodies && touch && reach) Loop(bodies, ({ i: n }) => {
        const body = boats.element(n).toVar(), look = how.element(n).toVar();
        If(look.x.greaterThanEqual(0), () => {
          const away = p.sub(mix(was.element(n).xy, body.xy, this.part)).toVar(), ahead = away.dot(body.zw).toVar(), side = away.x.mul(body.w).sub(away.y.mul(body.z)).toVar();
          If(abs(ahead.sub(reach.middle)).lessThan(reach.along).and(abs(side).lessThan(reach.aside)), () => {
            const does = touch({ ahead, side, much: look.x, slip: look.y }), hold = does.hold.toVar();
            h.assign(mix(h, does.height, hold)); v.mulAssign(hold.oneMinus()); foam.assign(max(foam, does.foam)); air.assign(max(air, does.air));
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
      if (stir) { const more = stir({ p, height: h, speed: v, foam, coast: coast ?? vec4(free, 0, 0, 0) }), dh = more.height.toVar(), dv = more.speed.toVar(), df = more.foam.toVar(); h.addAssign(dh.mul(0.5)); v.addAssign(dv.mul(0.5)); foam.addAssign(df.mul(0.5)); }
      // Below the ice the water goes on a little, so its slope is right at the edge.
      const calm = l.x.add(r.x).add(u.x).add(d.x).mul(0.245); h.assign(mix(calm, h, free)); v.mulAssign(free); foam.mulAssign(free);
      // It runs out at the rim of the square, and starts anew where the square has just arrived.
      const rim = max(abs(cell.x.sub(this.middle.x)), abs(cell.y.sub(this.middle.y))).div(SIZE / 2), keep = smoothstep(1, 0.93, rim).mul(0.1).add(0.9).mul(select(cell.sub(old).abs().dot(vec2(1)).lessThan(0.5), 1, 0));
      textureStore(to, uvec2(globalId.xy), vec4(clamp(h, -1, 1), clamp(v, -8, 8), clamp(foam, 0, 1.3), air).mul(keep)).toWriteOnly();
    })().compute([SIZE / 8, SIZE / 8], [8, 8]).setName('Live water: step') as unknown as ComputeNode;
  }
  private paint() {
    const { size: SIZE, cell: CELL } = this.o;
    return Fn(() => {
      const i = ivec2(globalId.xy), read = (x: number, y: number) => textureLoad(this.a, i.add(ivec2(x + SIZE, y + SIZE)).mod(ivec2(SIZE))) as unknown as Vec4;
      const s = read(0, 0).toVar(), slope = vec2(read(1, 0).x.sub(read(-1, 0).x), read(0, 1).x.sub(read(0, -1).x)).div(2 * CELL);
      textureStore(this.look, uvec2(globalId.xy), vec4(slope, s.z, s.w)).toWriteOnly();
    })().compute([SIZE / 8, SIZE / 8], [8, 8]).setName('Live water: look') as unknown as ComputeNode;
  }

  /** The square lies mostly before the camera, where there is something to see. */
  aim(eye: Vector3, focus: Vector3, seconds: number) {
    const { lead } = this.o, x = focus.x - eye.x, z = focus.z - eye.z, k = lead / Math.max(1, Math.hypot(x, z)); this.centre(focus.x + x * k, focus.z + z * k); this.near.value.set(focus.x, focus.z); this.due += seconds;
  }
  /** Lays the middle of the square there. For a game that counts the steps itself, with `advance` and `show`, so that the same game gives the same water. */
  centre(x: number, z: number) { const { cell: CELL } = this.o; this.middle.value.set(Math.round(x / CELL), Math.round(z / CELL)); this.near.value.set(x, z); }
  /** Says where a body is now; once for every picture. */
  press(h: Body) { this.hulls.add(h); }
  /** Something falls into the water: `wide` metres across, and `power` metres per second. */
  drop(x: number, z: number, wide: number, power: number) { if (this.falling.length < DROPS) this.falling.push([x, z, wide, power]); }
  /** Whether foam that is made here now will be in the square for some time. */
  covers(x: number, z: number) { const { size: SIZE, cell: CELL } = this.o, m = this.middle.value; return Math.max(Math.abs(x / CELL - m.x), Math.abs(z / CELL - m.y)) < SIZE * 0.46; }

  /** Starts with still water, as when another place is shown. */
  still() { this.before.value.set(1e5, 1e5); }

  /** Goes on to the present. */
  run(renderer: Worker) { let n = Math.floor(this.due * RATE); this.due -= n / RATE; n = Math.min(MOST, n); this.advance(renderer, n); if (n || this.fresh) this.show(renderer); }

  /** So many steps of 1/60 second. */
  advance(renderer: Worker, n = 1) {
    if (n) {
      const list = [...this.hulls]; this.how.forEach((v, k) => {
        const o = list[k]; if (!o?.wet) { v.x = -1; return; }
        if (Math.hypot(o.x - o.oldX, o.z - o.oldZ) > 12) { o.oldX = o.x; o.oldZ = o.z; }
        this.at[k]!.set(o.x, o.z, o.fx, o.fz); this.from[k]!.set(o.oldX, o.oldZ, 0, 0); v.set(o.much, o.slip, 0, 0);
      });
      this.drops.forEach((v, k) => { const o = this.falling[k]; if (o) v.set(o[0]!, o[1]!, o[2]!, o[3]!); else v.w = 0; }); this.falling.length = 0;
      if (this.survey) renderer.compute(this.survey);
      for (let k = 0; k < n * 2; k++) { this.part.value = (k + 1) / (n * 2); renderer.compute(this.steps[k % 2]!); this.before.value.copy(this.middle.value); if (!k) for (const v of this.drops) v.w = 0; }
      for (const o of list) { o.oldX = o.x; o.oldZ = o.z; }
    }
    this.hulls.clear();
  }
  /** Makes the picture that `seen` reads. Call it after the last step before the water is drawn. */
  show(renderer: Worker) { this.fresh = false; renderer.compute(this.finish); }
  /** All work for the graphics card by name, for a game that keeps account of it. */
  get programs(): Readonly<Record<string, ComputeNode>> { return { ...(this.survey && { coast: this.survey }), first: this.steps[0]!, second: this.steps[1]!, show: this.finish }; }

  /** Height at a place in the world, for a vertex shader. Only waves near by have a shape; farther away there are too few points for it. */
  readonly height = (p: Vec2): Float => { const d = abs(p.sub(this.near)), [whole, none] = this.o.shaped; return (texture(this.a, p.div(this.o.size * this.o.cell)).level(float(0)) as unknown as Vec4).x.mul(smoothstep(none, whole, max(d.x, d.y))); };
  /** Slope along x and z, foam and air at a place in the world. */
  readonly seen = (p: Vec2): Vec4 => { const { size: SIZE, cell: CELL } = this.o, d = abs(p.div(CELL).sub(this.middle)), inside = smoothstep(SIZE / 2, SIZE * 0.46, max(d.x, d.y)); return (texture(this.look, p.div(SIZE * CELL)) as unknown as Vec4).mul(inside); };

  dispose() { for (const t of [this.a, this.b, this.look, this.shore]) t?.dispose(); for (const c of Object.values(this.programs)) c.dispose(); }
}
