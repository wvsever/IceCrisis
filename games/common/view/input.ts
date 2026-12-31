/** Keys and the mouse. What is held down is read once for each step; what happens once is told. */
import { Capture } from '../../../arctic-engine/input/capture.ts';
import { Held } from '../../../arctic-engine/input/held.ts';
import { PINGS, type Ping } from '../../../arctic-engine/net/protocol.ts';
import { encode } from '../../../arctic-engine/sim/walker.ts';

export interface Asked {
  playing(): boolean; /** The menu lies over the game. */ away(): boolean; /** Opens or closes that menu. */ aside(on: boolean): void;
  mute(): void; ping(what: Ping): void; /** To the next bear, or back. False when the player still has one of their own. */ watch(step: number): boolean;
  /** Radians to the side and up. */ turn(x: number, y: number): void; /** Browsers allow sound after this. */ touched(): void;
}

export class Input {
  readonly held = new Held(); readonly mouse: Capture;
  constructor(view: () => HTMLElement, asked: Asked) {
    const { held } = this;
    this.mouse = new Capture(view, () => { if (asked.playing() && !asked.away() && document.hasFocus()) asked.aside(true); }, () => asked.playing() && !asked.away());
    addEventListener('keydown', (e) => {
      if ((e.code === 'Escape' || (e.code === 'KeyP' && !(e.target instanceof HTMLInputElement))) && !e.repeat && asked.playing()) { asked.aside(!asked.away()); e.preventDefault(); return; }
      if (asked.away() || !asked.playing() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyM' && !e.repeat) asked.mute();
      const ping = PINGS[Number(/^Digit([1-5])$/.exec(e.code)?.[1] ?? 0) - 1]; if (ping && !e.repeat) asked.ping(ping);
      if (e.code === 'Tab' && asked.watch(e.shiftKey ? -1 : 1)) e.preventDefault();
      if (/^(Key[WASDEC]|Arrow|Space|Shift)/.test(e.code)) { held.press(e.code); e.preventDefault(); asked.touched(); }
    });
    addEventListener('mousemove', (e) => { if (asked.playing() && (this.mouse.held || e.buttons & 1)) asked.turn(e.movementX * 0.0032, e.movementY * 0.0026); });
    document.addEventListener('click', (e) => { if (asked.playing() && e.target === view()) { asked.touched(); this.mouse.ask(); } });
  }
  /** What the bear is told to do, seen from a camera that looks along `yaw`. */
  keys(yaw: number): number {
    const { held } = this, x = held.either(['KeyD'], ['KeyA']), z = held.either(['KeyW'], ['KeyS']);
    return encode({ heading: x || z ? yaw + Math.atan2(-x, z) : null, jump: held.on('Space'), act: held.on('KeyE'), walk: held.on('ShiftLeft', 'ShiftRight') });
  }
}
