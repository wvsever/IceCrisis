import { afterEach, expect, it, vi } from 'vitest';
import { Capture } from '../../input/capture.ts';
import { Held } from '../../input/held.ts';
import { A, B, Pad, stick } from '../../input/pad.ts';

afterEach(() => { vi.unstubAllGlobals(); });

it('knows which keys are down, and none after the window loses the keyboard', () => {
  const page = new EventTarget(), held = new Held(page); held.press('KeyW'); held.press('KeyA'); expect([held.on('ArrowUp', 'KeyW'), held.on('Space'), held.either(['KeyD'], ['KeyA'])]).toEqual([true, false, -1]);
  page.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyA' })); expect(held.either(['KeyD'], ['KeyA'])).toBe(0);
  page.dispatchEvent(new Event('blur')); expect(held.on('KeyW')).toBe(false);
});

function browser(answer: () => unknown) {
  const page = Object.assign(new EventTarget(), { pointerLockElement: null as unknown, exitPointerLock: () => give(null) }), on = { requestPointerLock: vi.fn(answer) } as unknown as HTMLElement;
  const give = (to: unknown) => { page.pointerLockElement = to; page.dispatchEvent(new Event('pointerlockchange')); }; vi.stubGlobal('document', page); return { on, give };
}
it('tells once when the mouse is gone, and not when it never had it', () => {
  const { on, give } = browser(() => {}), lost = vi.fn(), mouse = new Capture(() => on, lost); mouse.ask(); give(null); expect(lost).not.toHaveBeenCalled();
  give(on); expect(mouse.held).toBe(true); mouse.ask(); expect(on.requestPointerLock).toHaveBeenCalledTimes(1); give(null); expect(lost).toHaveBeenCalledTimes(1);
});
it('goes on when the browser refuses, in either way', async () => {
  for (const no of [() => Promise.reject(new Error('no')), () => { throw new Error('no'); }]) { const { on } = browser(no); new Capture(() => on, () => {}).ask(); expect(on.requestPointerLock).toHaveBeenCalledTimes(1); } await Promise.resolve();
});
it('gives the mouse back when the answer comes too late', () => {
  const { on, give } = browser(() => {}); let playing = true; const mouse = new Capture(() => on, () => {}, () => playing); mouse.ask(); playing = false; give(on); expect(mouse.held).toBe(false);
});
it('reads a gamepad: dead in the middle, whole at the rim, and a press counts once', () => {
  expect(stick(0.1, -0.1)).toEqual([0, 0]); expect(stick(1, 0)).toEqual([1, 0]); const [x, y] = stick(0.5, 0.5); expect(x).toBeCloseTo(y, 9); expect(Math.hypot(x, y)).toBeGreaterThan(0.6); expect(Math.hypot(...stick(1, 1))).toBeCloseTo(1, 9);
  const buttons = Array.from({ length: 16 }, () => ({ value: 0, pressed: false })), pads: unknown[] = [null, { connected: true, mapping: 'standard', buttons, axes: [0, -1, 0, 0] }]; vi.stubGlobal('navigator', { getGamepads: () => pads });
  const pad = new Pad(); expect(pad.read()).toBe(true); expect([pad.on(A), pad.left[1]]).toEqual([false, -1]); buttons[A]!.value = 1; pad.read(); expect([pad.on(A, B), pad.pressed(A)]).toEqual([true, true]); pad.read(); expect([pad.on(A), pad.pressed(A)]).toEqual([true, false]);
  pads.length = 0; expect(pad.read()).toBe(false); expect([pad.on(A), pad.left[1]]).toEqual([false, 0]);
});
