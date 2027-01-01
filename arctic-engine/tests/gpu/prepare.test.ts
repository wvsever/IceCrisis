import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataTexture, Mesh, MeshBasicMaterial, Object3D, PerspectiveCamera, Scene, Texture } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

const breathe = vi.hoisted(() => vi.fn<() => Promise<void> | undefined>());
vi.mock('../../gpu/breathe.ts', () => ({ breathe }));
import { prepare } from '../../gpu/prepare.ts';

beforeEach(() => {
  breathe.mockReset();
  vi.stubGlobal('HTMLImageElement', class {});
});
afterEach(() => vi.unstubAllGlobals());

function fixture() {
  const a = new DataTexture(new Uint8Array(4), 1, 1);
  const b = new DataTexture(new Uint8Array(4), 1, 1);
  const empty = new Texture();
  const things = new Object3D();
  const first = new Mesh(undefined, new MeshBasicMaterial({ map: a, alphaMap: a }));
  const second = new Mesh(undefined, new MeshBasicMaterial({ map: b, alphaMap: empty }));
  first.visible = false;
  second.frustumCulled = false;
  things.add(first, second);
  const compileAsync = vi.fn(async () => {
    expect(first.visible).toBe(true);
    expect(first.frustumCulled).toBe(false);
  });
  const initTexture = vi.fn();
  const renderer = { initTexture, compileAsync } as unknown as WebGPURenderer;
  const camera = new PerspectiveCamera(), scene = new Scene();
  const run = () => prepare(renderer, things, camera, scene);
  return { a, b, first, second, things, camera, scene, compileAsync, initTexture, run };
}

describe('texture and pipeline preparation', () => {
  it('uploads each available texture once, without waiting on absent images or forcing timer yields', async () => {
    const f = fixture();
    await f.run();
    expect(f.initTexture.mock.calls).toEqual([[f.a], [f.b]]);
    expect(breathe).toHaveBeenCalledTimes(2);
    expect(f.compileAsync).toHaveBeenCalledExactlyOnceWith(f.things, f.camera, f.scene);
    expect(f.first.visible).toBe(false);
    expect(f.first.frustumCulled).toBe(true);
    expect(f.second.frustumCulled).toBe(false);
  });

  it('scans a shared material once and decodes a shared image once without merging texture variants', async () => {
    const f = fixture();
    let finish!: () => void;
    const decode = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const image = Object.assign(new HTMLImageElement(), { decode });
    const first = new Texture(image), variant = first.clone();
    variant.flipY = !first.flipY;
    const material = new MeshBasicMaterial({ map: first, alphaMap: variant });
    const inspected = vi.fn(() => first);
    Object.defineProperty(material, 'sharedTextureWitness', { enumerable: true, get: inspected });
    f.first.material = material;
    f.second.material = material;
    f.things.add(new Mesh(undefined, [material, material]));
    const running = f.run();
    expect(inspected).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenCalledTimes(1);
    expect(f.initTexture).not.toHaveBeenCalled();
    finish();
    await running;
    expect(f.initTexture.mock.calls).toEqual([[first], [variant]]);
    expect(f.compileAsync).toHaveBeenCalledTimes(1);
  });

  it('keeps decode deduplication local to preparation and does not merge distinct image elements', async () => {
    const f = fixture();
    const decodeA = vi.fn(async () => { throw Error('decode refused'); });
    const decodeB = vi.fn(async () => {});
    const a = new Texture(Object.assign(new HTMLImageElement(), { decode: decodeA }));
    const b = new Texture(Object.assign(new HTMLImageElement(), { decode: decodeB }));
    f.first.material = new MeshBasicMaterial({ map: a, alphaMap: a.clone() });
    f.second.material = new MeshBasicMaterial({ map: b });
    await f.run();
    await f.run();
    expect(decodeA).toHaveBeenCalledTimes(2);
    expect(decodeB).toHaveBeenCalledTimes(2);
    expect(f.initTexture).toHaveBeenCalledTimes(6);
    expect(f.compileAsync).toHaveBeenCalledTimes(2);
  });

  it('waits for the cooperative yield before uploading further textures or compiling', async () => {
    const f = fixture();
    let resume!: () => void;
    let entered!: () => void;
    const waiting = new Promise<void>(resolve => { entered = resolve; });
    breathe.mockImplementationOnce(() => {
      const paused = new Promise<void>(resolve => { resume = resolve; });
      entered();
      return paused;
    });
    const running = f.run();
    await waiting;
    expect(f.initTexture.mock.calls).toEqual([[f.a]]);
    expect(f.compileAsync).not.toHaveBeenCalled();
    resume();
    await running;
    expect(f.initTexture.mock.calls).toEqual([[f.a], [f.b]]);
    expect(f.compileAsync).toHaveBeenCalledTimes(1);
  });

  it('restores visibility and culling if compilation throws or rejects', async () => {
    for (const sync of [true, false]) {
      const f = fixture();
      f.compileAsync.mockImplementationOnce(() => {
        if (sync) throw Error('compile failed');
        return Promise.reject(Error('compile failed'));
      });
      await expect(f.run()).rejects.toThrow('compile failed');
      expect(f.first.visible).toBe(false);
      expect(f.first.frustumCulled).toBe(true);
      expect(f.second.frustumCulled).toBe(false);
    }
  });
});
