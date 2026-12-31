import { Lighting, RendererUtils, RenderTarget, StorageTexture, type NodeBuilder, type WebGPURenderer } from 'three/webgpu';
import { expect, it, vi } from 'vitest';
import { dropSamples, isNative, kernel, lightsWith, resize, whenLit } from '../../gpu/three-internals.ts';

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
