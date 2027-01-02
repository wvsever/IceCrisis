/** Many small soft things in the air, drawn in one go. Each is a square that faces the screen, drawn out along the way it moves while the shutter is open. */
import { BufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, Vector3, type Camera } from 'three';
import { atomicAdd, atomicStore, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, clamp, Fn, If, instancedArray, instanceIndex, length, max, mix, positionGeometry, select, storage, uint, uniform, varyingProperty, vec2, vec4, viewportSize } from 'three/tsl';
import { IndirectStorageBufferAttribute, NodeMaterial, type ComputeNode, type Node, type WebGPURenderer } from 'three/webgpu';

export type F = Node<'float'>; export type V2 = Node<'vec2'>; export type V3 = Node<'vec3'>; export type V4 = Node<'vec4'>; export type N = Node<'uint'>;
export const index = instanceIndex.toFloat() as unknown as F;
/** `run` is the way it goes while the shutter is open, `wide` its width in metres, `alpha` how much it hides. Colours are finished ones. */
export interface Fleck { at: V3; run: V3; wide: F; colour: V3; alpha: F }
export type Flecks = Mesh<InstancedBufferGeometry, NodeMaterial>;
/** How much the lens enlarges. */
export const zoom = (cameraProjectionMatrix as unknown as { element(k: number): Node<'vec4'> }).element(1).y as unknown as F;
/** Nothing is thinner than this many pixels: it gets fainter instead, or fine snow would flicker. */
const LEAST = 1.5;
/** For things that are laid over a finished scene: 1 where one is nearer than what stands there, else 0, by its distance along the way the camera looks. Without it the depth of the scene itself hides them. */
export type Reveals = ((ahead: F, soft?: F) => F) | null;
/** Where a corner (-1 to 1) of the square around a fleck comes to lie, how much it still hides there, and its distance along the way the camera looks. To be called in a vertex program. */
export function stretched({ at, run, wide, alpha }: Omit<Fleck, 'colour'>, corner: V2): { place: V4; shown: F; ahead: F } {
  const clip = (p: V3) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))).toVar();
  const a = clip(at.sub(run.mul(0.5)) as unknown as V3), b = clip(at.add(run.mul(0.5)) as unknown as V3), half = viewportSize.mul(0.5).toVar(), pa = a.xy.div(a.w).mul(half).toVar(), pb = b.xy.div(b.w).mul(half).toVar();
  const way = pb.sub(pa).toVar(), long = length(way).toVar(), u = select(long.greaterThan(0.01), way.div(max(long, 0.01)), vec2(1, 0)).toVar();
  const real = wide.mul(zoom).mul(half.y).div(max(b.w, 0.05)).toVar(), drawn = max(real, LEAST).toVar(), r = drawn.mul(0.5).toVar();
  // What is drawn wider or longer than it is hides less in return.
  const faint = real.div(drawn).mul(mix(1, drawn.div(drawn.add(long)), 0.42)).mul(clamp(real.div(drawn).add(0.25), 0, 1)), shown = alpha.mul(faint).toVar(), on = a.w.greaterThan(0.25).and(b.w.greaterThan(0.25)).and(shown.greaterThan(0.004));
  const end = select(corner.x.greaterThan(0), pb, pa), p = end.add(u.mul(corner.x).mul(r)).add(vec2(u.y.negate(), u.x).mul(corner.y).mul(r)), w = select(corner.x.greaterThan(0), b, a);
  return { place: select(on, vec4(p.div(half).mul(w.w), w.z, w.w), vec4(0, 0, 2, 1)) as unknown as V4, shown: shown as unknown as F, ahead: w.w as unknown as F };
}
export function flecks(count: number, order: number, make: () => Fleck, reveals: Reveals = null): Flecks {
  const g = new InstancedBufferGeometry(); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.instanceCount = count;
  const m = new NodeMaterial(); m.transparent = true; m.depthWrite = false; m.fog = false; const look = varyingProperty('vec4', 'vFleck'), place = varyingProperty('vec2', 'vPlace'), deep = varyingProperty('float', 'vDeep');
  m.vertexNode = Fn(() => {
    const fleck = make(), corner = positionGeometry.xy, { place: to, shown, ahead } = stretched(fleck, corner as unknown as V2);
    look.assign(vec4(fleck.colour, shown)); place.assign(corner); if (reveals) deep.assign(ahead);
    return to;
  })();
  m.fragmentNode = Fn(() => { const q = place.mul(place).oneMinus().max(0).toVar(), s = q.x.mul(q.y).toVar(); const a = look.w.mul(s).mul(s.mul(0.6).add(0.4)); return vec4(look.xyz, reveals ? a.mul(reveals(deep as unknown as F)) : a); })();
  const mesh: Flecks = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = order; return mesh;
}

