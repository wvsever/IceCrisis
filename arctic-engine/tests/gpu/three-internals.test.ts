import { BasicShadowMap, BufferAttribute, DynamicDrawUsage, PCFShadowMap } from 'three';
import { Lighting, NodeMaterial, RendererUtils, RenderTarget, ShadowNode, StorageTexture, type NodeBuilder, type WebGPURenderer } from 'three/webgpu';
import { expect, it, vi } from 'vitest';
import { dropSamples, isNative, kernel, lastWord, letGo, lightsWith, rendererAttributeBuffer, resize, shadowFilter, skipEmpty, skipSettled, whenLit } from '../../gpu/three-internals.ts';

it('finds in this version of three.js what it relies on', () => {
  const step = kernel(() => {}, [8, 8, 1]); step.dispatchSize = [2, 2]; expect(step.workgroupSize).toEqual([8, 8, 1]);
  const p = new StorageTexture(1, 1); resize(p, 7, 5); expect(p.image).toMatchObject({ width: 7, height: 5 });
  const target = new RenderTarget(8, 8, { samples: 4 }); expect(target).toHaveProperty('storeMultisampledColorBuffer', true); dropSamples(target); expect(target).toHaveProperty('storeMultisampledColorBuffer', false);
  expect(RendererUtils).toMatchObject({ resetRendererState: expect.any(Function), restoreRendererState: expect.any(Function) });
});
it('makes the lights another way, and puts it back', () => {
  const lighting = new Lighting(), renderer = { lighting } as unknown as WebGPURenderer, usual = lighting.createNode, mine = { setLights: vi.fn(() => mine) };
  const undo = lightsWith(renderer, () => mine as never); expect(lighting.createNode()).toBe(mine); undo(); expect(lighting.createNode).toBe(usual);
  expect(() => lightsWith({ lighting: {} } as never, () => mine as never)).toThrow(/no Lighting.createNode/);
});
it('comes after what a surface does with its light', () => {
  const log: string[] = [], lightingModel = { finish: () => { log.push('usual'); } }, builder = { context: { lightingModel, reflectedLight: { indirectDiffuse: 'd', indirectSpecular: 's' } } } as unknown as NodeBuilder;
  whenLit(builder, (d, s) => { log.push(`${d as unknown as string}${s as unknown as string}`); }); (lightingModel.finish as (b: unknown) => void)(builder); expect(log).toEqual(['usual', 'ds']);
  whenLit({ context: {} } as unknown as NodeBuilder, () => { throw new Error('No light here'); });
});
it('goes by the backend that is there', () => { expect(isNative({ backend: { isWebGPUBackend: true } } as never)).toBe(true); expect(isNative({ backend: { isWebGLBackend: true } } as never)).toBe(false); });
it('passes over what has nothing to draw, but not the first time in each place', () => {
  const drawn: unknown[] = [], r = { _currentRenderContext: {} as object | null, _renderObjectDirect(this: unknown, o: unknown) { expect(this).toBe(r); drawn.push(o); } }; skipEmpty(r as never);
  const none = { count: 0 }, one = {}, layers = { count: 0, geometry: { isInstancedBufferGeometry: true, instanceCount: 3 } }, empty = { geometry: { isInstancedBufferGeometry: true, instanceCount: 0 } };
  for (let n = 0; n < 3; n++) for (const o of [none, one, layers, empty]) r._renderObjectDirect(o);
  const often = (o: unknown) => drawn.filter((d) => d === o).length; expect([none, one, layers, empty].map(often)).toEqual([1, 3, 3, 1]);
  r._currentRenderContext = {}; r._renderObjectDirect(none); r._renderObjectDirect(none); expect(often(none)).toBe(2);
  none.count = 2; r._renderObjectDirect(none); expect(often(none)).toBe(3); expect(() => skipEmpty({} as never)).toThrow(/no Renderer/);
});
it('looks at the pictures of a thing again only when one is another or newer, and always sends its numbers', () => {
  const rounds: unknown[] = [], b = { _update(this: unknown, group: unknown) { expect(this).toBe(b); rounds.push(group); } }; skipSettled({ _bindings: b } as never);
  const own = { updateType: 'object', version: 0 }, snow = { version: 3 }, node = { value: snow }, picture = { groupNode: own, isSampler: true, textureNode: node, texture: snow as object, version: 3 }, numbers = { groupNode: own, isUniformBuffer: true };
  const group = { bindings: [picture, numbers] }, go = (g: object) => { rounds.length = 0; b._update(...[g, []] as unknown as [unknown]); return rounds[0]; };
  expect(go(group)).toBe(group); expect(go(group)).toEqual({ bindings: [numbers] }); expect(go({ bindings: [picture] })).toBeDefined();
  snow.version++; expect(go(group)).toBe(group); picture.version = 4; expect(go(group)).not.toBe(group);
  const other = { version: 4 }; node.value = other; expect(go(group)).toBe(group); picture.texture = other; expect(go(group)).not.toBe(group); Object.assign(other, { isStorageTexture: true }); expect(go(group)).toBe(group);
  const only = { bindings: [{ ...picture, texture: snow, textureNode: { value: snow } }] }; go(only); expect(go(only)).toBeUndefined();
  // Lists for compute steps always go the whole way, and what a pass shares goes once for each pass.
  const list = { bindings: [{ groupNode: own, isStorageBuffer: true }] }; go(list); expect(go(list)).toBe(list);
  const pass = { updateType: 'render', version: 1 }, shared = { bindings: [{ groupNode: pass, isUniformBuffer: true }] }; expect(go(shared)).toBe(shared); expect(go(shared)).toBeUndefined(); pass.version = 2; expect(go(shared)).toBe(shared); expect(go(shared)).toBeUndefined();
  expect(() => skipSettled({ _bindings: {} } as never)).toThrow(/no Bindings._update/);
});
it('has the last word about the colour of what goes into the scene, and of nothing else', () => {
  const change = vi.fn((c: unknown) => ({ changed: c })), renderer = { getRenderTarget: () => null as unknown, getOutputRenderTarget: () => ({}) as unknown }, colour = {} as never, builder = { renderer, context: {} as { getOutput?(n: unknown, b: unknown): unknown } } as unknown as NodeBuilder;
  const m = new NodeMaterial(), out = (b = builder) => (m as unknown as { setupOutput(b: NodeBuilder, n: unknown): unknown }).setupOutput(b, colour); m.fog = false;
  lastWord(renderer as never, change as never); expect(out()).toEqual({ changed: colour }); expect(change).toHaveBeenCalledWith(colour, m);
  // A material with an output of its own is asked afterwards.
  m.outputNode = {} as never; expect(out()).toBe(colour); expect((builder.context as unknown as { getOutput(n: unknown, b: unknown): unknown }).getOutput('own', builder)).toEqual({ changed: 'own' }); m.outputNode = null;
  renderer.getRenderTarget = () => ({}); expect(out()).toBe(colour); renderer.getRenderTarget = () => null; lastWord(renderer as never, null); expect(out()).toBe(colour);
});

