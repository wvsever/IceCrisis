/**
 * Everything the engine uses of three.js that its documentation or its types do not promise. After an update of three.js this is the one file to look at,
 * and `tests/gpu/three-internals.test.ts` says which part has gone. An update is a pull request of its own.
 */
import { PCFShadowMap, StaticDrawUsage, type BufferAttribute, type Material, type RenderTarget, type Scene, type Texture } from 'three';
import { NodeMaterial, RendererUtils, ShadowNode, type ComputeNode, type LightsNode, type Node, type NodeBuilder, type StorageTexture, type WebGPURenderer } from 'three/webgpu';
import { Fn } from 'three/tsl';
import { observedBackend } from './capabilities.ts';

const gone = (what: string): never => { throw new Error(`This version of three.js has no ${what}. See arctic-engine/gpu/three-internals.ts.`); };

/** Whether this renderer really draws with WebGPU. */
export const isNative = (renderer: WebGPURenderer) => observedBackend(renderer.backend) === 'webgpu';
/** What the renderer says about something that the card refuses. The types call it a text. */
export function onRefusal(renderer: WebGPURenderer, hear: (what: string) => void) {
  const report = renderer.onError;
  renderer.onError = (info: unknown) => { const { api, type, message } = info as { api: string; type: string; message: string }; report.call(renderer, info as never); hear(`${api} ${type}: ${message}`); };
}

/** One thing in the list that is about to be drawn. */
export interface RenderItem { groupOrder: number; renderOrder: number; material: Material; z: number; id: number }
/** Sorts what is not transparent. */
export function sortSolid(renderer: WebGPURenderer, compare: (a: RenderItem, b: RenderItem) => number) { renderer.setOpaqueSort(compare as never); }

/** Puts the renderer in its usual state for drawing something in between; gives what brings back the state that it had. */
export function aside(renderer: WebGPURenderer): () => void {
  const { resetRendererState: reset, restoreRendererState: restore } = RendererUtils as unknown as { resetRendererState?(r: WebGPURenderer): object; restoreRendererState?(r: WebGPURenderer, s: object): void };
  if (!reset || !restore) return gone('RendererUtils.resetRendererState');
  const state = reset(renderer); return () => restore(renderer, state);
}
/** The same, and the scene without its background, fog and the material that replaces all others. */
export function asideWith(renderer: WebGPURenderer, scene: Scene): () => void {
  const { resetRendererAndSceneState: reset, restoreRendererAndSceneState: restore } = RendererUtils as unknown as { resetRendererAndSceneState?(r: WebGPURenderer, s: Scene): object; restoreRendererAndSceneState?(r: WebGPURenderer, s: Scene, state: object): void };
  if (!reset || !restore) return gone('RendererUtils.resetRendererAndSceneState');
  const state = reset(renderer, scene); return () => restore(renderer, scene, state);
}

/** A step on the graphics card that runs in squares or blocks of `size`. How many there are is set later, as its `dispatchSize`. */
export function kernel(work: () => void, size: [number, number, number]): ComputeNode {
  const made = Fn(work)() as unknown as { computeKernel?(size: number[]): ComputeNode }; return made.computeKernel ? made.computeKernel(size) : gone('computeKernel on a function');
}
/** Another size for a picture that compute steps write. What was in it is lost. */
export function resize(picture: StorageTexture, width: number, height: number) { const p = picture as unknown as { setSize?(w: number, h: number): void }; if (!p.setSize) return gone('StorageTexture.setSize'); p.setSize(width, height); }
/**
 * Passes over things of which nothing is to be drawn, such as the layers of hair of a bear far away. How many there are is often settled just before the
 * drawing (`onBeforeRender` sets `count`), and three.js then still sends everything that the thing needs. The first time in each place it does go on, so
 * that its program is there when it appears.
 */
export function skipEmpty(renderer: WebGPURenderer) {
  interface Thing { count?: number; isInstancedMesh?: boolean; geometry?: { isInstancedBufferGeometry?: boolean; instanceCount?: number } }
  const r = renderer as unknown as { _renderObjectDirect?(o: Thing, ...rest: unknown[]): void; _currentRenderContext: object | null }, usual = r._renderObjectDirect; if (!usual) return gone('Renderer._renderObjectDirect');
  const known = new WeakMap<object, WeakSet<object>>();
  r._renderObjectDirect = (o, ...rest) => {
    const many = o.geometry?.isInstancedBufferGeometry && !o.isInstancedMesh ? o.geometry.instanceCount : o.count, place = r._currentRenderContext;
    if (many === 0 && place) { const places = known.get(o); if (places?.has(place)) return; if (places) places.add(place); else known.set(o, new WeakSet([place])); }
    usual.call(renderer, o, ...rest);
  };
}

