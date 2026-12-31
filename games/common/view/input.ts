/** Keys and the mouse. What is held down is read once for each step; what happens once is told. */
import { PINGS, type Ping } from '../net/protocol.ts';
import { encode } from '../sim/walker.ts';

export interface Asked {
  playing(): boolean; /** The menu lies over the game. */ away(): boolean; /** Opens or closes that menu. */ aside(on: boolean): void;
  mute(): void; ping(what: Ping): void; /** To the next bear, or back. False when the player still has one of their own. */ watch(step: number): boolean;
  /** Radians to the side and up. */ turn(x: number, y: number): void; /** Browsers allow sound after this. */ touched(): void;
}

export class Input {
  readonly held = new Set<string>();
  constructor(asked: Asked) {
    const { held } = this;
    // Escape first lets go of the mouse: the browser keeps that press for itself, but tells that the mouse is free.
    let locked = false; document.addEventListener('pointerlockchange', () => { const on = !!document.pointerLockElement; if (locked && !on && asked.playing() && !asked.away() && document.hasFocus()) asked.aside(true); locked = on; });
    addEventListener('keydown', (e) => {
      if ((e.code === 'Escape' || (e.code === 'KeyP' && !(e.target instanceof HTMLInputElement))) && !e.repeat && asked.playing()) { asked.aside(!asked.away()); e.preventDefault(); return; }
      if (asked.away() || !asked.playing() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'KeyM' && !e.repeat) asked.mute();
      const ping = PINGS[Number(/^Digit([1-5])$/.exec(e.code)?.[1] ?? 0) - 1]; if (ping && !e.repeat) asked.ping(ping);
      if (e.code === 'Tab' && asked.watch(e.shiftKey ? -1 : 1)) e.preventDefault();
      if (/^(Key[WASDEC]|Arrow|Space|Shift)/.test(e.code)) { held.add(e.code); e.preventDefault(); asked.touched(); }
    });
    addEventListener('keyup', (e) => held.delete(e.code)); addEventListener('blur', () => held.clear());
    addEventListener('mousemove', (e) => { if (asked.playing() && (document.pointerLockElement || e.buttons & 1)) asked.turn(e.movementX * 0.0032, e.movementY * 0.0026); });
    document.addEventListener('click', (e) => { if (asked.playing() && (e.target as HTMLElement).id === 'view') { asked.touched(); (e.target as HTMLElement).requestPointerLock?.(); } });
  }
  on(...codes: string[]) { return codes.some((c) => this.held.has(c)); }
  /** One of two keys, as -1, 0 or 1. */
  either(more: string, less: string) { return Number(this.held.has(more)) - Number(this.held.has(less)); }
  clear() { this.held.clear(); }
  /** What the bear is told to do, seen from a camera that looks along `yaw`. */
  keys(yaw: number): number {
    const x = this.either('KeyD', 'KeyA'), z = this.either('KeyW', 'KeyS');
    return encode({ heading: x || z ? yaw + Math.atan2(-x, z) : null, jump: this.on('Space'), act: this.on('KeyE'), walk: this.on('ShiftLeft', 'ShiftRight') });
  }
}
