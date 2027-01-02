import { A, LEFT, LT, Pad, RB, RIGHT, RT, X, Y } from '../../../arctic-engine/input/pad.ts';

const pad = new Pad(), NONE = { gas: 0, wheel: 0, space: false, boost: false, back: false, skip: false };
/** How far a stick turns the wheel: little near the middle, for holding a line, and all the way at the rim. */
export const wheelOf = (push: number) => Math.sign(push) * Math.abs(push) ** 1.5;
/** What the gamepad says: right trigger gas, left trigger brake, stick or cross to steer, A to drift, X or right shoulder to boost, Y to go back to the middle, and after the finish to the results. */
export function gamepad() {
  if (!pad.read()) return NONE;
  return { gas: pad.on(LT) ? -1 : pad.on(RT) ? 1 : 0, wheel: Number(pad.on(RIGHT)) - Number(pad.on(LEFT)) || wheelOf(pad.left[0]), space: pad.on(A), boost: pad.on(X, RB), back: pad.on(Y), skip: pad.pressed(Y) };
}
