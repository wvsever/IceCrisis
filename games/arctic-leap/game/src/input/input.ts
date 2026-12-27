import { JUMP } from '../simulation/constants';
import { clamp, wrapAngle } from '../simulation/math';
import type { Controls } from '../simulation/simulation';

const SENSITIVITY = 0.0024;
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space', 'KeyE', 'KeyQ', 'KeyB']);

export interface InputEvents { pause(): void; toggleCollision(): void }

/** Keyboard and mouse, scoped to the canvas. Does nothing while inactive. */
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
  private readonly listeners = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly events: InputEvents, private readonly dragOnly: boolean) {
    const { signal } = this.listeners;
    addEventListener('keydown', (e) => this.keyDown(e), { signal });
    addEventListener('keyup', (e) => this.keys.delete(e.code), { signal });
    addEventListener('mousemove', (e) => {
      if (this.active && (this.captured || this.dragging)) this.aim(e.movementX, e.movementY);
    }, { signal });
    addEventListener('mouseup', () => { this.dragging = false; }, { signal });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      e.preventDefault();
      canvas.focus();
      if (e.button === 0) this.catchPressed = true;
      if (!this.captured) { this.dragging = true; this.capture(); }
    }, { signal });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
    addEventListener('blur', () => this.events.pause(), { signal });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.events.pause(); }, { signal });
    // The browser takes Esc itself while the mouse is captured; losing the capture is the pause signal.
    document.addEventListener('pointerlockchange', () => {
      this.captured = document.pointerLockElement === this.canvas;
      if (!this.captured) this.events.pause();
      else if (!this.active) document.exitPointerLock();
    }, { signal });
  }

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
    try { void Promise.resolve(this.canvas.requestPointerLock()).catch(() => {}); } catch { /* refused */ }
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

  private aim(dx: number, dy: number) {
    this.aimYaw = wrapAngle(this.aimYaw - dx * SENSITIVITY);
    this.aimPitch = clamp(this.aimPitch - dy * SENSITIVITY, JUMP.minAngle, JUMP.maxAngle);
  }

  /** Controls for the next tick. Single presses are reported exactly once. */
  take(): Controls {
    const down = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    const ahead = Number(down('KeyW')) - Number(down('KeyS')), right = Number(down('KeyD')) - Number(down('KeyA'));
    const sin = Math.sin(this.aimYaw), cos = Math.cos(this.aimYaw);
    const controls: Controls = {
      moveX: sin * ahead - cos * right, moveZ: cos * ahead + sin * right, walk: down('ShiftLeft', 'ShiftRight'),
      aimYaw: this.aimYaw, aimPitch: this.aimPitch, charge: down('Space'), cancel: this.cancelPressed, catch: this.catchPressed, climb: down('KeyE'),
    };
    this.cancelPressed = this.catchPressed = false;
    return controls;
  }

  dispose() {
    this.deactivate();
    this.listeners.abort();
  }
}
