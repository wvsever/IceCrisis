/** Which keys are down. A game decides which ones it wants and what they mean. */
export class Held {
  readonly codes = new Set<string>();
  /** A window that loses the keyboard hears nothing of keys that are let go, so then none is held. */
  constructor(page: EventTarget = window) { page.addEventListener('keyup', (e) => this.codes.delete((e as KeyboardEvent).code)); page.addEventListener('blur', () => this.clear()); }
  press(code: string) { this.codes.add(code); }
  clear() { this.codes.clear(); }
  /** Whether one of these is down. */
  on(...codes: string[]) { return codes.some((c) => this.codes.has(c)); }
  /** -1, 0 or 1. */
  either(more: readonly string[], less: readonly string[]) { return Number(this.on(...more)) - Number(this.on(...less)); }
}
