/**
 * What the light needs to know about the scenery that stays where it is. It is drawn once, when a course has been built, and again
 * when part of it has come down: a shadow map for the whole course, and a map of how much sky the ground can see.
 */
import {
  DepthTexture, DoubleSide, HalfFloatType, LessDepth, LessEqualCompare, LinearFilter, Matrix4, NoBlending, OrthographicCamera, RenderTarget, RGBAFormat, Vector3, WebGPUCoordinateSystem,
  type Camera, type DirectionalLight, type Object3D, type Scene, type Texture,
} from 'three';
import { NodeMaterial, QuadMesh, RendererUtils, ShadowNode, type Node, type NodeFrame, type WebGPURenderer } from 'three/webgpu';
import {
  builtinAOContext, exp, float, Fn, frontFacing, If, length, max, mix, normalWorldGeometry, positionWorld, select, shadowPositionWorld, smoothstep, texture, uniform, uv, vec2, vec4,
} from 'three/tsl';
import { Kept } from './kept.ts';

/** What the maps need to know of a course: how long it is, and where a place beside its middle lies. */
export interface Along { readonly LENGTH: number; pointAt(s: number, side: number): { readonly x: number; readonly z: number } }

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;

/** The shadow map holds two pictures: the course with fine points, and below it all land up to the mountains with coarse ones. */
const SIZE = 4096, FINE = 3072;
/** How far a surface looks up along its normal and towards the sun, in metres, before it can be in shade. It keeps snow from shading itself. */
const LIFT = 0.13, FAR_LIFT = 1.5;
/** The corner and size of the map of the sky in the world, and its points. The same land as the pack ice. */
const LAND = { x: -188, z: -152, w: 375, h: 295 } as const, POINTS = { w: 1536, h: 1208 } as const;
/** Things whose lowest part hangs higher than this over the ground stand on nothing: a crane, a gantry, an arch. */
const HANGS = 1.6;

/** The types that come with three.js leave out the scene. */
const STATE = RendererUtils as unknown as { resetRendererAndSceneState(r: WebGPURenderer, s: Scene): object; restoreRendererAndSceneState(r: WebGPURenderer, s: Scene, state: object): void };

/** One look at the sun through one of the two pictures. `at` brings a place in the world to the picture. */
interface View { camera: OrthographicCamera; from: number; tall: number; at: Matrix4 }

/** Draws what stands still, without anything that comes and goes. */
export class Still {
  readonly shadows: RenderTarget;
  /** Whether something has changed since the last time. */
  due = true;
  private sky = true;
  private readonly views: [View, View];
  /** Goes up whenever the scenery changes. */
  version = 0;
  readonly things = new Set<Object3D>(); private readonly far = new Set<Object3D>();
  private readonly ground: Object3D;
  private open: RenderTarget | null = null;

  constructor(course: Along, sun: Vector3, ground: Object3D) {
    this.ground = ground;
    const depth = new DepthTexture(SIZE, SIZE); depth.name = 'Still shadows'; depth.compareFunction = LessEqualCompare; depth.minFilter = depth.magFilter = LinearFilter;
    this.shadows = new RenderTarget(SIZE, SIZE, { count: 0, depthTexture: depth });
    // As the sun sees the course: `u` to the right and `v` up in its picture.
    const right = new Vector3(0, 1, 0).cross(sun).normalize(), up = sun.clone().cross(right), box = [Infinity, -Infinity, Infinity, -Infinity], p = new Vector3();
    for (let s = 0; s < course.LENGTH; s += 2) for (const side of [-42, 42]) for (const y of [-1, 22]) {
      const { x, z } = course.pointAt(s, side), u = p.set(x, y, z).dot(right), v = p.dot(up);
      box[0] = Math.min(box[0]!, u); box[1] = Math.max(box[1]!, u); box[2] = Math.min(box[2]!, v); box[3] = Math.max(box[3]!, v);
    }
    const view = ([a, b, c, d]: number[], from: number, tall: number): View => {
      const camera = new OrthographicCamera(a, b, d, c, 1, 1700); camera.position.copy(sun).multiplyScalar(850); camera.up.copy(up); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
      return { camera, from, tall, at: new Matrix4() };
    };
    this.views = [view(box, 0, FINE), view([-620, 620, -310, 400], FINE, SIZE - FINE)];
  }

