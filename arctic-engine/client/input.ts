/** Keys, the mouse and a gamepad. What is held down is read once for each step; what happens once is told. */
import { Capture } from '../input/capture.ts';
import { Held } from '../input/held.ts';
import { A, LB, LEFT, Pad, RB, RIGHT, START, UP, DOWN, X, Y } from '../input/pad.ts';
import { PINGS, type Ping } from '../net/protocol.ts';
import { encode } from '../sim/walker.ts';

export interface Asked {
  playing(): boolean; /** The menu lies over the game. */ away(): boolean; /** Opens or closes that menu. */ aside(on: boolean): void;
  mute(): void; ping(what: Ping): void; /** To the next bear, or back. False when the player still has one of their own. */ watch(step: number): boolean; /** Ends a game in which no player is left. */ skip(): void;
  /** Radians to the side and up. */ turn(x: number, y: number): void; /** Browsers allow sound after this. */ touched(): void;
}

export class Input {
  readonly held = new Held(); readonly mouse: Capture; readonly pad = new Pad(); private readonly asked: Asked;
  constructor(view: () => HTMLElement, asked: Asked) {
    this.asked = asked;
    const { held } = this;
    this.mouse = new Capture(view, () => { if (asked.playing() && !asked.away() && document.hasFocus()) asked.aside(true); }, () => asked.playing() && !asked.away());
    addEventListener('keydown', (e) => {
      if ((e.code === 'Escape' || (e.code === 'KeyP' && !(e.target instanceof HTMLInputElement))) && !e.repeat && asked.playing()) { asked.aside(!asked.away()); e.preventDefault(); return; }
      if (asked.away() || !asked.playing() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyM' && !e.repeat) asked.mute();
      const ping = PINGS[Number(/^Digit([1-5])$/.exec(e.code)?.[1] ?? 0) - 1]; if (ping && !e.repeat) asked.ping(ping);
      if (e.code === 'Enter' && !e.repeat) asked.skip();
      if (e.code === 'Tab' && asked.watch(e.shiftKey ? -1 : 1)) e.preventDefault();
      if (/^(Key[WASDEC]|Arrow|Space|Shift)/.test(e.code)) { held.press(e.code); e.preventDefault(); asked.touched(); }
    });
    addEventListener('mousemove', (e) => { if (asked.playing() && (this.mouse.held || e.buttons & 1)) asked.turn(e.movementX * 0.0032, e.movementY * 0.0026); });
    document.addEventListener('click', (e) => { if (asked.playing() && e.target === view()) { asked.touched(); this.mouse.ask(); } });
  }
  /** Looks at the gamepad, once for each picture: the right stick looks around, Start opens the menu, and once yours is out the shoulders go to another bear and Y skips the rest. */
  poll(seconds: number) {
    const { pad, asked } = this; pad.read(); if (!asked.playing()) return;
    if (pad.pressed(START)) { asked.aside(!asked.away()); return; }
    if (asked.away()) return;
    if (pad.busy) asked.touched();
    const [x, y] = pad.right; if (x || y) asked.turn(x * Math.abs(x) * 3.4 * seconds, y * Math.abs(y) * 2 * seconds);
    if (pad.pressed(Y)) asked.skip();
    for (const [button, step] of [[LB, -1], [RB, 1]] as const) if (pad.pressed(button)) asked.watch(step);
  }
  /** What the bear is told to do, seen from a camera that looks along `yaw`. */
  keys(yaw: number): number {
    const { held, pad } = this, live = this.asked.playing() && !this.asked.away(), on = (button: number) => live && pad.on(button), push = live ? pad.left : [0, 0] as const;
    const kx = held.either(['KeyD'], ['KeyA']) || Number(on(RIGHT)) - Number(on(LEFT)), kz = held.either(['KeyW'], ['KeyS']) || Number(on(UP)) - Number(on(DOWN)), x = kx || kz ? kx : push[0], z = kx || kz ? kz : -push[1];
    // Halfway out, the stick walks.
    return encode({ heading: x || z ? yaw + Math.atan2(-x, z) : null, jump: held.on('Space') || on(A), act: held.on('KeyE') || on(X), walk: held.on('ShiftLeft', 'ShiftRight') || (!!(x || z) && Math.hypot(x, z) < 0.55) });
  }
}
