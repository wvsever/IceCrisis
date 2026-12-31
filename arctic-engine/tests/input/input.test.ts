import { afterEach, expect, it, vi } from 'vitest';
import { Capture } from '../../input/capture.ts';
import { Held } from '../../input/held.ts';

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