interface Bound { groupNode?: { updateType: string; version: number }; isUniformBuffer?: boolean; isSampler?: boolean; texture?: { version: number; isStorageTexture?: boolean }; textureNode?: { value: unknown }; version?: number }
interface BoundGroup { bindings: Bound[] }
/**
 * Before each thing is drawn, three.js looks up everything it knows about each picture that the thing reads: thousands of times for one picture of the game, and
 * hardly ever has anything changed. Here the pictures are only compared with what was there the last time. When one is another or newer, three.js does its whole
 * round as always. What is the same for a whole pass is looked at once for that pass.
 */
export function skipSettled(renderer: WebGPURenderer) {
  const b = (renderer as unknown as { _bindings: { _update?(group: BoundGroup, all: BoundGroup[]): void } | null })._bindings, usual = b?._update; if (!b || !usual) return gone('Bindings._update');
  /** `pictures` is null where three.js has to do its whole round each time; `numbers` holds the rest of the group, which goes to the card as always. */
  interface Plan { many: number; shared: Bound['groupNode'] | null; seen: number; pictures: Bound[] | null; numbers: BoundGroup }
  const plans = new WeakMap<BoundGroup, Plan>();
  const plan = ({ bindings }: BoundGroup): Plan => {
    const node = bindings[0]?.groupNode, pictures = bindings.filter((o) => o.isSampler), numbers = bindings.filter((o) => o.isUniformBuffer);
    // Lists that compute steps write can be swapped, and their pictures need their smaller sizes made.
    const plain = pictures.length + numbers.length === bindings.length && pictures.every((o) => o.textureNode);
    return { many: bindings.length, shared: node && node.updateType !== 'object' && bindings.every((o) => o.groupNode === node) ? node : null, seen: NaN, pictures: plain ? pictures : null, numbers: { bindings: numbers } };
  };
  b._update = function (group, all) {
    let p = plans.get(group);
    // The first time always goes the whole way.
    if (!p || p.many !== group.bindings.length) { plans.set(group, p = plan(group)); if (p.shared) p.seen = p.shared.version; return usual.call(this, group, all); }
    if (p.shared) { if (p.seen === p.shared.version) return; p.seen = p.shared.version; return usual.call(this, group, all); }
    if (!p.pictures) return usual.call(this, group, all);
    for (const o of p.pictures) { const t = o.texture; if (!t || t !== o.textureNode!.value || t.version !== o.version || t.isStorageTexture) return usual.call(this, group, all); }
    if (p.numbers.bindings.length) usual.call(this, p.numbers, all);
  };
}

/** A piece of a shape with many copies: from which corner on, how many corners, from which copy on and how many copies. */
export type Run = readonly [start: number, corners: number, from: number, copies: number];
interface Pass { drawIndexed(corners: number, copies: number, start: number, base: number, from: number): void }
const runs = new WeakMap<object, readonly Run[]>(), able = new WeakSet<object>();
/** Lets a thing be drawn as several runs of copies of several shapes, for the price of one draw on the processor. Only with WebGPU. */
export function drawRuns(renderer: WebGPURenderer) {
  const b = (renderer as unknown as { backend: { _draw?(...a: unknown[]): void } }).backend, usual = b._draw; if (!usual) return gone('WebGPUBackend._draw'); able.add(renderer);
  b._draw = function (...a) {
    const [thing, info] = a as [{ object: object }, { update(o: object, corners: number, copies: number): void }], mine = runs.get(thing.object); if (!mine) return usual.apply(this, a);
    // Without any copies this only sets everything up.
    a[6] = { ...a[6] as object, instanceCount: 0 }; usual.apply(this, a);
    for (const [start, corners, from, copies] of mine) { (a[7] as Pass).drawIndexed(corners, copies, start, 0, from); info.update(thing.object, corners, copies); }
  };
}
export const canDrawRuns = (renderer: WebGPURenderer) => able.has(renderer);
/** From now on only these runs of a mesh with an index are drawn. */
export const setRuns = (mesh: object, these: readonly Run[]) => { runs.set(mesh, these); };

/** Another filter for all shadows of the kind `PCFShadowMap`. A light can still have its own, as `shadow.filterNode`. */
export function shadowFilter(filter: unknown) {
  const p = ShadowNode.prototype as unknown as { getShadowFilterFn?(type: number): unknown }, usual = p.getShadowFilterFn; if (!usual) return gone('ShadowNode.getShadowFilterFn');
  p.getShadowFilterFn = function (type) { return type === PCFShadowMap ? filter : usual.call(this, type); };
}

type Changes = (colour: Node<'vec4'>, material: NodeMaterial) => Node<'vec4'>;
const last = new WeakMap<object, Changes>(); let heard = false;
/**
 * Has the last word about the colour of every material that this renderer draws, whatever the material does itself. `change` is asked while a program is made,
 * and only for what goes into the picture of the scene, not for shadows and the like. Set it before the programs are made; null takes it away.
 */
