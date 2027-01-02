/** Pedals, buttons and a steering pad for thumbs. Each finger holds one thing, and a finger that is lost in any way lets go of it. */
import { Wheel } from '../../../arctic-engine/input/wheel.ts';
import { shaped } from './tilt.ts';

export type Pedal = 'gas' | 'brake' | 'hand' | 'back';
/** Pixels from where the thumb came down to the whole wheel. */
const REACH = 64;
/** Milliseconds that a tap lasts at least, so that it is not over before a slow picture looks. */
const TAP = 100;
export class Touch {
  private readonly fingers = new Map<number, Pedal>(); private readonly tapped = new Map<Pedal, number>(); private thumb: { id: number; x: number } | null = null; private want = 0;
  /** The pad lets go at once, but not in one step. */ private readonly wheel = new Wheel(14, 14);
  private readonly pad: HTMLElement; private readonly knob: HTMLElement;
  constructor(pad: HTMLElement, pedals: Readonly<Record<Pedal, HTMLElement>>) {
    this.pad = pad; this.knob = pad.firstElementChild as HTMLElement;
    for (const [name, el] of Object.entries(pedals) as [Pedal, HTMLElement][]) this.hold(el, (e) => { this.fingers.set(e.pointerId, name); this.tapped.set(name, performance.now() + TAP); el.classList.add('down'); }, (e) => { this.fingers.delete(e.pointerId); el.classList.toggle('down', this.held(name)); });
    this.hold(pad, (e) => { if (!this.thumb) { this.thumb = { id: e.pointerId, x: e.clientX }; this.turn(0); } }, (e) => { if (this.thumb?.id === e.pointerId) { this.thumb = null; this.turn(0); } });
    pad.addEventListener('pointermove', (e) => { if (this.thumb?.id === e.pointerId) this.turn((e.clientX - this.thumb.x) / REACH); });
  }
  private hold(el: HTMLElement, down: (e: PointerEvent) => void, up: (e: PointerEvent) => void) {
    el.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* The finger is already gone; its end still arrives. */ } down(e); });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(end, up);
    // Without this a thumb at the edge of the screen swipes back to the last page, and a long press selects.
    el.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false }); el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  private turn(share: number) { const v = Math.max(-1, Math.min(1, share)); this.want = shaped(v, 0.06, 1.3); this.knob.style.transform = `translateX(${v * REACH}px)`; this.pad.classList.toggle('down', !!this.thumb); }
  private held(name: Pedal) { for (const n of this.fingers.values()) if (n === name) return true; return false; }
  on(name: Pedal) { return this.held(name) || performance.now() < (this.tapped.get(name) ?? 0); }
  /** The wheel from the pad, -1 to 1, to the right above zero. */
  step(seconds: number) { return this.wheel.step(this.want, seconds); }
  /** Lets go of everything. Fingers that still lie there have to come down again. */
  clear() { this.fingers.clear(); this.tapped.clear(); this.thumb = null; this.wheel.at = 0; this.turn(0); for (const el of document.querySelectorAll('#pads .down')) el.classList.remove('down'); }
}
