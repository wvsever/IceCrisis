/** The motion sensor of a phone. iPhones ask the player first, and only from a tap. What it says stays on the phone. */
import type { TiltWheel } from './tilt.ts';

/** Milliseconds without a sample until the sensor counts as gone. Some browsers are silent while the phone is quite still, which no hand is for so long. */
const GONE = 1500;
export type Answer = 'on' | 'denied' | 'none' | 'insecure';
export const WORDS: Record<Exclude<Answer, 'on'>, string> = {
  denied: 'Motion was not allowed, so you steer with your thumb. To be asked again, close this tab and open the game in a new one.',
  none: 'This device sends no motion, so you steer with your thumb.',
  insecure: 'Motion only works on a page with https, so you steer with your thumb.',
};
export class Motion {
  private readonly wheel: TiltWheel; private hears = false; private first: (() => void) | null = null;
  constructor(wheel: TiltWheel) { this.wheel = wheel; }
  get live() { return this.hears && performance.now() - this.wheel.heard < GONE; }
  /** Call it straight from a tap, with nothing awaited before it. */
  async ask(): Promise<Answer> {
    if (!isSecureContext) return 'insecure'; if (!('DeviceOrientationEvent' in window)) return 'none';
    const { requestPermission } = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (requestPermission) try { if (await requestPermission.call(DeviceOrientationEvent) !== 'granted') return 'denied'; } catch { return 'denied'; }
    const sample = new Promise<Answer>((done) => { const late = setTimeout(() => { this.first = null; done('none'); }, GONE); this.first = () => { clearTimeout(late); this.first = null; done('on'); }; });
    if (!this.hears) { this.hears = true; addEventListener('deviceorientation', this.hear); } const answer = await sample; if (answer !== 'on') this.stop(); return answer;
  }
  stop() { if (this.hears) removeEventListener('deviceorientation', this.hear); this.hears = false; }
  private readonly hear = (e: DeviceOrientationEvent) => { if (this.wheel.hear(e.beta, e.gamma, performance.now())) this.first?.(); };
}