  /** `things`: what stands still from now on. `far`: what also throws a shadow here though it does not in the map around the player. */
  add(things: readonly Object3D[], far: readonly Object3D[] = []) { for (const o of things) this.things.add(o); for (const o of far) this.far.add(o); this.due = this.sky = true; this.version++; }
  /** Part of the scenery has come down or is back. The sky over the ground hardly changes, so only the shadows are drawn again. */
  changed() { this.due = true; this.version++; }
  /** Where the two pictures are. Known before the first drawing, so the materials can be made. */
  aim(renderer: WebGPURenderer) {
    const { coordinateSystem } = renderer, half = coordinateSystem === WebGPUCoordinateSystem ? 1 : 0.5;
    for (const { camera, at, from, tall } of this.views) {
      camera.coordinateSystem = coordinateSystem; camera.updateProjectionMatrix();
      // From -1..1 to the place in the whole map, counted from the top. Depth is 0..1 on one kind of graphics and -1..1 on the other.
      at.set(0.5, 0, 0, 0.5, 0, -0.5 * tall / SIZE, 0, (from + tall / 2) / SIZE, 0, 0, half, 1 - half, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    }
    return [this.views[0].at, this.views[1].at] as const;
  }
  /** How much sky the ground sees; see `openness`. */
  get seen(): Texture | null { return this.open?.texture ?? null; }

  draw(renderer: WebGPURenderer, scene: Scene) {
    this.due = false;
    const state = STATE.resetRendererAndSceneState(renderer, scene), auto = scene.matrixWorldAutoUpdate, hidden: Object3D[] = [];
    scene.matrixWorldAutoUpdate = false;
    const hide = (o: Object3D) => { if (o.visible) { o.visible = false; hidden.push(o); } };
    for (const o of scene.children) if (!this.things.has(o)) hide(o);
    for (const root of this.things) root.traverse((o) => { if (o.userData.moves) hide(o); });
    const draw = (camera: Camera, material: NodeMaterial) => { scene.overrideMaterial = material; renderer.render(scene, camera); };
    renderer.setRenderObjectFunction(((object: Object3D, ...rest: unknown[]) => { if (object.castShadow || this.far.has(object)) (renderer.renderObject as (...a: unknown[]) => void)(object, ...rest); }) as never);
    try {
      renderer.setClearColor(0, 0); renderer.setRenderTarget(this.shadows);
      for (const { camera, from, tall } of this.views) { this.shadows.viewport.set(0, from, SIZE, tall); draw(camera, SHADE); renderer.autoClear = false; }
      renderer.autoClear = true;
      if (this.sky) { this.sky = false; this.survey(renderer, scene, hidden, draw); }
    } finally {
      for (const o of hidden) o.visible = true;
      scene.matrixWorldAutoUpdate = auto; STATE.restoreRendererAndSceneState(renderer, scene, state);
    }
  }

  /** Looks straight down on the land three times, for the ground, the top and the underside of what is on it, and works out from these heights how much sky each place sees. */
  private survey(renderer: WebGPURenderer, scene: Scene, hidden: Object3D[], draw: (camera: Camera, material: NodeMaterial) => void) {
    const heights = [0, 1, 2].map(() => new RenderTarget(POINTS.w, POINTS.h, { type: HalfFloatType, format: RGBAFormat, generateMipmaps: false }));
    const down = new OrthographicCamera(-LAND.w / 2, LAND.w / 2, LAND.h / 2, -LAND.h / 2, 1, 200);
    down.position.set(LAND.x + LAND.w / 2, 100, LAND.z + LAND.h / 2); down.up.set(0, 0, -1); down.lookAt(down.position.x, 0, down.position.z); down.updateMatrixWorld();
    const others = [...this.things].filter((o) => o !== this.ground), shown = others.map((o) => o.visible), look = (n: number, lowest = false) => {
      renderer.setClearColor(0, 0); renderer.setRenderTarget(heights[n]!);
      // With near and far exchanged the lowest things are in front.
      down.near = lowest ? 200 : 1; down.far = lowest ? 1 : 200; down.updateProjectionMatrix(); draw(down, HEIGHT);
    };
    for (const o of others) o.visible = false;
    look(0);
    others.forEach((o, n) => { o.visible = shown[n]!; }); if (this.ground.visible) { this.ground.visible = false; hidden.push(this.ground); }
    look(1); look(2, true);

    scene.overrideMaterial = null; renderer.setRenderObjectFunction(null as never); renderer.setClearColor(0, 1);
    const solid = new RenderTarget(POINTS.w, POINTS.h, { type: HalfFloatType, depthBuffer: false, generateMipmaps: false }), quad = new QuadMesh(HEIGHT), pass = (to: RenderTarget, node: Node) => {
      const m = new NodeMaterial(); m.fragmentNode = node; m.blending = NoBlending; m.depthTest = m.depthWrite = m.fog = false; quad.material = m; renderer.setRenderTarget(to); quad.render(renderer); m.dispose();
    };
    const [ground, top, under] = heights.map((t) => texture(t.texture));
    // Where the lowest thing faces up, it is the skin of something without a bottom, such as the glacier, and that stands on the ground.
    // Red: what stands there; the ground where something only hangs over it. Green: how thick that is. Blue: its underside. Alpha: the ground, or the sea.
    pass(solid, Fn(() => {
      const g = max(ground!.x, 0).toVar(), there = top!.w.greaterThan(0.5), hangs = there.and(under!.x.greaterThan(g.add(HANGS))).and(under!.y.lessThan(0.5)).toVar();
      return vec4(select(there.and(hangs.not()), max(top!.x, g), g), select(hangs, smoothstep(0.3, 2, top!.x.sub(under!.x)), 0), under!.x, g);
    })());
    const old = this.open; this.open = new RenderTarget(POINTS.w, POINTS.h, { type: HalfFloatType, depthBuffer: false, generateMipmaps: false });
    pass(this.open, Fn(() => {
      const at = uv().toVar(), read = (p: Vec2) => texture(solid.texture, p).level(float(0)), here = read(at as Vec2).toVar(), sky = float(0).toVar(), cover = float(0).toVar(), low = here.w.toVar();
      const TURNS = 12, STEPS = [0.3, 0.8, 1.9, 4.2, 8.5];
      for (let n = 0; n < TURNS; n++) {
        const a = ((n + 0.5) / TURNS) * Math.PI * 2, rise = float(0).toVar();
        for (const step of STEPS) {
          const r = step * (n % 2 ? 1.3 : 1), there = read(at.add(vec2(Math.cos(a) * r / LAND.w, Math.sin(a) * r / LAND.h)) as Vec2).toVar();
          rise.assign(max(rise, there.x.sub(here.x).div(r)));
          if (step < 1) low.assign(low.min(there.w));
          // What hangs overhead takes away the part of the sky that lies behind it.
          if (step > 1) { const c = max(there.z.sub(here.x), 0.5); cover.addAssign(there.y.mul(float(r * r).div(c.mul(c).add(r * r)))); }
        }
        // The part of the light from an even sky that a wall of this slope leaves.
        sky.addAssign(float(1).div(rise.mul(rise).add(1)));
      }
      return vec4(sky.div(TURNS).mul(cover.div(TURNS * 3).clamp(0, 0.85).oneMinus()), low, here.x, 1);
    })());
    for (const t of [...heights, solid]) t.dispose();
    // This runs in the middle of a frame, and what was drawn before it in that frame still reads the old picture.
    if (old) setTimeout(() => old.dispose(), 1000);
  }
}

const SHADE = new NodeMaterial(); SHADE.name = 'Still shadow'; SHADE.colorNode = vec4(0, 0, 0, 1); SHADE.blending = NoBlending; SHADE.fog = false; (SHADE as unknown as { isShadowPassMaterial: boolean }).isShadowPassMaterial = true;
const HEIGHT = new NodeMaterial(); HEIGHT.name = 'Heights'; HEIGHT.fragmentNode = vec4(positionWorld.y, select(frontFacing, 1, 0), 0, 1); HEIGHT.blending = NoBlending; HEIGHT.side = DoubleSide; HEIGHT.fog = false; HEIGHT.depthFunc = LessDepth;

/** Off, to measure what it gives: `?debug&kept=0`. The map around the player is then drawn anew with everything in it. */
export const KEPT = { on: true };
/** Shadows of the sun: from a fine map that moves along with the player, with everything in it, and beyond that from the map of what stands still. */
export class SunShadow extends ShadowNode {
  private readonly still: Still;
  constructor(sun: DirectionalLight, still: Still) { super(sun); this.still = still; }

