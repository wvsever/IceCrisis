/** The mouse belongs to the game while it looks around. The browser may refuse, answer late, or take it back. */
export class Capture {
  private readonly on: () => HTMLElement; private had = false;
  /** `on` is asked each time, as the canvas is another one after a change to WebGL 2. `lost` is called when the mouse is free again, also after Escape: the browser keeps that press for itself. `wanted` says whether an answer that comes late is still welcome. */
  constructor(on: () => HTMLElement, lost: () => void, wanted: () => boolean = () => true) {
    this.on = on; document.addEventListener('pointerlockchange', () => { const { had } = this; this.had = this.held; if (this.had && !wanted()) this.release(); else if (had && !this.had) lost(); });
  }
  get held() { return document.pointerLockElement === this.on(); }
  /** Only after a click. When it is refused, a game goes on with dragging. */
  ask() { if (!this.held) try { void Promise.resolve(this.on().requestPointerLock?.()).catch(() => {}); } catch { /* Dragging works too. */ } }
  release() { if (this.held) document.exitPointerLock(); }
}