/** Where the picture is taken from: the place of the eye, and from a place in the world to one in the picture. */
export interface Lens { eye: V3; clip(p: V3): Node<'vec4'> }
export const CAMERA: Lens = { eye: cameraPosition as unknown as V3, clip: (p) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))) as unknown as Node<'vec4'> };
/** What can be known of a speck before it is drawn, and then the rest, for those that are. Only `rest` may use the camera of three.js: where the graphics card chooses, there is none yet. */
export interface Chosen { pick(lens: Lens): Omit<Fleck, 'colour'>; rest(at: V3): { colour: V3; /** Share of it that still shows. */ shows: F } }
/** An alpha under this can never reach what `flecks` draws. */
const NOTHING = 0.004;

/** Whether this graphics card can choose for itself what it draws. */
export const choosesItself = (renderer: WebGPURenderer | null): renderer is WebGPURenderer => (renderer?.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend === true;
/** Lets the graphics card go over many things once before a picture and count the ones to draw: `draw` then holds that number, for a mesh of squares with six corners in its index. Only for WebGPU. */
export class Chooser {
  readonly draw = new IndirectStorageBufferAttribute(new Uint32Array([6, 0, 0, 0, 0]), 1); /** What has to be worked out before. */ readonly first: ComputeNode[] = [];
  private readonly count: number; private readonly work: ComputeNode[] = []; private readonly most = uniform(0, 'uint'); private readonly eye = uniform(new Vector3()); private readonly view = uniform(new Matrix4());
  /** The camera of the picture to come. */ readonly lens: Lens = { eye: this.eye as unknown as V3, clip: (p) => this.view.mul(vec4(p, 1)) as unknown as Node<'vec4'> };
  constructor(count: number) { this.count = this.most.value = count; }
  /** `look` gets the number of a thing, and calls `keep` once for a place in the list if it is to be drawn. */
  by(look: (n: N, keep: () => N) => void) {
    const many = (storage(this.draw as never, 'uint') as unknown as { toAtomic(): { element(n: N): Parameters<typeof atomicAdd>[0] } }).toAtomic().element(uint(1) as unknown as N);
    this.work.push(Fn(() => { atomicStore(many, uint(0)); })().compute(1).setName('Chosen: none yet'), Fn(() => {
      If(instanceIndex.lessThan(this.most), () => { look(instanceIndex as unknown as N, () => (atomicAdd(many, uint(1)) as unknown as N).toVar() as unknown as N); });
    })().compute(this.count).setName('Chosen: count'));
  }
  /** How many there are, of which some may show. */
  set share(n: number) { this.most.value = Math.min(n, this.count); this.work[1]!.count = Math.max(1, this.most.value); }
  /** Call before the picture, with the camera that it is taken with. */
  choose(renderer: WebGPURenderer, camera: Camera) {
    camera.updateMatrixWorld(); this.eye.value.setFromMatrixPosition(camera.matrixWorld); this.view.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    renderer.compute([...this.first, ...this.work]);
  }
  dispose() { for (const w of [...this.first, ...this.work]) w.dispose(); }
}

/**
 * Specks of which most are out of the picture or too faint. On WebGPU each is worked out once, and only those that show are drawn, where a plain `flecks` works out all of them
 * four times, once for each corner. Call `choose` of its chooser before the picture. Without WebGPU it is a plain `flecks`.
 */
export class ChosenFlecks {
  readonly mesh: Flecks; readonly chooser: Chooser | null = null; private readonly count: number;
  constructor(renderer: WebGPURenderer | null, count: number, order: number, { pick, rest }: Chosen, reveals: Reveals = null) {
    this.count = count;
    if (!choosesItself(renderer)) { this.mesh = flecks(count, order, () => { const s = pick(CAMERA), at = s.at.toVar() as unknown as V3, { colour, shows } = rest(at); return { ...s, at, colour, alpha: s.alpha.mul(shows).min(1) as unknown as F }; }, reveals); return; }
    // Place and width; way and alpha.
    const A = instancedArray(count, 'vec4'), B = instancedArray(count, 'vec4'), chooser = this.chooser = new Chooser(count);
    chooser.by((_, keep) => {
      const { at, run, wide, alpha } = pick(chooser.lens), shown = alpha.toVar();
      If(shown.greaterThan(NOTHING), () => { const slot = keep(); A.element(slot).assign(vec4(at, wide)); B.element(slot).assign(vec4(run, shown)); });
    });
    this.mesh = flecks(count, order, () => {
      const a = A.element(instanceIndex).toVar(), b = B.element(instanceIndex).toVar(), at = a.xyz as unknown as V3, { colour, shows } = rest(at);
      return { at, run: b.xyz as unknown as V3, wide: a.w as unknown as F, colour, alpha: b.w.mul(shows).min(1) as unknown as F };
    }, reveals);
    this.mesh.geometry.setIndirect(chooser.draw);
  }
  /** How many there are, of which some may show. */
  set share(n: number) { if (this.chooser) this.chooser.share = n; else this.mesh.geometry.instanceCount = Math.min(n, this.count); }
  dispose() { this.chooser?.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