  updateBefore(frame: NodeFrame) {
    // While programs are only being made there is nothing to draw yet.
    const renderer = frame.renderer as WebGPURenderer & { _precompilationState: unknown };
    if (renderer._precompilationState !== null) return false;
    // Everything drawn in between leaves its own scene in `frame`, down to the empty one of a single picture.
    const { scene, camera } = frame, back = () => { frame.scene = scene; frame.camera = camera; };
    if (this.still.due) { this.still.draw(renderer, scene!); back(); }
    const done = super.updateBefore(frame); back(); return done;
  }

  private kept: Kept | null = null;
  renderShadow(frame: NodeFrame) {
    const renderer = frame.renderer as WebGPURenderer, light = this.light as DirectionalLight, mine = this as unknown as { shadowMap: RenderTarget; getShadowRenderObjectFunction(r: WebGPURenderer, s: object): (o: Object3D, ...rest: unknown[]) => void };
    if (!KEPT.on || !(renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend) return (ShadowNode.prototype as unknown as { renderShadow(f: NodeFrame): void }).renderShadow.call(this, frame);
    const { x: size } = light.shadow.mapSize; mine.shadowMap.setSize(size, size);
    this.kept ??= new Kept(this.still.things, light.position.clone().sub(light.target.position).normalize(), size);
    this.kept.render(renderer, frame.scene as Scene, light, mine.shadowMap, mine.getShadowRenderObjectFunction(renderer, light.shadow), this.still.version);
  }

  setupShadowFilter(builder: { renderer: WebGPURenderer }, inputs: { filterFn(i: object): Float; shadowCoord: Vec3; depthTexture: Texture }) {
    const { shadowCoord: near, filterFn, depthTexture } = inputs, wider = (this.light as DirectionalLight).shadow.camera, across = 0.5 / (wider.right - wider.left) / 1.37, [fine, coarse] = this.still.aim(builder.renderer).map((m) => uniform(m)), map = this.still.shadows.depthTexture!;
    // A function of its own: three.js keeps what this returns for all materials, and steps outside a function would be missing in all but the first.
    return Fn(() => {
      // 1 in the middle of the near map and 0 at its edge, so the two run into each other. Read by one of them alone outside that strip.
      const edge = near.xy.sub(0.5).abs().toVar(), close = smoothstep(0.42, 0.49, max(edge.x, edge.y)).oneMinus().mul(select(near.z.lessThanEqual(1), 1, 0)).toVar(), lit = float(1).toVar();
      // Only water asks from another place than its own (see water.ts): the farther away, the softer the edges.
      const apart = length((shadowPositionWorld as Vec3).sub(positionWorld)).toVar();
      If(close.lessThan(1), () => {
        // Lifted off the side that is seen: a hull or a sail that shows both sides has its normal on one of them only.
        const n = normalWorldGeometry, up = select(frontFacing, n, n.negate()).toVar(), at = fine!.mul(vec4((shadowPositionWorld as Vec3).add(up.mul(LIFT)), 1)).xyz.toVar();
        const inside = at.x.greaterThan(0.002).and(at.x.lessThan(0.998)).and(at.y.greaterThan(0.002)).and(at.y.lessThan(FINE / SIZE - 0.002));
        at.assign(select(inside, at, coarse!.mul(vec4((shadowPositionWorld as Vec3).add(up.mul(FAR_LIFT)), 1)).xyz));
        const wide = apart.mul(3).add(1).div(SIZE).toVar();
        const read = (x: number, y: number) => (texture(map, at.xy.add(vec2(x, y).mul(wide))) as unknown as { compare(z: Node): Float }).compare(at.z.sub(0.00006));
        // Four soft reads in a turned square: an edge of three to four points without a pattern.
        lit.assign(read(-0.45, -1.3).add(read(1.3, -0.45)).add(read(0.45, 1.3)).add(read(-1.3, 0.45)).mul(0.25));
      });
      If(close.greaterThan(0), () => {
        const read = (x: number, y: number) => (texture(depthTexture, near.xy.add(vec2(x, y).mul(apart.mul(across)))) as unknown as { compare(z: Node): Float }).compare(near.z);
        If(apart.greaterThan(0.01), () => { lit.assign(mix(lit, read(-0.45, -1.3).add(read(1.3, -0.45)).add(read(0.45, 1.3)).add(read(-1.3, 0.45)).mul(0.25), close)); }).Else(() => { lit.assign(mix(lit, filterFn(inputs), close)); });
      });
      return lit;
    })();
  }
}

/** Shared by all courses, as the materials are; it reads the map of the course that is being shown. */
const blank = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }), open = texture(blank.texture), known = uniform(0);
/**
 * How much light of the sky reaches a surface, 0 to 1, by what stands around it: the ground darkens at the foot of a house, and a wall
 * darkens towards the ground. One read of one map. Every solid material gets this by itself, see `shadeEverything`.
 */
