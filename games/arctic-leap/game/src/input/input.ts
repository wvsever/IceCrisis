import { A, B, DOWN, LEFT, Pad, RB, RIGHT, RT, START, UP, X, Y } from '../../../../../arctic-engine/input/pad.ts';
import { JUMP } from '../simulation/constants';
import { clamp, wrapAngle } from '../simulation/math';
import type { Controls } from '../simulation/simulation';

const SENSITIVITY = 0.0024;
/** Radians a second that the right stick turns the view at the rim. */
const TURN = 2.8;
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyE', 'KeyQ', 'KeyB']);

export interface InputEvents { pause(): void; toggleCollision(): void }

/** Keyboard, mouse and gamepad, scoped to the canvas. Does nothing while inactive. */
export class Input {
  aimYaw = 0;
  aimPitch = JUMP.defaultAngle;
  private active = false;
  private readonly keys = new Set<string>();
  private catchPressed = false;
  private cancelPressed = false;
  private dragging = false;
  /** Set by the browser's announcement: movement reported before it can be a jump to the capture point. */
  private captured = false;
  private capturedAt = 0;
  /** Requests to capture the mouse that the browser has not answered yet. */
  private asked = 0;
  /** The browser refused to capture the mouse. */
  private refused = false;
  /** The player has aimed by dragging, so clicks are meant for the game and not for capturing. */
  private dragged = false;
  private readonly pad = new Pad();
  private readonly listeners = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly events: InputEvents, private readonly dragOnly: boolean) {
    const { signal } = this.listeners;
    addEventListener('keydown', (e) => this.keyDown(e), { signal });
    addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    addEventListener('mousemove', (e) => {
      if (!this.active || (!this.captured && !this.dragging)) return;
      // Movement from before the capture can arrive late and would swing the view.
      if (this.captured && e.timeStamp < this.capturedAt) return;
      // So can the browser's own jump to the capture point, before it announces the capture; its answer may come earlier still.
      // A drag aims once capturing is refused.
      if (!this.captured && (this.asked || document.pointerLockElement === this.canvas)) return;
      if (!this.captured) this.dragged = true;
      this.aim(e.movementX, e.movementY);
    }, { signal });
    addEventListener('mouseup', (e) => { if (!e.buttons) this.dragging = false; }, { signal });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      e.preventDefault();
      canvas.focus();
      if (e.button === 0 && (this.captured || this.dragOnly || this.dragged)) this.catchPressed = true;
      if (!this.captured) { this.dragging = true; this.capture(); }
    }, { signal });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    addEventListener('blur', () => this.events.pause(), { signal });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.events.pause(); }, { signal });
    // The browser takes Esc itself while the mouse is captured; losing the capture is the pause signal.
    document.addEventListener('pointerlockchange', () => {
      this.captured = document.pointerLockElement === this.canvas;
      this.capturedAt = performance.now();
      if (this.captured) this.refused = false;
      if (!this.captured) this.events.pause();
      else if (!this.active) document.exitPointerLock();
    }, { signal });
  }

  /** What the player should know about aiming, or nothing. */
  get notice() { return this.refused && !this.captured && !this.dragged ? 'Click to capture the mouse, or drag to aim' : ''; }

  activate() {
    this.active = true;
    this.canvas.focus();
    this.capture();
  }

  /** Drops every held key and any charge in progress. */
  deactivate() {
    this.active = this.dragging = this.catchPressed = false;
    this.cancelPressed = true;
    this.keys.clear();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  /** Capturing the mouse is optional: when the browser refuses, dragging keeps working. */
  private capture() {
    if (this.dragOnly || this.captured || !this.canvas.requestPointerLock) return;
    const refuse = () => { this.refused = true; };
    this.asked++;
    const answered = () => { this.asked--; };
    try { void Promise.resolve(this.canvas.requestPointerLock()).catch(refuse).finally(answered); } catch { refuse(); answered(); }
  }

  private keyDown(e: KeyboardEvent) {
    if (!this.active || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') { this.events.pause(); return; }
    if (!GAME_KEYS.has(e.code)) return;
    e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    if (e.code === 'KeyQ') this.cancelPressed = true;
    if (e.code === 'KeyB') this.events.toggleCollision();
  }

  /** Looks at the gamepad, once for each picture. While the game waits it returns whether Start or A was pressed, for the first button of the panel. */
  poll(seconds: number): boolean {
    const { pad } = this;
    pad.read();
    if (!this.active) return pad.pressed(START) || pad.pressed(A);
    if (pad.pressed(START)) { this.events.pause(); return false; }
    if (pad.pressed(B)) this.cancelPressed = true;
    if (pad.pressed(X) || pad.pressed(RT) || pad.pressed(RB)) this.catchPressed = true;
    const [x, y] = pad.right, turn = TURN * seconds / SENSITIVITY;
    // Slow near the middle, to place a landing.
    if (x || y) this.aim(x * Math.abs(x) * turn, y * Math.abs(y) * turn * 0.6);
    return false;
  }

  private aim(dx: number, dy: number) {
    this.aimYaw = wrapAngle(this.aimYaw - dx * SENSITIVITY);
    this.aimPitch = clamp(this.aimPitch - dy * SENSITIVITY, JUMP.minAngle, JUMP.maxAngle);
  }

  /** Controls for the next tick. Single presses are reported exactly once. */
  take(): Controls {
    const down = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    const { pad } = this, on = (button: number) => this.active && pad.on(button), push = this.active ? pad.left : [0, 0] as const;
    const keyAhead = Number(down('KeyW') || on(UP)) - Number(down('KeyS') || on(DOWN)), keyRight = Number(down('KeyD') || on(RIGHT)) - Number(down('KeyA') || on(LEFT));
    const keys = keyAhead !== 0 || keyRight !== 0, ahead = keys ? keyAhead : -push[1], right = keys ? keyRight : push[0];
    const sin = Math.sin(this.aimYaw), cos = Math.cos(this.aimYaw);
    const controls: Controls = {
      moveX: sin * ahead - cos * right, moveZ: cos * ahead + sin * right, walk: down('ShiftLeft', 'ShiftRight'),
      aimYaw: this.aimYaw, aimPitch: this.aimPitch, charge: down('Space') || on(A), cancel: this.cancelPressed, catch: this.catchPressed, climb: down('KeyE') || on(Y),
    };
    this.cancelPressed = this.catchPressed = false;
    return controls;
  }

  dispose() {
    this.deactivate();
    this.listeners.abort();
  }
}
