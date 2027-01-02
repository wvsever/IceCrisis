/**
 * The last pass of the picture, on WebGPU: what needs to know the light of the whole picture and how far away everything is.
 * The scene is drawn into a picture of its own, with the same four samples at each edge as before, and the materials leave their light in it on
 * the curve of the film (see film.ts). There 8 bits for each colour are enough; light that is not on the curve gets half floats. Then a few compute steps look at it:
 *  - contact: how much sky each place sees past what stands close by, at half the size, for the light of the sky only;
 *  - rays: how much sunlight the air on the way there gets between the shadows of clouds;
 *  - glare: what is brighter than snow in the sun spills over a little, as in an eye or a lens;
 *  - air: light that dust and cold air catch on the way, where a game says how much;
 *  - eye: how bright the picture is, for games in which the eye gets used to the dark.
 * One pass over the screen puts it together and develops it. It reads the points of the scene one to one, so nothing gets softer.
 */
import { AdditiveBlending, Color, CustomBlending, DepthTexture, FloatType, HalfFloatType, LinearFilter, Matrix4, NearestFilter, NoBlending, type Object3D, OneFactor, PerspectiveCamera, RedFormat, RenderTarget, Scene, UnsignedByteType, Vector2, Vector3 } from 'three';
import { type ComputeNode, LightsNode, NodeMaterial, QuadMesh, StorageTexture, type Node, type NodeBuilder, type WebGPURenderer } from 'three/webgpu';
import {
  abs, acos, clamp, cos, cross, dot, exp, float, Fn, globalId, If, instancedArray, interleavedGradientNoise, ivec2, length, log, max, min, mix, normalize, PI, pow, screenCoordinate, select, sign, sin, smoothstep, sqrt, storage, texture, textureStore, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { diffuseBounceVisibility } from '../tsl/indirect.ts';
import { dropSamples, kernel, lastWord, lightsWith, resize, whenLit } from '../gpu/three-internals.ts';
import { brightness, developed, lightOf, PARTS, setPass, skyShine, type Parts } from './film.ts';
import { Steady, type Mover, type SteadySettings } from './steady.ts';

export type { Mover } from './steady.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>; type Spot = Node<'ivec2'>;

/** The far air of a game, for the light that clouds keep out of it. A game without this has no rays. */
export interface Air {
  /** Direction to the sun, one long. */ sun: Vec3;
  /** The light of the air, `ahead` being how far you look towards the sun (-1 to 1). */ light(ahead: Float): Vec3;
  /** How much of the sun reaches a place in the world, 0 to 1. */ sunThrough(place: Vec3): Float;
  /** Share of the light that the air takes away in a metre at sea level, and how fast it clears with height. */ density: number; clears: number;
  /** Where the shadows of clouds begin and end, in metres from the eye. */ from: number; to: number;
}
/** What belongs to the look of a game. */
export interface Look {
  /** How far a surface looks around for what stands close to it, in metres. */ around: number;
  /** Light that is brighter than this spills over a little, and how much of it. Snow in the sun is about 1.4. */ dazzles: number; spills: number;
  /** Share of the picture that is a blur of itself, as in damp or dusty air. It takes the place of `spills`, and goes with `dazzles: 0`. */ washes: number;
}
/** An eye that opens in the dark. It goes half of the way, so dark rooms stay dark and open snow stays bright. */
export interface Eye { /** The light at which it changes nothing. */ usual: number; /** How much brighter it makes the picture at most. */ most: Float | number; /** How quickly it follows: share of the way in a second, roughly. */ quick: number }
export interface PictureSettings { /** All of them, unless it says otherwise. */ parts?: Partial<Parts>; air?: Air; look?: Partial<Look>; eye?: Eye;
  /** Light in the air, such as beams and the glow around lamps. */ shine?: Shine;
  /** What materials leave: their light on the curve of the film (see film.ts), or the light itself. In that case contact is off, as nothing says which share comes from the sky. */ light?: 'film' | 'linear';
  /** The film of this game: from light to the finished colour, `at` running over the picture from 0 to 1. */ film?(light: Vec3, at: Vec2): Vec3;
  /** Smooths what is left of stairs at bright edges in the finished picture. */ edges?: boolean;
  /** Room for what floats in front of the scene, such as snow in the air: see `How.over`. */ over?: boolean;
  /** Draws fewer points and builds the picture from several that follow each other: see steady.ts. Then a scene has one sample for each point. It takes the place of `edges`. */ steady?: SteadySettings;
  /** Draws the scene in half floats, also where 8 bits for each colour are enough, to measure what that costs. Light itself always gets half floats. */ fine?: boolean;
  /** Each part in a compute pass of its own with its name on it, for a timer. */ apart?: boolean }
const LOOK: Look = { around: 1.7, dazzles: 2.6, spills: 0.07, washes: 0 };
/** All parts except those that `off` names, such as the ones that a debug address turns off. */
export const partsWithout = (off: (part: keyof Parts) => boolean) => Object.fromEntries(PARTS.map((p) => [p, !off(p)])) as unknown as Parts;

/** Contact: how far a surface looks around in points of the small picture at most. */
const WIDEST = 72, SLICES = 2, STEPS = 4;
/** Sizes of the pictures of the glare: the first is a quarter of the screen on each side, and each next one half of that. */
const LEVELS = 5, WIDER = 1.05;
/** What all of them add up to for an even picture. */
const ALL = Array.from({ length: LEVELS }, (_, n) => WIDER ** n).reduce((a, b) => a + b);

/**
 * Hides the steps of a picture with 8 bits for each colour: every point rounds up or down by chance, and so often that it is right on average. What covers only
 * a part of what is behind it changes that by a part of its own steps, so there the chance is that much larger, or thin smoke would round away to nothing.
 */
const withoutSteps = (of: Node<'vec4'>, m: { transparent: boolean; blending: number; blendSrc: number; premultipliedAlpha: boolean }): Node<'vec4'> => Fn(() => {
  const c = vec4(of).toVar(), whole = m.blending === CustomBlending && m.blendSrc === OneFactor || m.premultipliedAlpha, adds = whole || m.blending === AdditiveBlending, covers = m.transparent && !whole ? max(c.a, 1 / 512) : float(1);
  // Another part of the noise than the last pass takes for the screen, or the two would add up; and for each layer another one.
  const chance = interleavedGradientNoise(screenCoordinate.xy.add(vec2(47, 17)).add(m.transparent ? vec2(c.a.mul(5113), c.g.mul(3571)) : vec2(0))) as unknown as Float, step = covers.mul(255);
  // Light that is added to what is there can't be less than none, so it is rounded here.
  return vec4(adds ? c.rgb.mul(step).add(chance).floor().div(step) : c.rgb.add(chance.sub(0.5).div(step)), c.a);
})() as unknown as Node<'vec4'>;

/** The lights of a scene, which also note how much of the light on a surface comes from the sky. */
class SkyLights extends LightsNode {
  static get type() { return 'SkyLights'; }
  override setup(builder: NodeBuilder) { noteSky(builder); return super.setup(builder); }
}
/** For the lights of a scene that has its own: lets the last pass know the light of the sky on each surface. Before they are set up. */
export function noteSky(builder: NodeBuilder) {
  // The last thing a surface does with its lights: by then the light of the sky has been added up and dimmed.
  whenLit(builder, (diffuse, specular) => { skyShine.assign(brightness(diffuse.add(specular) as Vec3)); });
}

/** Keeps a point inside the picture. */
const within = (at: Node, last: Node) => (clamp as unknown as (v: Node, a: Node, b: Node) => Spot)(at, ivec2(0), last);
/** A step that runs once for each point of a picture, in squares of eight. */
const each = (name: string, work: () => void, square = 8) => kernel(work, [square, square, 1]).setName(name) as ComputeNode;
const store = (name: string) => { const t = new StorageTexture(1, 1); t.type = HalfFloatType; t.name = name; t.generateMipmaps = false; t.minFilter = t.magFilter = LinearFilter; return t; };
/** One exact number for each point. */
const numbers = (name: string) => { const t = new StorageTexture(1, 1); t.format = RedFormat; t.type = FloatType; t.name = name; t.generateMipmaps = false; t.minFilter = t.magFilter = NearestFilter; return t; };
/** What lies further away than this many metres has no contact shadow: there the map of what stands still is enough, see still.ts. */
const LAST = 110;
interface Step { part: string; node: ComputeNode; size(w: number, h: number): [number, number] }

/**
 * Thin fog that lies in front of things. `light`: its light for a look. `covers`: how much it hides, 0 to 1, from the eye along a look up to what stands there after
 * `wall` metres. `shift`, 0 to 1, moves its steps along the look; it differs between neighbours, and 16 of them together give the finished fog.
 */
export interface Veil { light(way: Vec3): Vec3; covers(eye: Vec3, way: Vec3, wall: Float, shift: Float): Float }

const open = new WeakMap<object, Picture>();
/** Names a list of steps. The renderer puts it on their compute pass. */
const named = (id: string, steps: readonly Step[]) => Object.assign(steps.map((s) => s.node), { id });
const grouped = (steps: readonly Step[], apart: boolean) => (!steps.length ? [] : apart ? [...new Set(steps.map((s) => s.part))].map((p) => named(p, steps.filter((s) => s.part === p))) : [named('Picture', steps)]);
interface Ending { material: NodeMaterial; steps: Step[]; groups: ComputeNode[][] }

/** Light that the air sends to the eye from along a look, up to what stands there after `wall` metres. `shift` as for a `Veil`. */
export type Shine = (eye: Vec3, way: Vec3, wall: Float, shift: Float) => Vec3;
/** `render`: draws the scene in another way than all at once, into what is then the target. `seconds` since the picture before, for the eye; without it the eye is used to the light at once. */
export interface How { render?(): void; seconds?: number;
  /**
   * Things of this scene that are soft and thin, such as snow in the air. With the setting `over` they are drawn after it with one sample for each point and laid over it.
   * Four samples, as solid edges need, make them many times as dear and no better. Their materials must ask `Picture.reveals` by themselves what stands before them, and need no fog or lights.
   */
  over?: readonly Object3D[];
  /** With the setting `steady`: what moves as one piece in this scene. */ moving?: readonly Mover[] }
/** One broken point, not a number or endless, would spread over the picture through every blur. */
const sane = (v: Vec3) => { const one = (x: Node) => select((x as Float).greaterThanEqual(0).and((x as Float).lessThan(6e4)), min(x as Float, 60), 0); return vec3(one(v.x), one(v.y), one(v.z)) as unknown as Vec3; };

const LUMA = vec3(0.299, 0.587, 0.114);
export class Picture {
  /** What is on. */ readonly parts: Parts;
  private readonly air: Air | null; private readonly style: Look; private readonly settings: PictureSettings; private readonly lightOf: (left: Vec3) => Vec3; private readonly apart: boolean;
  /** Puts the renderer back as it was. */ private readonly undo: () => void; private drawing = false; private closed = false;
  private readonly scene = new RenderTarget(8, 8, { type: HalfFloatType, samples: 4, generateMipmaps: false, depthTexture: new DepthTexture(8, 8) });
  /** What is laid over the scene: its colours times how much they cover, and how much that is. */ readonly over: RenderTarget | null; private readonly none = new Scene();
  private readonly renderer: WebGPURenderer;
  /** Distance as 1 / metres: that is even over any flat surface on the screen. In the rest: how much sky (R), what the shadows of clouds take from the air (G) and the distance again (B). */
  private readonly rough = store('Contact, raw'); private readonly near = store('Contact');
  /** The distances at half the size, close together in memory, as `look` reads many of them for each point. */ private readonly spaced = numbers('Distance');
  private readonly down = Array.from({ length: LEVELS }, (_, n) => store(`Glare ${n} down`)); private readonly up = Array.from({ length: LEVELS - 1 }, (_, n) => store(`Glare ${n} up`));
  /** Half the width and height of what the camera sees at a distance of one metre; how to turn depth into 1 / metres. */
  private readonly lens = uniform(new Vector2()); private readonly depths = uniform(new Vector2()); private readonly half = uniform(new Vector2()); private readonly world = uniform(new Matrix4()); private readonly eye = uniform(new Vector3());
  private readonly steps: Step[] = [];
  private readonly quad: QuadMesh; private readonly ends = new Map<Veil | null, Ending>(); private ended: Ending | null = null;
  private readonly haze = [store('Air, raw'), store('Air')] as const; private readonly film: RenderTarget | null; private readonly smooth: QuadMesh | null; private readonly steady: Steady | null;
  /** The logarithm of the light that the eye is used to. */
  private readonly used = instancedArray(1, 'float'); private readonly follows = uniform(1); private pictures = 0;
  private readonly mist = store('Fog, raw'); private readonly fog = store('Fog'); private readonly size = new Vector2();

  constructor(renderer: WebGPURenderer, settings: PictureSettings = {}) {
    const { parts, air, look, apart = false, light = 'film', eye, shine, edges } = settings; this.settings = settings; this.lightOf = light === 'linear' ? sane : lightOf;
    if (open.has(renderer)) throw new Error('This renderer already has a last pass. Close that one first.');
    this.parts = { ...partsWithout((p) => parts?.[p] === false), ...(air ? {} : { rays: false }), ...(light === 'linear' ? { contact: false } : {}) }; this.air = air ?? null; this.style = { ...LOOK, ...look }; this.apart = apart;
    if (settings.steady && edges) throw new Error('A steady picture has no stairs left to smooth: leave out `edges`.'); if (settings.steady) this.scene.samples = 1;
    this.renderer = renderer; const small = light === 'film' && !settings.fine; if (small) this.scene.texture.type = UnsignedByteType; this.scene.texture.name = 'Scene'; this.scene.texture.minFilter = this.scene.texture.magFilter = LinearFilter;
    this.over = settings.over ? new RenderTarget(8, 8, { type: HalfFloatType, depthBuffer: false, generateMipmaps: false }) : null; if (this.over) this.over.texture.name = 'Over';
    // Only the picture with its edges smoothed is needed later on, and one depth of each point.
    dropSamples(this.scene);
    const { contact, rays, glare } = this.parts;
    if (contact) this.steps.push(this.space(), this.look());
    if (contact || rays) this.steps.push(this.calm());
    if (glare) this.steps.push(...this.spill());
    if (shine) this.steps.push(...this.soft('Air', shine, this.haze[0], this.haze[1]));
    if (eye) this.steps.push(this.meter());
    this.film = edges || settings.steady ? new RenderTarget(8, 8, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }) : null; this.smooth = edges && this.film ? new QuadMesh(this.stairs(this.film)) : null;
    this.steady = settings.steady && this.film ? new Steady(this.film, (at) => this.away(at), (at, inverse) => this.placed(at.div(this.half.mul(2)) as Vec2, inverse), this.world) : null;
    this.quad = new QuadMesh(this.ending(null).material);
    const usual = this.parts.contact ? lightsWith(renderer, () => new SkyLights()) : null, { render } = renderer;
    // Drawn past this pass a scene would end in a picture that nobody shows: a black screen without a word.
    renderer.render = (scene, camera) => { if (!this.drawing && !renderer.getRenderTarget()) throw new Error('This renderer has a last pass, so a scene for the screen is drawn with `drawScene` or `Picture.draw`.'); render.call(renderer, scene, camera); };
    this.undo = () => { usual?.(); renderer.render = render; renderer.setOutputRenderTarget(null); };
    renderer.setOutputRenderTarget(this.scene); if (light === 'film') setPass(renderer, this.parts); const { steady } = this; lastWord(renderer, steady ? (c, m) => { const t = steady.thin(c, m); return small ? withoutSteps(t, m) : t; } : small ? withoutSteps : null); open.set(renderer, this);
  }

  /** Gives back its memory and leaves the renderer as it was. Materials that were drawn before then need new programs. */
  dispose() {
    if (this.closed) return; this.closed = true; this.undo(); setPass(this.renderer, null); lastWord(this.renderer, null); open.delete(this.renderer);
    this.scene.depthTexture?.dispose(); this.scene.dispose(); this.over?.dispose(); for (const t of [this.spaced, this.rough, this.near, ...this.down, ...this.up, this.mist, this.fog, ...this.haze]) t.dispose(); this.film?.dispose(); this.steady?.dispose(); (this.smooth?.material as NodeMaterial | undefined)?.dispose(); (this.used.value as unknown as { dispose?(): void }).dispose?.();
    for (const { node } of this.steps) node.dispose(); for (const { material, steps } of this.ends.values()) { material.dispose(); for (const { node } of steps) node.dispose(); } this.ends.clear();
  }

  /** Distance of a point of the scene, as 1 / metres. */
  private away(at: Spot) { const d = texture(this.scene.depthTexture!).load(at).x; return d.mul(this.depths.x).add(this.depths.y) as unknown as Float; }
  /** For what is laid over the scene: 1 where it is nearer than what stands at this point of the screen, else 0. `ahead`: its distance along the way the camera looks, in metres. With `soft` it goes from 1 to 0 over the last so many metres, so that a cloud isn't cut off where it meets the ground or a wall. */
  reveals(ahead: Float, soft?: Float) {
    if (soft) return float(1).div(max(this.away(ivec2(screenCoordinate.xy) as unknown as Spot), 1e-5)).sub(ahead).div(max(soft, 1e-3)).clamp(0, 1) as unknown as Float;
    return select(float(1).div(max(ahead, 1e-4)).greaterThan(this.away(ivec2(screenCoordinate.xy) as unknown as Spot)), 1, 0) as unknown as Float;
  }
  /** For what is drawn in the scene: how many metres off that was which this point of the screen showed one picture ago. Null when nothing measures it. */
  before() { return this.parts.contact || this.parts.rays ? float(1).div(max(texture(this.near).load(ivec2(screenCoordinate.xy.mul(0.5)) as unknown as Spot).z, 1e-4)) as Float : null; }
  /** Where a point of the small picture lies, as the camera sees it. */
  private spot(at: Spot, inverse: Float) { return this.placed(vec2(at).mul(2).add(0.5).div(this.half.mul(2)) as Vec2, inverse); }
  /** The same for a place on the picture from 0 to 1. */
  private placed(at: Vec2, inverse: Float) { const p = at.mul(2).sub(1); return vec3(p.x.mul(this.lens.x), p.y.negate().mul(this.lens.y), -1).div(max(inverse, 1e-4)) as unknown as Vec3; }

  /** Takes the distance of one in four points apart, once. */
  private space(): Step { return { part: 'Contact', node: each('Distance', () => { textureStore(this.spaced, globalId.xy, vec4(this.away(ivec2(globalId.xy).mul(2) as unknown as Spot), 0, 0, 1)); }), size: (w, h) => [w / 2, h / 2] }; }

  /**
   * How much of the sky each place sees past what is close to it. Looks along two lines through each point, both ways, for the highest things
   * (ground truth ambient occlusion, Jimenez and others 2016). The lines turn from point to point; `calm` brings all 16 turns together again.
   */
  private look(): Step {
    const { half } = this, read = (at: Spot) => texture(this.spaced).load(at).x as unknown as Float, radius = float(this.style.around);
    const node = each('Contact', () => {
      const at = ivec2(globalId.xy).toVar() as unknown as Spot, last = ivec2(half).sub(1).toVar(), here = read(at).toVar(), seen = float(1).toVar();
      If(here.greaterThan(1 / LAST), () => {
        const p = this.spot(at, here).toVar(), eye = normalize(p.negate()).toVar();
        // The surface runs on towards the neighbour whose distance changes least. At the edge of the picture there is only one.
        const side = (x: number, y: number) => { const a = within(at.add(ivec2(x, y)), last), b = within(at.sub(ivec2(x, y)), last), u = read(a).toVar(), v = read(b).toVar(), same = (q: Spot) => select(q.x.equal(at.x).and(q.y.equal(at.y)), 1e3, 0); return select(abs(u.sub(here)).add(same(a)).lessThan(abs(v.sub(here)).add(same(b))), this.spot(a, u).sub(p), p.sub(this.spot(b, v))) as unknown as Vec3; };
        const n = normalize(cross(side(0, 1), side(1, 0))).toVar(), wide = min(radius.mul(here).mul(half.y).div(this.lens.y.mul(2)), WIDEST).toVar();
        If(wide.greaterThan(1.5), () => {
          const turn = float(at.x.add(at.y).bitAnd(3).mul(4).add(at.x.bitAnd(3))).div(16).toVar(), begin = float(at.y.sub(at.x).bitAnd(3)).add(0.5).div(4).toVar(), sum = float(0).toVar();
          for (let s = 0; s < SLICES; s++) {
            const a = turn.add(s).mul(PI.div(SLICES)).toVar(), way = vec2(cos(a), sin(a)).toVar(), dir = vec3(way.x, way.y.negate(), 0).toVar(), flat = dir.sub(eye.mul(dot(dir, eye))).toVar(), axis = normalize(cross(flat, eye)).toVar();
            const on = n.sub(axis.mul(dot(n, axis))).toVar(), long = max(length(on), 1e-4).toVar(), c = clamp(dot(on, eye).div(long), 0, 1).toVar(), lean = sign(dot(flat, on)).mul(sqrt(c.mul(c).oneMinus())).toVar();
            // `c` and `lean` are the cosine and sine of how far the surface leans. From the surface itself on; the lower of two cosines is the lower thing.
            const low = [lean.negate().toVar(), lean] as const, top = low.map((v) => v.toVar());
            for (let k = 0; k < STEPS; k++) {
              const r = begin.add(k).div(STEPS).toVar(), out = way.mul(max(r.mul(r).mul(wide), k + 1.2)).toVar();
              for (const [e, way] of [[0, 1], [1, -1]] as const) {
                const to = ivec2(vec2(at).add(out.mul(way)).round()).toVar(), q = within(to, last).toVar() as unknown as Spot, d = this.spot(q, read(q)).sub(p).toVar();
                // Nobody knows what stands outside the picture, so it hides nothing.
                const far = select(to.x.equal(q.x).and(to.y.equal(q.y)), length(d), 1e3).toVar();
                top[e]!.assign(max(top[e]!, mix(low[e]!, dot(d, eye).div(max(far, 1e-4)), smoothstep(radius, radius.mul(0.35), far))));
              }
            }
            // The part of the sky above an angle h: (c + 2h sin lean - cos(2h - lean)) / 4, with the last cosine worked out from the cosine of h.
            const part = (top: Node, side: 1 | -1) => { const t = clamp(top as Float, -1, 1).toVar(), twice = t.mul(t).mul(2).sub(1), turned = t.mul(sqrt(t.mul(t).oneMinus())).mul(2 * side); return c.add(acos(t).mul(2 * side).mul(lean)).sub(twice.mul(c).add(turned.mul(lean))).div(4); };
            sum.addAssign(long.mul(part(top[1]!, -1).add(part(top[0]!, 1))));
          }
          seen.assign(mix(clamp(sum.div(SLICES), 0.03, 1), 1, smoothstep(1 / 60, 1 / LAST, here)));
        });
      });
      textureStore(this.rough, globalId.xy, vec4(seen, 0, here, 1));
    });
    return { part: 'Contact', node, size: (w, h) => [w / 2, h / 2] };
  }

  /** Brings the turns of `look` together over four by four points of the same surface, and follows the air on the way to each place. */
  private calm(): Step {
    const { air: sky, parts: { contact, rays } } = this, node = each('Contact and rays', () => {
      const at = ivec2(globalId.xy).toVar() as unknown as Spot, last = ivec2(this.half).sub(1).toVar(), seen = float(1).toVar(), air = float(0).toVar(), here = (contact ? texture(this.spaced).load(at).x as unknown as Float : this.away(at.mul(2) as Spot)).toVar();
      // The sky and all that is far away is left at 1.
      if (contact) If(here.greaterThan(1 / LAST), () => {
        const read = (x: number, y: number) => texture(this.rough).load(within(at.add(ivec2(x, y)), last)), sum = float(0).toVar(), all = float(0).toVar();
        const lean = (x: number, y: number) => { const u = read(x, y).z.sub(here).toVar(), v = here.sub(read(-x, -y).z).toVar(); return select(v.equal(0).or(abs(u).lessThan(abs(v)).and(u.notEqual(0))), u, v).toVar(); }, right = lean(1, 0), below = lean(0, 1);
        for (let y = -2; y < 2; y++) for (let x = -2; x < 2; x++) {
          const v = read(x, y).toVar(), off = abs(v.z.sub(here).sub(right.mul(x)).sub(below.mul(y))).div(here.add(1e-5)), w = max(off.mul(-22).add(1), 0.0005).toVar();
          sum.addAssign(v.x.mul(w)); all.addAssign(w);
        }
        seen.assign(sum.div(all));
      });
      if (rays && sky) {
        // Each step counts for the share of the light that it adds to the way.
        const { from: FROM, to: TO, density: DENSITY, clears: CLEARS, sunThrough } = sky, COUNT = 7, way = this.world.mul(vec4(this.spot(at, float(1)), 0)).xyz.toVar(), long = length(way).toVar(), far = min(long.div(max(here, 1e-4)), TO).toVar(); way.divAssign(long);
        If(far.greaterThan(FROM).and(way.y.lessThan(0.5)), () => {
          const step = far.sub(FROM).div(COUNT).toVar(), begin = float(at.x.add(at.y.mul(2)).bitAnd(3)).add(0.5).div(4).toVar();
          for (let k = 0; k < COUNT; k++) {
            const t = begin.add(k).mul(step).add(FROM).toVar(), p = this.eye.add(way.mul(t)).toVar(), depth = t.mul(DENSITY).mul(exp(max(p.y, 0).mul(-CLEARS))).toVar();
            // What the haze gains here: the slope of 1 - exp(-depth²).
            air.addAssign(sunThrough(p as Vec3).oneMinus().mul(depth.mul(2).mul(exp(depth.mul(depth).negate()))).mul(DENSITY).mul(exp(max(p.y, 0).mul(-CLEARS))).mul(step));
          }
        });
      }
      textureStore(this.near, globalId.xy, vec4(seen, air, here, 1));
    });
    return { part: contact ? 'Contact' : 'Rays', node, size: (w, h) => [w / 2, h / 2] };
  }

  /**
   * Something soft along each look, at half the size: each point takes its steps at another shift, and then four by four points of the same surface are brought
   * together. Its colour goes in `rgb`, and in `a` how far the point is, as 1 / metres.
   */
  private soft(part: string, work: Shine, raw: StorageTexture, done: StorageTexture): Step[] {
    const size: Step['size'] = (w, h) => [w / 2, h / 2], first = each(part, () => {
      const at = ivec2(globalId.xy).toVar() as unknown as Spot, here = max(this.away(within(at, ivec2(this.half).sub(1)).mul(2) as Spot), 1e-4).toVar(), there = this.world.mul(vec4(this.spot(at, here as Float), 0)).xyz.toVar(), wall = length(there).toVar();
      const shift = float(at.x.add(at.y).bitAnd(3).mul(4).add(at.x.bitAnd(3))).add(0.5).div(16);
      textureStore(raw, globalId.xy, vec4(work(this.eye as unknown as Vec3, there.div(wall).toVar() as Vec3, wall as Float, shift as Float), here));
    }), calm = each(`${part}, calm`, () => {
      const at = ivec2(globalId.xy).toVar() as unknown as Spot, last = ivec2(this.half).sub(1).toVar(), read = (x: number, y: number) => texture(raw).load(within(at.add(ivec2(x, y)), last)), here = read(0, 0).w.toVar(), sum = vec3(0).toVar(), all = float(0).toVar();
      const lean = (x: number, y: number) => { const u = read(x, y).w.sub(here).toVar(), v = here.sub(read(-x, -y).w).toVar(); return select(abs(u).lessThan(abs(v)), u, v).toVar(); }, right = lean(1, 0), below = lean(0, 1);
      for (let y = -2; y < 2; y++) for (let x = -2; x < 2; x++) {
        const v = read(x, y).toVar(), w = max(abs(v.w.sub(here).sub(right.mul(x)).sub(below.mul(y))).div(here).mul(-4).add(1), 0.0005).toVar();
        sum.addAssign(v.xyz.mul(w)); all.addAssign(w);
      }
      textureStore(done, globalId.xy, vec4(sum.div(all), here));
    });
    return [{ part, node: first, size }, { part, node: calm, size }];
  }
  /** That for a point of the whole picture: of the four points around, those at the same distance count. */
  private softAt(at: Spot, from_: StorageTexture) {
    const here = max(this.away(at), 1e-4).toVar(), from = ivec2(at.x.shiftRight(1), at.y.shiftRight(1)).toVar(), f = vec2(ivec2(at.x.bitAnd(1), at.y.bitAnd(1))).mul(0.5).toVar(), last = ivec2(this.half).sub(1), sum = vec3(0).toVar(), all = float(0).toVar();
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const v = texture(from_).load(within(from.add(ivec2(x, y)), last)).toVar(), w = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).add(0.002).div(abs(v.w.sub(here)).div(here).mul(12).add(0.2));
      // Something thin that all four have missed stands nearer, and has that much less in front of it.
      sum.addAssign(v.xyz.mul(clamp(v.w.div(here), 0, 1)).mul(w)); all.addAssign(w);
    }
    return sum.div(all) as unknown as Vec3;
  }

  /** How bright the picture is, mostly in its middle, and how far the eye is used to that. */
  private meter(): Step {
    const { glare } = this.parts, from = texture(glare ? this.down[1]! : this.scene.texture), node = each('Eye', () => {
      const sum = float(0).toVar(), all = float(0).toVar();
      for (let y = 0; y < 12; y++) for (let x = 0; x < 16; x++) {
        const u = (x + 0.5) / 16, v = (y + 0.5) / 12, w = Math.exp(-3 * (((u - 0.5) * 1.3) ** 2 + ((v - 0.58) * 1.5) ** 2)), c = from.sample(vec2(u, v)).level(float(0)).rgb as unknown as Vec3;
        sum.addAssign(log(clamp(brightness(glare ? c : this.lightOf(c)), 0.004, 4)).mul(w)); all.addAssign(w);
      }
      const kept = this.used.element(0) as unknown as Float & { assign(v: Node): void }; kept.assign(mix(kept, sum.div(all), this.follows));
    }, 1);
    return { part: 'Eye', node, size: () => [1, 1] };
  }

  /** Follows bright edges in the finished picture and blurs along them. */
  private stairs(film: RenderTarget) {
    const m = new NodeMaterial(); m.name = 'Picture: edges'; m.blending = NoBlending; m.depthTest = m.depthWrite = m.fog = false;
    m.fragmentNode = Fn(() => {
      const from = texture(film.texture), e = vec2(1).div(this.half.mul(2)).toVar(), uv = screenCoordinate.xy.mul(e).toVar(), tap = (at: Node) => from.sample(at as Vec2).level(float(0)) as unknown as Vec4, l = (x: number, y: number) => tap(uv.add(e.mul(vec2(x, y)))).a.toVar();
      const c = tap(uv).toVar(), n = l(0, 1), s = l(0, -1), w = l(-1, 0), o = l(1, 0), hi = max(c.a, max(max(n, s), max(w, o))).toVar(), lo = min(c.a, min(min(n, s), min(w, o))).toVar(), out = c.rgb.toVar();
      If(hi.sub(lo).greaterThanEqual(max(0.05, hi.mul(0.13))), () => {
        const nw = l(-1, 1), ne = l(1, 1), sw = l(-1, -1), se = l(1, -1), d = vec2(nw.add(ne).sub(sw.add(se)), nw.add(sw).sub(ne.add(se))).toVar(), k = float(1).div(min(abs(d.x), abs(d.y)).add(max(nw.add(ne).add(sw).add(se).mul(0.03), 1 / 128)));
        d.assign(clamp(d.mul(k), vec2(-8), vec2(8)).mul(e)); const at = (t: number) => tap(uv.add(d.mul(t))).rgb;
        const a = at(1 / 3 - 0.5).add(at(2 / 3 - 0.5)).mul(0.5).toVar(), b = a.mul(0.5).add(at(-0.5).add(at(0.5)).mul(0.25)).toVar(), lb = dot(b, LUMA);
        out.assign(select(lb.lessThan(lo).or(lb.greaterThan(hi)), a, b));
      });
      return vec4(out, 1);
    })();
    return m;
  }

  /** Takes what dazzles, blurs it smaller and smaller, and adds it up again on the way back. */
  private spill(): Step[] {
    const { dazzles } = this.style, steps: Step[] = [], tap = (from: Node, at: Vec2) => ((from as ReturnType<typeof texture>).sample(at).level(float(0)) as unknown as Vec4).rgb as unknown as Vec3;
    const add = (to: StorageTexture, n: number, colour: (at: Vec2, point: Vec2) => Vec3) => {
      const shrink = 4 << n, node = each('Glare', () => { const size = max(this.half.mul(2 / shrink).floor(), 1).toVar(), at = vec2(globalId.xy).add(0.5).div(size).toVar(); textureStore(to, globalId.xy, vec4(colour(at as Vec2, vec2(1).div(size).toVar() as Vec2), 1)); });
      steps.push({ part: 'Glare', node, size: (w, h) => [w / shrink, h / shrink] });
    };
    const scene = texture(this.scene.texture);
    add(this.down[0]!, 0, (at, point) => {
      const sum = vec3(0).toVar(), all = float(0).toVar();
      for (const [x, y] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]] as const) {
        // Only what is bright in all colours: spray is white and blue, but it is no lamp.
        const c = this.lightOf(tap(scene, at.add(point.mul(vec2(x, y))) as Vec2)).toVar(), b = min(c.x, min(c.y, c.z)).toVar(), over = max(b.sub(dazzles), 0).toVar(), w = float(1).div(over.mul(0.15).add(1)).toVar();
        sum.addAssign(c.mul(over.div(max(b, 1e-3))).mul(w)); all.addAssign(w);
      }
      return min(sum.div(all), 14) as unknown as Vec3;
    });
    for (let n = 1; n < LEVELS; n++) { const from = texture(this.down[n - 1]!); add(this.down[n]!, n, (at, point) => tap(from, at).mul(4).add(tap(from, at.add(point.mul(0.5)) as Vec2)).add(tap(from, at.sub(point.mul(0.5)) as Vec2)).add(tap(from, at.add(point.mul(vec2(0.5, -0.5))) as Vec2)).add(tap(from, at.add(point.mul(vec2(-0.5, 0.5))) as Vec2)).div(8) as unknown as Vec3); }
    for (let n = LEVELS - 2; n >= 0; n--) {
      const from = texture(n === LEVELS - 2 ? this.down[n + 1]! : this.up[n + 1]!), own = texture(this.down[n]!);
      add(this.up[n]!, n, (at, point) => {
        const read = (x: number, y: number) => tap(from, at.add(point.mul(vec2(x, y))) as Vec2), wide = read(-2, 0).add(read(2, 0)).add(read(0, 2)).add(read(0, -2)).add(read(1, 1).add(read(-1, 1)).add(read(1, -1)).add(read(-1, -1)).mul(2)).div(12);
        return wide.mul(WIDER).add(tap(own, at)) as unknown as Vec3;
      });
    }
    return steps;
  }

  /** The last pass, with the fog of a landscape or without any. */
  private ending(veil: Veil | null) { let m = this.ends.get(veil); if (!m) { const steps = veil ? this.soft('Fog', (eye, way, wall, shift) => vec3(veil.covers(eye, way, wall, shift)) as unknown as Vec3, this.mist, this.fog) : []; this.ends.set(veil, m = { material: this.finish(veil), steps, groups: grouped([...this.steps, ...steps], this.apart) }); } return m; }
  /** Puts everything together and develops it. */
  private finish(veil: Veil | null) {
    const { air, style: { spills, washes }, settings: { shine, eye, film, edges }, parts: { contact, rays, glare, grade } } = this, m = new NodeMaterial(); m.name = 'Picture'; m.blending = NoBlending; m.depthTest = m.depthWrite = m.fog = false;
    m.fragmentNode = Fn(() => {
      const at = ivec2(screenCoordinate.xy).toVar() as unknown as Spot, left = (texture(this.scene.texture).load(at) as unknown as Vec4).toVar(), front = this.over && (texture(this.over.texture).load(at) as unknown as Vec4).toVar();
      if (front) left.assign(vec4(left.rgb.mul(front.a.oneMinus()).add(front.rgb), left.a.mul(front.a.oneMinus()).add(front.a)));
      const light = this.lightOf(left.rgb as unknown as Vec3).toVar();
      // Without rays there is nothing to do where no contact was looked for, such as in the sky.
      const nearBy = (work: () => void) => { if (contact && !rays) If(this.away(at).greaterThan(1 / LAST), work); else work(); };
      if (contact || rays) nearBy(() => {
        // Of the four points around, those at the same distance count.
        const here = this.away(at).toVar(), from = ivec2(at.x.shiftRight(1), at.y.shiftRight(1)).toVar(), f = vec2(ivec2(at.x.bitAnd(1), at.y.bitAnd(1))).mul(0.5).toVar(), last = ivec2(this.half).sub(1), sum = vec2(0).toVar(), all = float(0).toVar();
        for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
          const v = texture(this.near).load(within(from.add(ivec2(x, y)), last)).toVar(), w = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).add(0.002).div(abs(v.z.sub(here)).div(here.add(2e-4)).mul(40).add(0.05));
          sum.addAssign(v.xy.mul(w)); all.addAssign(w);
        }
        sum.divAssign(all);
        if (contact) {
          // Light also comes back out of a white corner: snow hardly darkens, a dark hull does. A little stronger than measured, as the way to the sky is only known close by.
          const see = pow(sum.x.clamp(0, 1), 1.4), pale = clamp(brightness(light), 0, 1).mul(0.8).toVar();
          // This path has only a brightness proxy for reflectance; it must not claim colour transport.
          const more = diffuseBounceVisibility(see, vec3(pale)).x;
          light.mulAssign(left.a.oneMinus().mul(more.oneMinus()).oneMinus());
        }
        if (rays && air) {
          const way = normalize(this.world.mul(vec4(this.spot(from as unknown as Spot, float(1)), 0)).xyz);
          light.subAssign(min(air.light(dot(way, air.sun) as unknown as Float).mul(sum.y).mul(0.75), light.mul(0.5)));
        }
      });
      if (veil) {
        const way = normalize(this.world.mul(vec4(this.spot(vec2(at).div(2) as unknown as Spot, float(1)), 0)).xyz).toVar() as Vec3;
        light.assign(mix(light, veil.light(way), this.softAt(at, this.fog).x) as Vec3);
      }
      if (shine) light.addAssign(this.softAt(at, this.haze[1]));
      const over = vec2(at).add(0.5).div(this.half.mul(2)).toVar() as unknown as Vec2;
      if (glare) {
        const spilled = texture(this.up[0]!).sample(over).level(float(0)).rgb as unknown as Vec3;
        // The first bit of glare around something small says how bright it is; the wide part must stay thin, or it is a veil.
        if (washes) light.assign(mix(light, spilled.div(ALL), washes) as Vec3); else light.addAssign(spilled.mul(vec3(1, 0.93, 0.84)).mul(spills));
      }
      if (eye) light.mulAssign(clamp(pow(float(eye.usual).div(exp(storage(this.used.value, 'float').toReadOnly().element(0) as unknown as Float)), 0.4), 1, eye.most as Float));
      let shown: Vec3;
      if (film) shown = film(light as unknown as Vec3, over);
      else if (grade) {
        const b = brightness(light).toVar(), tint = mix(vec3(0.95, 0.995, 1.065), vec3(1.02, 1, 0.965), smoothstep(0.06, 1.1, b));
        // A little more between dark and light around the middle, a little more colour, and white where film gives up, so snow in the sun is bright and still has its shape.
        const c = max(mix(vec3(b), light, 1.07), 0).mul(tint).toVar(), deep = c.mul(smoothstep(0.02, 0.5, b).mul(0.12).add(0.88));
        shown = min(developed(deep as unknown as Vec3).mul(1.022), 1) as unknown as Vec3;
      } else shown = developed(light as unknown as Vec3);
      // Breaks the steps of the screen in the even sky.
      const even = shown.add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(255)).toVar(); return vec4(even, edges ? dot(even, LUMA) : front ? front.a : this.steady ? 0 : 1);
    })();
    return m;
  }

  /** Draws what comes over the scene, which by then has its depths. */
  private lay(things: readonly Object3D[], camera: PerspectiveCamera) {
    const { renderer } = this, { autoClear } = renderer, colour = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha(); this.drawing = true;
    try {
      renderer.setOutputRenderTarget(this.over); renderer.setClearColor(0, 0);
      // The renderer draws any part of a scene like a scene of its own.
      (things.length ? things : [this.none]).forEach((o, n) => { renderer.autoClear = !n; renderer.render(o as Scene, camera); });
    } finally { this.drawing = false; renderer.autoClear = autoClear; renderer.setClearColor(colour, alpha); renderer.setOutputRenderTarget(this.scene); }
  }

  draw(scene: Scene, camera: PerspectiveCamera, veil: Veil | null = null, { render, seconds, over = [], moving = [] }: How = {}) {
    if (this.closed) throw new Error('This last pass is closed.');
    const end = this.ending(veil), { material, steps, groups } = end, other = end !== this.ended; this.quad.material = material; this.ended = end;
    const { renderer, size } = this, fit = (t: StorageTexture, w: number, h: number) => resize(t, Math.max(1, w), Math.max(1, h)); renderer.getDrawingBufferSize(size); const { steady } = this, share = this.settings.steady?.share() ?? 1, w = Math.max(8, Math.round(size.x * share)), h = Math.max(8, Math.round(size.y * share));
    if (other || this.scene.width !== w || this.scene.height !== h) {
      this.scene.setSize(w, h); this.over?.setSize(w, h); this.film?.setSize(w, h); const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2); this.half.value.set(w / 2, h / 2);
      fit(this.spaced, hw, hh); fit(this.rough, hw, hh); fit(this.near, hw, hh); if (this.settings.shine) for (const t of this.haze) fit(t, hw, hh); if (steps.length) { fit(this.mist, hw, hh); fit(this.fog, hw, hh); }
      for (const list of [this.down, this.up]) list.forEach((t, n) => fit(t, Math.floor(w / (4 << n)), Math.floor(h / (4 << n))));
      for (const { node, size } of [...this.steps, ...steps]) node.dispatchSize = size(w, h).map((v) => Math.ceil(Math.ceil(v) / 8));
    }
    const { near, far } = camera; this.depths.value.set((near - far) / (near * far), 1 / near);
    const later = this.over ? over.filter((o) => o.visible) : []; this.drawing = true;
    try {
      steady?.begin(camera, w, h); for (const o of later) o.visible = false; if (render) render(); else renderer.render(scene, camera);
      for (const o of later) o.visible = true; if (this.over) this.lay(later, camera);
    } finally { this.drawing = false; for (const o of later) o.visible = true; steady?.end(camera); }
    const e = camera.projectionMatrix.elements;
    this.lens.value.set(1 / e[0]!, 1 / e[5]!); this.world.value.copy(camera.matrixWorld); this.eye.value.setFromMatrixPosition(camera.matrixWorld);
    // The first pictures may still miss things, so the eye does not hold on to them.
    this.follows.value = seconds === undefined || this.pictures++ < 4 ? 1 : 1 - Math.exp(-seconds * (this.settings.eye?.quick ?? 1));
    for (const g of groups) renderer.compute(g);
    renderer.setOutputRenderTarget(null); this.drawing = true;
    try {
      if (this.film) renderer.setRenderTarget(this.film);
      this.quad.render(renderer);
      if (steady) steady.finish(renderer, camera, size.x, size.y, moving);
      else if (this.smooth) { renderer.setRenderTarget(null); this.smooth.render(renderer); }
    } finally { this.drawing = false; renderer.setRenderTarget(null); renderer.setOutputRenderTarget(this.scene); }
  }
}

/** Gives this renderer the last pass. An empty picture makes the programs now, and not when the game appears. */
export function openPicture(renderer: WebGPURenderer, settings?: PictureSettings) { const p = new Picture(renderer, settings); p.draw(new Scene(), new PerspectiveCamera()); return p; }
/** The last pass of this renderer, if it has one. */
export const pictureOf = (renderer: WebGPURenderer): Picture | null => open.get(renderer) ?? null;
/** Draws a scene as the picture that is seen, with the last pass if there is one. */
export function drawScene(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, veil: Veil | null = null, how?: How) { const p = pictureOf(renderer); if (p) p.draw(scene, camera, veil, how); else renderer.render(scene, camera); }
