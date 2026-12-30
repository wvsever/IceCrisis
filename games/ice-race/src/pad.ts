/** The first gamepad with the usual layout. */
const pad = () => navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard') ?? null;
const NONE = { gas: 0, wheel: 0, space: false, boost: false, back: false };
/** What the gamepad says: right trigger gas, left trigger brake, stick or cross to steer, A to drift, X or right shoulder to boost, Y to go back to the middle. */
export function gamepad() {
  const p = pad(); if (!p) return NONE;
  const on = (n: number) => (p.buttons[n]?.value ?? 0) > 0.3, x = p.axes[0] ?? 0;
  return { gas: on(6) ? -1 : on(7) ? 1 : 0, wheel: x < -0.35 || on(14) ? -1 : x > 0.35 || on(15) ? 1 : 0, space: on(0), boost: on(2) || on(5), back: on(3) };
}
