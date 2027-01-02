/** The first gamepad with the usual layout. A game decides what its buttons mean, as it does for keys. */
export const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, SELECT = 8, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
/** Sticks hardly ever rest at zero. */
const DEAD = 0.16;
/** A stick as a direction: nothing near the middle, and from there evenly up to one. Both axes together, so that a slanting push is no shorter and does not snap to an axis. */
export function stick(x = 0, y = 0): readonly [number, number] {
  const far = Math.hypot(x, y); if (far < DEAD) return [0, 0];
  const k = Math.min(1, (far - DEAD) / (0.95 - DEAD)) / far; return [x * k, y * k];
}

export class Pad {
  /** Left and right stick, to the right and down. */ left = stick(); right = stick();
  private down = new Set<number>(); private fresh = new Set<number>();
  /** Looks at the gamepad, once for each picture. Returns whether there is one. */
  read(): boolean {
    const p = typeof navigator === 'undefined' ? undefined : navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard'), before = this.down;
    this.down = new Set(p?.buttons.flatMap((b, n) => (b.value > 0.3 || b.pressed ? [n] : []))); this.fresh = new Set([...this.down].filter((n) => !before.has(n)));
    this.left = stick(p?.axes[0], p?.axes[1]); this.right = stick(p?.axes[2], p?.axes[3]); return !!p;
  }
  /** Whether one of these is down. */
  on(...buttons: number[]) { return buttons.some((n) => this.down.has(n)); }
  /** Whether it went down since the picture before. */
  pressed(button: number) { return this.fresh.has(button); }
  /** Whether anything is used at all. */
  get busy() { return this.down.size > 0 || this.left[0] !== 0 || this.left[1] !== 0; }
}