it('borrows only initialized static native attribute buffers on the admitted device', () => {
  const attribute = new BufferAttribute(new Float32Array(4), 2);
  const device = {} as GPUDevice, buffer = { size: 16, usage: 128 } as GPUBuffer;
  const renderer = { backend: { isWebGPUBackend: true, device,
    getBufferAttribute: (a: unknown) => a, get: () => ({ buffer }) } } as unknown as WebGPURenderer;
  expect(rendererAttributeBuffer(renderer, device, attribute, 128, 16)).toBe(buffer);
  expect(() => rendererAttributeBuffer(renderer, device, attribute, 256, 16)).toThrow(/layout/);
  expect(() => rendererAttributeBuffer(renderer, device, attribute, 128, 32)).toThrow(/layout/);
  expect(() => rendererAttributeBuffer(renderer, {} as GPUDevice, attribute, 128, 16)).toThrow(/device/);
  attribute.setUsage(DynamicDrawUsage);
  expect(() => rendererAttributeBuffer(renderer, device, attribute, 128, 16)).toThrow(/static/);
  expect(() => rendererAttributeBuffer({ backend: { isWebGLBackend: true } } as never, device, attribute, 128, 16)).toThrow(/WebGPU/);
});
it('changes the soft edge of shadows, and no other kind', () => {
  const p = ShadowNode.prototype as unknown as { getShadowFilterFn(type: number): unknown }, usual = p.getShadowFilterFn, mine = () => 1;
  try { shadowFilter(mine); expect(p.getShadowFilterFn(PCFShadowMap)).toBe(mine); expect(p.getShadowFilterFn(BasicShadowMap)).toBe(usual.call(p, BasicShadowMap)); } finally { p.getShadowFilterFn = usual; }
});
it('lets go of numbers only when the card has them, and keeps their kind', () => {
  const a = new BufferAttribute(new Uint32Array([1, 2, 3]), 1), kept = new Map<object, object>(), renderer = { backend: { has: (o: object) => kept.has(o), get: (o: object) => kept.get(o) } } as unknown as WebGPURenderer;
  expect(letGo(renderer, a)).toBe(false); kept.set(a, {}); expect(letGo(renderer, a)).toBe(false); expect(a.array).toHaveLength(3);
  kept.set(a, { buffer: {} }); expect(letGo(renderer, a)).toBe(true); expect(a.array).toBeInstanceOf(Uint32Array); expect(a.array).toHaveLength(0); expect(a.count).toBe(3); expect(letGo(renderer, a)).toBe(true);
  const moving = new BufferAttribute(new Float32Array(3), 3).setUsage(DynamicDrawUsage); expect(() => letGo(renderer, moving)).toThrow(/never change/); expect(() => letGo({ backend: {} } as never, new BufferAttribute(new Float32Array(3), 3))).toThrow(/no Backend.has/);
});
