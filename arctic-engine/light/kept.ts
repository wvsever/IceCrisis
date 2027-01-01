/**
 * The map of shadows around the player without drawing the scenery anew for each frame. All that stands still is kept in a map that is a little
 * larger. Each frame copies the part around the player from it, point for point, and adds boats, bears and whatever else moves. As both maps lie on the
 * same grid as the sun sees it, the edges of shadows are as fine as before and do not crawl. Before the player leaves the larger map the next one is
 * drawn further ahead, a sixth of the scenery in each frame, so no frame has to do all of it.
 */
import { AlwaysDepth, type BufferAttribute, DepthTexture, InstancedMesh, Matrix4, Mesh, NoBlending, OrthographicCamera, RenderTarget, SkinnedMesh, Vector2, Vector3, type BufferGeometry, type DirectionalLight, type Light, type Object3D, type Scene, type Texture } from 'three';
import { NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import { float, ivec2, screenCoordinate, select, texture, uniform, vec4 } from 'three/tsl';

/** Points of the larger map, that it has more on each side, and in how many frames it is drawn. */
const MORE = 256, PARTS = 6;
/** The map moves in steps of this many points. */
const STEP = 16;
/** How far the sun of the larger map stands away and how deep it looks, in metres. */
const AWAY = 200, NEAR = 1, FAR = 400;

type Draw = (object: Object3D, ...rest: unknown[]) => void;
/** Something that has stood still so far, as it was when it was last looked at. */
interface Standing { o: Mesh; at: Matrix4; places: number; shape: number; shown: boolean; part: number }
interface Sheet { target: RenderTarget; u: number; v: number; w: number; /** Parts that are in it; -1 when it holds nothing of use. */ done: number; /** Something in it is not shown any more, or the other way round. */ old: boolean }

const versions = (o: Mesh) => [(o as InstancedMesh).instanceMatrix?.version ?? 0, ((o.geometry as BufferGeometry).attributes.position as BufferAttribute | undefined)?.version ?? 0] as const;
const shownNow = (o: Object3D) => { for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };

export class Kept {
  private readonly things: ReadonlySet<Object3D>;
  private list: Standing[] = []; private readonly standing = new Map<Object3D, Standing>();
  /** Found to move, though they belong to the scenery: from then on they are drawn each frame. */
  private readonly restless = new WeakSet<Object3D>();
  /** Branches of the scene with something in them that stands still. */
  private readonly holds = new Set<Object3D>();
  /** Branches of the scene in which nothing moves. */
  private readonly quiet = new Set<Object3D>();
  private known = -1; private readonly sheets: [Sheet, Sheet];
  private readonly right = new Vector3(); private readonly up = new Vector3(); private readonly camera = new OrthographicCamera(); private readonly size: number;
  private readonly shift = uniform(new Vector2()); private readonly deep = uniform(new Vector2()); private readonly source: ReturnType<typeof texture>; private readonly copy: QuadMesh;
  private readonly was = new Vector2(NaN, 0); private readonly pace = new Vector2();

  constructor(things: ReadonlySet<Object3D>, sun: Vector3, size: number) {
    this.things = things; this.size = size; this.right.set(0, 1, 0).cross(sun).normalize(); this.up.copy(sun).cross(this.right);
    const sheet = (): Sheet => { const depthTexture = new DepthTexture(size + MORE * 2, size + MORE * 2); depthTexture.name = 'Kept shadows'; return { target: new RenderTarget(size + MORE * 2, size + MORE * 2, { count: 0, depthTexture }), u: 0, v: 0, w: 0, done: -1, old: false }; };
    this.sheets = [sheet(), sheet()];
    const m = new NodeMaterial(); m.name = 'Kept shadows'; m.blending = NoBlending; m.fog = false; m.depthTest = m.depthWrite = true; m.depthFunc = AlwaysDepth; m.fragmentNode = vec4(0, 0, 0, 1);
    this.source = texture(this.sheets[0].target.depthTexture as Texture);
    // The same distance, counted from the other sun.
    const deep = float((this.source.load(ivec2(screenCoordinate.xy.floor().add(this.shift)) as never) as unknown as Node<'vec4'>).x).toVar(); m.depthNode = select(deep.greaterThanEqual(1), 1, deep.mul(this.deep.x).add(this.deep.y).clamp(0, 1)) as unknown as typeof m.depthNode;
    this.copy = new QuadMesh(m);
  }

  /** Looks through the scenery for what stands still and throws a shadow, and shares it out over the frames. */
  private collect() {
    this.list = []; this.standing.clear(); this.quiet.clear(); this.holds.clear();
    for (const root of this.things) {
      let still = true;
      const look = (o: Object3D, moves: boolean) => {
        moves ||= !!o.userData.moves;
        if (o instanceof Mesh && o.castShadow) {
          const m = o.material as NodeMaterial;
          // The shape of some is worked out as they are drawn; `castShadowPositionNode` is for land, which stays.
          if (moves || o instanceof SkinnedMesh || (m.positionNode && !m.castShadowPositionNode) || this.restless.has(o)) still = false;
          else { const [places, shape] = versions(o), s: Standing = { o, at: o.matrixWorld.clone(), places, shape, shown: shownNow(o), part: 0 }; this.list.push(s); this.standing.set(o, s); }
        }
        for (const c of o.children) look(c, moves);
      };
      look(root, false); let top = root; while (top.parent?.parent) top = top.parent; this.holds.add(top); if (still) this.quiet.add(root);
    }
    const heavy = ({ o }: Standing) => ((o.geometry.index?.count ?? o.geometry.attributes.position!.count) + 600) * (o instanceof InstancedMesh ? o.count : 1), full = Array<number>(PARTS).fill(0);
    for (const s of [...this.list].sort((a, b) => heavy(b) - heavy(a))) { s.part = full.indexOf(Math.min(...full)); full[s.part]! += heavy(s); }
  }
  /** Finds what has moved after all. That is rare, and the map is then of no use any more. */
  private check() {
    let moved = false;
    for (const s of this.list) {
      const shown = shownNow(s.o), [places, shape] = versions(s.o), same = s.places === places && s.shape === shape && s.at.equals(s.o.matrixWorld);
      if (!same) { if (shown && s.shown) { this.restless.add(s.o); moved = true; } else { s.at.copy(s.o.matrixWorld); s.places = places; s.shape = shape; } }
      // Mostly another form of the same thing for another distance.
      if (shown !== s.shown) { s.shown = shown; for (const sheet of this.sheets) if (sheet.done > s.part) sheet.old = true; }
    }
    if (moved) { this.collect(); for (const s of this.sheets) s.done = -1; }
  }

  private hidden: Object3D[] = [];
  /** Draws a part of the scene, and leaves branches out that have nothing of it. */
  private draw(renderer: WebGPURenderer, scene: Scene, camera: OrthographicCamera, usual: Draw, wants: (o: Object3D) => boolean, without: (root: Object3D) => boolean) {
    const { hidden } = this; for (const o of scene.children) if (o.visible && !(o as Light).isLight && without(o)) { o.visible = false; hidden.push(o); }
    renderer.setRenderObjectFunction(((o: Object3D, ...rest: unknown[]) => { if (wants(o)) usual(o, ...rest); }) as never);
    try { renderer.render(scene, camera); } finally { for (const o of hidden.splice(0)) o.visible = true; }
  }
  private fill(renderer: WebGPURenderer, scene: Scene, sheet: Sheet, sun: Vector3, point: number, usual: Draw, parts: number) {
    const { camera } = this, half = (this.size / 2 + MORE) * point; Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, near: NEAR, far: FAR });
    camera.position.copy(this.right).multiplyScalar(sheet.u * point).addScaledVector(this.up, sheet.v * point).addScaledVector(sun, sheet.w + AWAY); camera.up.copy(this.up); camera.matrixWorld.makeBasis(this.right, this.up, sun); camera.quaternion.setFromRotationMatrix(camera.matrixWorld); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    renderer.setRenderTarget(sheet.target); const { autoClear } = renderer;
    for (; parts > 0 && sheet.done < PARTS; parts--, sheet.done++) { const all = parts >= PARTS && !sheet.done; renderer.autoClear = !sheet.done; this.draw(renderer, scene, camera, usual, (o) => { const s = this.standing.get(o); return !!s && (all || s.part === sheet.done); }, (o) => !this.holds.has(o)); if (all) sheet.done = PARTS - 1; }
    renderer.autoClear = autoClear;
  }

  /** `version`: changes when the scenery does. `usual`: how three.js draws a thing into a map of shadows. */
  render(renderer: WebGPURenderer, scene: Scene, light: DirectionalLight, into: RenderTarget, usual: Draw, version: number) {
    const { shadow } = light, eye = shadow.camera, point = (eye.right - eye.left) / this.size, target = light.target.position, sun = light.position.clone().sub(target), long = sun.length(); sun.divideScalar(long);
    if (version !== this.known) { this.known = version; this.collect(); for (const s of this.sheets) s.done = -1; } else this.check();
    // Where the depth begins differs between kinds of graphics, and the matrix below is made before three.js would set this.
    if (eye.coordinateSystem !== renderer.coordinateSystem) { eye.coordinateSystem = renderer.coordinateSystem; eye.updateProjectionMatrix(); }
    this.camera.coordinateSystem = renderer.coordinateSystem; this.camera.layers.mask = eye.layers.mask;
    // The player's own map goes in whole points of the grid as the sun sees it.
    const u = Math.round(target.dot(this.right) / point / STEP) * STEP, v = Math.round(target.dot(this.up) / point / STEP) * STEP, w = target.dot(sun);
    target.copy(this.right).multiplyScalar(u * point).addScaledVector(this.up, v * point).addScaledVector(sun, w); light.position.copy(target).addScaledVector(sun, long); light.updateMatrixWorld(); light.target.updateMatrixWorld(); shadow.updateMatrices(light);

    const { pace, was, sheets } = this, du = u - was.x, dv = v - was.y, jump = !(Math.abs(du) < MORE && Math.abs(dv) < MORE); was.set(u, v);
    if (jump) pace.set(0, 0); else pace.multiplyScalar(0.8).add({ x: du * 0.2, y: dv * 0.2 } as Vector2);
    const covers = (s: Sheet) => Math.abs(u - s.u) <= MORE && Math.abs(v - s.v) <= MORE, swap = () => { sheets.reverse(); sheets[1].done = -1; }, fill = (s: Sheet, parts: number) => this.fill(renderer, scene, s, sun, point, usual, parts);
    /** Lays a map ahead of the player, so far that the player comes in at its near edge. */
    const lay = (s: Sheet, frames: number) => { const fast = Math.max(Math.abs(pace.x), Math.abs(pace.y)), lead = fast > 0.5 ? frames + (MORE * 0.75) / fast : 0; s.u = u + Math.round(pace.x * lead); s.v = v + Math.round(pace.y * lead); s.w = w; s.done = 0; s.old = false; };
    if (sheets[0].done === PARTS && covers(sheets[0])) {
      const next = sheets[1], left = (at: number, middle: number, speed: number) => (speed ? (MORE - Math.sign(speed) * (at - middle)) / Math.abs(speed) : Infinity), here = sheets[0];
      if (next.done < 0 && (here.old || Math.min(left(u, here.u, pace.x), left(v, here.v, pace.y)) < PARTS + 3)) lay(next, PARTS);
      if (next.done >= 0 && next.done < PARTS) fill(next, 1);
      // It was laid where the player is by now; if not, the player has turned, and it is laid anew when needed.
      if (next.done === PARTS) { if (covers(next)) swap(); else next.done = -1; }
    } else {
      if (sheets[1].done < 0 || !covers(sheets[1])) lay(sheets[1], 0);
      fill(sheets[1], PARTS); swap();
    }

    const from = sheets[0], range = eye.far - eye.near; this.source.value = from.target.depthTexture as Texture;
    this.shift.value.set(u - from.u + MORE, from.v - v + MORE); this.deep.value.set((FAR - NEAR) / range, (long + w + NEAR - AWAY - from.w - eye.near) / range);
    renderer.setRenderObjectFunction(null as never); renderer.setRenderTarget(into); this.copy.render(renderer);
    const { autoClear } = renderer; renderer.autoClear = false;
    this.draw(renderer, scene, eye as OrthographicCamera, usual, (o) => !this.standing.has(o), (o) => this.quiet.has(o)); renderer.autoClear = autoClear;
  }
}