export const openness: () => Float = Fn(() => {
  const p = positionWorld, at = vec2(p.x.sub(LAND.x).div(LAND.w), p.z.sub(LAND.z).div(LAND.h)).toVar(), read = open.sample(at).level(float(0)).toVar();
  const foot = exp(max(p.y.sub(read.y), 0).mul(-1.3)).mul(0.5).oneMinus(), edge = max(at.x.sub(0.5).abs(), at.y.sub(0.5).abs());
  // What hangs over the place that was measured, such as a roof edge or the top of an arch, sees all of the sky. Light also comes back from the snow, so nothing turns black.
  const flat = mix(read.x.mul(read.x.sqrt()).mul(0.72).add(0.28), 1, smoothstep(1, 2.5, p.y.sub(read.z)));
  const seen = mix(foot, flat, smoothstep(0.25, 0.75, normalWorldGeometry.y));
  return mix(1, seen, smoothstep(0.47, 0.495, edge).oneMinus().mul(known));
});
let shadeAll: ReturnType<typeof builtinAOContext> | null = null;
/** Lets every material with light on it use `openness`. */
export function shadeEverything(renderer: WebGPURenderer) { renderer.contextNode = shadeAll ??= builtinAOContext(openness()); }
/** The course that is being shown now. */
export function show(still: Still) { const t = still.seen; known.value = t ? 1 : 0; if (t) open.value = t; }