export function lastWord(renderer: WebGPURenderer, change: Changes | null) {
  if (change) last.set(renderer, change); else last.delete(renderer); if (heard || !change) return;
  const all = NodeMaterial.prototype as unknown as { setupOutput?(b: NodeBuilder, n: Node): Node }, { setupOutput: usual } = all; if (!usual) return gone('NodeMaterial.setupOutput'); heard = true;
  all.setupOutput = function (this: NodeMaterial, builder, node) {
    const of = usual.call(this, builder, node), { renderer: by } = builder as unknown as { renderer: WebGPURenderer }, mine = last.get(by); if (!mine || by.getRenderTarget() || !by.getOutputRenderTarget()) return of;
    // A material with an output of its own is asked for that only after this.
    if (this.fragmentNode || !this.outputNode) return mine(of as Node<'vec4'>, this);
    const context = builder.context as { getOutput?(n: Node, b: NodeBuilder): Node }, { getOutput } = context; context.getOutput = (n, b) => mine((getOutput ? getOutput(n, b) : n) as Node<'vec4'>, this); return of;
  };
}

/** Keeps only the smoothed picture of a target with samples, and not the samples themselves. Costs only speed when three.js no longer knows it. */
export function dropSamples(target: RenderTarget) { (target as unknown as { storeMultisampledColorBuffer: boolean }).storeMultisampledColorBuffer = false; }
/** The texture that a node reads can be another one later, without a new program. */
export const swappable = (read: Node) => read as unknown as { value: Texture };

/** Makes the lights of every scene of this renderer with `make`; gives what undoes it. */
export function lightsWith(renderer: WebGPURenderer, make: () => LightsNode): () => void {
  const { lighting } = renderer as unknown as { lighting: { createNode?(lights?: never[]): LightsNode } }, { createNode } = lighting; if (!createNode) return gone('Lighting.createNode');
  lighting.createNode = (lights = []) => make().setLights(lights) as LightsNode; return () => { lighting.createNode = createNode; };
}
/** Lets go of the numbers of `attribute` once the graphics card has them, which then are there only once and not twice. True when they are gone. What still needs them on the processor, such as a ray, must not ask for this; nor may they change later. The kind of array stays, as three.js reads the format from it. */
export function letGo(renderer: WebGPURenderer, attribute: BufferAttribute): boolean {
  if (!attribute.array.length) return true;
  const { backend } = renderer as unknown as { backend: { has?(o: object): boolean; get?(o: object): { buffer?: unknown; bufferGPU?: unknown } } }; if (!backend.has || !backend.get) return gone('Backend.has');
  if (attribute.usage !== StaticDrawUsage) throw new Error('Only numbers that never change can be let go'); if (!backend.has(attribute)) return false;
  const on = backend.get(attribute); if (!on.buffer && !on.bufferGPU) return false;
  attribute.array = new (attribute.array.constructor as new (length: number) => typeof attribute.array)(0); return true;
}
type Light = Node<'vec3'>;
/** Runs `then` when a surface has added up its light, with the part that came from around it and not from the sun or a lamp. While its program is built, before its lights are set up. */
export function whenLit(builder: NodeBuilder, then: (diffuse: Light, specular: Light) => void) {
  const context = builder.context as unknown as { lightingModel?: { finish(b: NodeBuilder): void }; reflectedLight: { indirectDiffuse: Light; indirectSpecular: Light } }, model = context.lightingModel; if (!model) return;
  const { finish } = model; model.finish = (b) => { finish.call(model, b); then(context.reflectedLight.indirectDiffuse, context.reflectedLight.indirectSpecular); };
}

/** Borrow an already initialized Three-owned native attribute buffer. Three
 * retains allocation/disposal authority. Only static attributes may receive
 * GPU writes: DynamicDrawUsage causes Three to upload the CPU array again.
 * Call after the first real render, before submitting the native producer.
 * Do not change the attribute, mark it dirty or replace its backing array. */
export function rendererAttributeBuffer(renderer: WebGPURenderer, device: GPUDevice,
  attribute: BufferAttribute, usage: GPUBufferUsageFlags, bytes: number): GPUBuffer {
  if (!isNative(renderer)) throw new Error('Native attribute requires WebGPU');
  const backend = renderer.backend as unknown as {
    device?: GPUDevice;
    getBufferAttribute?(a: BufferAttribute): object;
    get?(a: object): { buffer?: GPUBuffer };
  };
  if (backend.device !== device || attribute.usage !== StaticDrawUsage)
    throw new Error('Attribute device or static usage mismatch');
  if (!backend.getBufferAttribute || !backend.get) return gone('Backend attribute buffer lookup');
  const buffer = backend.get(backend.getBufferAttribute(attribute)).buffer;
  if (!buffer || (buffer.usage & usage) !== usage || buffer.size !== bytes)
    throw new Error('Renderer attribute is not initialized with the required native layout');
  return buffer;
}
