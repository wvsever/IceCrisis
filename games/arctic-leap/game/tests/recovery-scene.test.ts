import { expect, test, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import { createGame } from '../src/simulation/simulation';
import { generateCourse } from '../src/world/generate';
import { freezeRecoveryFrame, prepareRecoveryScene, verifyRecoveryFrame, type RecoveryFrame,
  type RecoveryView } from '../src/rendering/recovery-scene';
import type { WebGPUGraphics } from '../src/rendering/webgpu-graphics';

function frame(): RecoveryFrame {
  const state = createGame(generateCourse(123));
  return { state, previous: structuredClone(state.bear), alpha: 0.5, jump: null,
    camera: new PerspectiveCamera(), now: 100, stride: 0, width: 640, height: 360, density: 1 };
}

function fixture() {
  const staging = { isConnected: false } as HTMLElement;
  const canvas = { isConnected: false, parentElement: staging } as HTMLCanvasElement;
  const oldCanvas = {} as HTMLCanvasElement, oldDevice = {} as GPUDevice;
  let phase: 'ready' | 'lost' = 'ready';
  let presented = 0;
  let validation: GPUError | null = null;
  const device = {
    features: new Set(), limits: { maxTextureDimension2D: 4096, maxBindGroups: 4 },
    pushErrorScope: vi.fn(), popErrorScope: vi.fn(async () => validation),
    queue: { onSubmittedWorkDone: vi.fn(async () => {}) },
    lost: new Promise(() => {}), destroy: vi.fn(() => { phase = 'lost'; }),
  };
  const graphics = { device, canvas, get diagnostics() { return { backend: 'webgpu', phase }; },
    dispose: vi.fn() } as unknown as WebGPUGraphics;
  const scene: RecoveryView = { canvas, get nodePresentedFrames() { return presented; },
    resize: vi.fn(), render: vi.fn(async () => { presented++; }) };
  const owner = { construct: vi.fn(() => scene), dispose: vi.fn() };
  const acquire = vi.fn(async () => owner);
  const open = vi.fn(async () => ({ status: 'ready' as const, session: graphics }));
  const request = { oldDevice, oldCanvas, backend: 'webgpu' as const, shadowSize: 1024, frame: frame(), acquire };
  const deps = { open, staging: () => staging };
  return { request, deps, graphics, device, scene, owner, acquire, open,
    setValidation: (value: GPUError | null) => { validation = value; } };
}

test('reconstruction inputs are independent of live state, previous pose and camera', () => {
  const original = frame(), frozen = freezeRecoveryFrame(original);
  original.state.tick++;
  original.previous.yaw = 1;
  original.camera.position.x = 9;
  expect(frozen.state.tick).toBe(0);
  expect(frozen.previous.yaw).not.toBe(1);
  expect(frozen.camera.position.x).toBe(0);
});

test('prepares a detached scene and verifies a picture without advancing simulation', async () => {
  const f = fixture();
  const before = structuredClone(f.request.frame.state);
  const candidate = await prepareRecoveryScene(f.request, new AbortController().signal, f.deps);
  expect(candidate.scene).toBe(f.scene);
  expect(candidate.graphics).toBe(f.graphics);
  expect(candidate.scene.canvas.isConnected).toBe(false);
  expect(f.scene.resize).toHaveBeenCalledWith(640, 360, 1);
  expect(f.scene.render).toHaveBeenCalledWith(before, f.request.frame.previous, 0.5, null,
    expect.any(PerspectiveCamera), 0, 100, 0);
  expect(f.request.frame.state).toEqual(before);
  expect(f.owner.dispose).not.toHaveBeenCalled();
  expect(f.device.pushErrorScope).toHaveBeenCalledTimes(2);
  expect(f.device.popErrorScope).toHaveBeenCalledTimes(2);
  candidate.dispose();
  candidate.dispose();
  expect(f.owner.dispose).toHaveBeenCalledExactlyOnceWith(f.scene);
  expect(f.graphics.dispose).toHaveBeenCalledTimes(1);
});

test('rejects a resolved render without an actual presentation', async () => {
  const f = fixture();
  vi.mocked(f.scene.render).mockImplementation(async () => {});
  await expect(prepareRecoveryScene(f.request, new AbortController().signal, f.deps))
    .rejects.toThrow('did not present');
  expect(f.owner.dispose).toHaveBeenCalledExactlyOnceWith(f.scene);
  expect(f.graphics.dispose).toHaveBeenCalledTimes(1);
});

test('a live validation error prevents promotion', async () => {
  const f = fixture();
  f.setValidation({ message: 'invalid binding' });
  await expect(verifyRecoveryFrame(f.scene, f.graphics, f.request.frame, new AbortController().signal))
    .rejects.toThrow('invalid binding');
  expect(f.device.popErrorScope).toHaveBeenCalledTimes(1);
});

test('a constructor failure rolls back unpublished source and native renderer', async () => {
  const f = fixture();
  f.owner.construct.mockImplementation(() => { throw Error('partial constructor'); });
  await expect(prepareRecoveryScene(f.request, new AbortController().signal, f.deps))
    .rejects.toThrow('scene-construction-failed');
  expect(f.owner.dispose).toHaveBeenCalledExactlyOnceWith(undefined);
  expect(f.graphics.dispose).toHaveBeenCalledTimes(1);
});

test('device admission failure does not acquire assets', async () => {
  const f = fixture();
  f.request.shadowSize = 8192;
  await expect(prepareRecoveryScene(f.request, new AbortController().signal, f.deps))
    .rejects.toThrow('admission');
  expect(f.acquire).not.toHaveBeenCalled();
  expect(f.graphics.dispose).toHaveBeenCalledTimes(1);
});

test('a reused old device is rejected without disposing the old owner', async () => {
  const f = fixture();
  f.request.oldDevice = f.graphics.device;
  await expect(prepareRecoveryScene(f.request, new AbortController().signal, f.deps))
    .rejects.toThrow('reused');
  expect(f.graphics.dispose).not.toHaveBeenCalled();
  expect(f.acquire).not.toHaveBeenCalled();
});

test('cancellation interrupts the native device and retains cleanup until acquisition settles', async () => {
  const f = fixture();
  const abort = new AbortController();
  let resolve!: (owner: typeof f.owner) => void;
  f.acquire.mockImplementation(() => new Promise(done => { resolve = done; }));
  const operation = prepareRecoveryScene(f.request, abort.signal, f.deps);
  await Promise.resolve();
  expect(f.acquire).toHaveBeenCalledTimes(1);
  abort.abort();
  expect(f.device.destroy).toHaveBeenCalledTimes(1);
  expect(f.graphics.dispose).not.toHaveBeenCalled();
  resolve(f.owner);
  await expect(operation).rejects.toThrow();
  expect(f.owner.construct).not.toHaveBeenCalled();
  expect(f.owner.dispose).toHaveBeenCalledExactlyOnceWith(undefined);
  expect(f.graphics.dispose).toHaveBeenCalledTimes(1);
});

test('presentation history is restored only after construction and before first picture', async () => {
  const f = fixture();
  const restore = vi.fn((scene: RecoveryView) => {
    expect(scene).toBe(f.scene);
    expect(f.owner.construct).toHaveBeenCalledTimes(1);
    expect(f.scene.render).not.toHaveBeenCalled();
  });
  const candidate = await prepareRecoveryScene({ ...f.request, restore }, new AbortController().signal, f.deps);
  expect(restore).toHaveBeenCalledExactlyOnceWith(f.scene);
  expect(f.scene.render).toHaveBeenCalledTimes(1);
  candidate.dispose();
});

test('history restore failure rolls back the complete detached scene', async () => {
  const f = fixture();
  await expect(prepareRecoveryScene({ ...f.request, restore: () => { throw Error('history mismatch'); } },
    new AbortController().signal, f.deps)).rejects.toThrow('history mismatch');
  expect(f.scene.render).not.toHaveBeenCalled();
  expect(f.owner.dispose).toHaveBeenCalledExactlyOnceWith(f.scene);
  expect(f.graphics.dispose).toHaveBeenCalledTimes(1);
});
