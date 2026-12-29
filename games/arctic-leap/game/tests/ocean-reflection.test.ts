import { expect, test } from 'vitest';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { createOceanReflection, mirrorOceanCamera, oceanReflectionSize } from '../src/rendering/ocean-reflection';

test('reflection dimensions follow the quality budget and hard allocation cap', () => {
  expect(oceanReflectionSize('low', 1920, 1080)).toBeNull();
  expect(oceanReflectionSize('medium', 800, 600)).toEqual([400, 300]);
  expect(oceanReflectionSize('high', 800, 600)).toEqual([800, 600]);
  expect(oceanReflectionSize('high', 3840, 2160)).toEqual([1024, 576]);
  expect(oceanReflectionSize('medium', 1, 1)).toEqual([1, 1]);
  expect(() => oceanReflectionSize('high', Infinity, 10)).toThrow();
});

test('mirrored camera preserves the projection and leaves the source untouched', () => {
  const source = new PerspectiveCamera(50, 1.5, 0.1, 100);
  source.position.set(3, 5, 8);
  source.lookAt(0, 1, 0);
  source.updateMatrixWorld(true);
  const original = source.matrixWorld.clone();
  const direction = source.getWorldDirection(new Vector3());
  const mirror = new PerspectiveCamera();
  const projection = mirrorOceanCamera(source, mirror);
  expect(mirror.position.toArray()).toEqual([3, -5, 8]);
  const actual = mirror.getWorldDirection(new Vector3());
  expect(actual.x).toBeCloseTo(direction.x, 12);
  expect(actual.y).toBeCloseTo(-direction.y, 12);
  expect(actual.z).toBeCloseTo(direction.z, 12);
  expect(mirror.projectionMatrix.equals(source.projectionMatrix)).toBe(true);
  expect(source.matrixWorld.equals(original)).toBe(true);
  expect(projection.elements.every(Number.isFinite)).toBe(true);
});

test('reflection ownership restores the prior render target even on a failed draw', () => {
  expect(createOceanReflection('low', 320, 180)).toBeNull();
  const owner = createOceanReflection('medium', 320, 180)!;
  const previous = {};
  let current: unknown = previous;
  let fail = true;
  const renderer = {
    getRenderTarget: () => current,
    setRenderTarget: (target: unknown) => { current = target; },
    clear: () => {},
    render: () => { if (fail) throw new Error('fixture failure'); },
  } as unknown as WebGPURenderer;
  const source = new PerspectiveCamera();
  source.position.y = 5;
  try {
    expect(() => owner.render(renderer, new Scene(), source)).toThrow('fixture failure');
    expect(current).toBe(previous);
    expect(owner.passes).toBe(0);
    fail = false;
    expect(owner.render(renderer, new Scene(), source)).toBe(true);
    expect(current).toBe(previous);
    expect(owner.passes).toBe(1);
    source.position.y = 0;
    expect(owner.render(renderer, new Scene(), source)).toBe(false);
    expect(owner.passes).toBe(1);
    owner.resize(640, 360);
    expect(owner.dimensions).toEqual([320, 180]);
  } finally { owner.dispose(); owner.dispose(); }
  expect(() => owner.resize(10, 10)).toThrow();
});
