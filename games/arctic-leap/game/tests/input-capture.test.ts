import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Input } from '../src/input/input';

class Mouse extends Event {
  constructor(type: string, readonly movementX = 0, readonly movementY = 0, readonly button = 0, readonly buttons = 0) { super(type, { cancelable: true }); }
}

let page: EventTarget & { pointerLockElement: unknown; exitPointerLock(): void };
let view: EventTarget;
beforeEach(() => {
  view = new EventTarget();
  page = Object.assign(new EventTarget(), { pointerLockElement: null as unknown, hidden: false, exitPointerLock() {} });
  vi.stubGlobal('document', page);
  vi.stubGlobal('addEventListener', view.addEventListener.bind(view));
});
afterEach(() => vi.unstubAllGlobals());

function setup() {
  const answers: { resolve(): void; reject(): void }[] = [];
  const canvas = Object.assign(new EventTarget(), { focus() {},
    requestPointerLock: () => new Promise<void>((resolve, reject) => answers.push({ resolve, reject: () => reject(Error('refused')) })) });
  const input = new Input(canvas as unknown as HTMLCanvasElement, { pause() {}, toggleCollision() {} }, false);
  return { canvas, input, answers };
}
const settled = () => new Promise((done) => setTimeout(done));

it('does not swing the view by the jump that the browser reports before it announces the capture', async () => {
  const { canvas, input, answers } = setup();
  input.activate();
  answers[0]!.reject();
  await settled();
  const { aimYaw, aimPitch } = input;
  canvas.dispatchEvent(new Mouse('mousedown'));
  view.dispatchEvent(new Mouse('mousemove', -320, -180, 0, 1));
  expect([input.aimYaw, input.aimPitch]).toEqual([aimYaw, aimPitch]);
  page.pointerLockElement = canvas;
  page.dispatchEvent(new Event('pointerlockchange'));
  answers[1]!.resolve();
  await settled();
  view.dispatchEvent(new Mouse('mousemove', 40, -20));
  expect(input.aimYaw).toBeLessThan(aimYaw);
  expect(input.aimPitch).toBeGreaterThan(aimPitch);
  input.dispose();
});

it('aims by dragging as soon as the browser has refused every request', async () => {
  const { canvas, input, answers } = setup();
  input.activate();
  canvas.dispatchEvent(new Mouse('mousedown'));
  answers[0]!.reject();
  await settled();
  view.dispatchEvent(new Mouse('mousemove', 40, 0, 0, 1));
  expect(input.aimYaw, 'the second request is still open').toBe(0);
  answers[1]!.reject();
  await settled();
  view.dispatchEvent(new Mouse('mousemove', 40, 0, 0, 1));
  expect(input.aimYaw).toBeLessThan(0);
  input.dispose();
});

it('does not swing the view by a jump between the answer of the browser and its announcement', async () => {
  const { canvas, input, answers } = setup();
  input.activate();
  answers[0]!.reject();
  await settled();
  const { aimYaw, aimPitch } = input;
  canvas.dispatchEvent(new Mouse('mousedown'));
  // Chromium answers first and announces the capture with the next picture, which can take long on a slow computer.
  page.pointerLockElement = canvas;
  answers[1]!.resolve();
  await settled();
  view.dispatchEvent(new Mouse('mousemove', -320, -180, 0, 1));
  expect([input.aimYaw, input.aimPitch]).toEqual([aimYaw, aimPitch]);
  page.dispatchEvent(new Event('pointerlockchange'));
  view.dispatchEvent(new Mouse('mousemove', 40, -20));
  expect(input.aimYaw).toBeLessThan(aimYaw);
  expect(input.aimPitch).toBeGreaterThan(aimPitch);
  input.dispose();
});

it('plays with a gamepad, and leaves it alone while the game waits', () => {
  const buttons = Array.from({ length: 16 }, () => ({ value: 0, pressed: false })), axes = [0, 0, 0, 0];
  vi.stubGlobal('navigator', { getGamepads: () => [{ connected: true, mapping: 'standard', buttons, axes }] });
  const { input } = setup(), press = (n: number, on = true) => { buttons[n]!.value = Number(on); };
  press(0); expect(input.poll(0.016)).toBe(true); expect(input.take().charge).toBe(false); press(0, false); input.poll(0.016);
  input.activate(); axes[1] = -1; axes[2] = 1; press(0); press(2);
  expect(input.poll(0.1)).toBe(false); const first = input.take();
  expect(first).toMatchObject({ charge: true, catch: true }); expect(Math.hypot(first.moveX, first.moveZ)).toBeCloseTo(1, 6); expect(input.aimYaw).toBeCloseTo(-0.28, 6);
  input.poll(0); expect(input.take()).toMatchObject({ charge: true, catch: false });
  press(0, false); press(1); input.poll(0); expect(input.take()).toMatchObject({ charge: false, cancel: true });
});
