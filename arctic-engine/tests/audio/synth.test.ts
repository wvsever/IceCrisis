import { afterEach, expect, it, vi } from 'vitest';
import { Synth } from '../../audio/synth.ts';

/** As much of the browser's sound as is needed to see what is asked of it. */
class Param { value = 0; calls: [string, number, number][] = []; }
for (const name of ['setValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime'] as const) Object.assign(Param.prototype, { [name](this: Param, v: number, t: number) { this.calls.push([name, v, t]); this.value = v; } });
const made: Context[] = [];
class Context {
  state = 'running'; currentTime = 10; sampleRate = 100; destination = {}; gains: { gain: Param }[] = []; resume = vi.fn();
  constructor() { made.push(this); }
  private node() { return { gain: new Param(), frequency: new Param(), Q: new Param(), connect: (to: unknown) => to, start: vi.fn(), stop: vi.fn() }; }
  pans: { pan: Param; connect: (to: unknown) => unknown }[] = []; createStereoPanner() { const p = { pan: new Param(), connect: vi.fn() }; this.pans.push(p); return p; }
  createGain() { const g = this.node(); this.gains.push(g); return g; }
  createDynamicsCompressor() { return this.node(); } createBiquadFilter() { return this.node(); } createOscillator() { return this.node(); } createBufferSource() { return this.node(); }
  createBuffer(_: number, size: number) { return { getChannelData: () => new Float32Array(size) }; }
}
class Sound extends Synth { built = 0; protected override build() { this.built++; } from(side: number) { this.beside(side, () => this.beep(1)); return this.into.length === 1 && this.into[0] === this.out; } beep(loud: number) { this.tone(1, 0.5, 440, 440, loud); this.hiss(0, 0.4, 'lowpass', 400, 100, loud); } }
afterEach(() => { vi.unstubAllGlobals(); made.length = 0; });

it('starts once, as loud as was asked before, and wakes up again', () => {
  vi.stubGlobal('AudioContext', Context); const sound = new Sound({ level: 0.5, full: 0.8 }); sound.level = 1; sound.start(); sound.start(); const [c] = made;
  expect([made.length, sound.built, c!.gains[0]!.gain.value]).toEqual([1, 1, 0.8]); c!.state = 'suspended'; sound.start(); expect(c!.resume).toHaveBeenCalledTimes(1);
  sound.mute(true); expect(c!.gains[0]!.gain.value).toBe(0); sound.level = 0.5; expect(c!.gains[0]!.gain.value).toBe(0); sound.mute(false); expect(c!.gains[0]!.gain.value).toBe(0.4);
});
it('stays silent when it was muted before it started', () => { vi.stubGlobal('AudioContext', Context); const sound = new Sound({ level: 1 }); sound.mute(true); sound.start(); expect(made[0]!.gains[0]!.gain.value).toBe(0); });
it('never ramps to nothing, which the browser refuses', () => {
  vi.stubGlobal('AudioContext', Context); const sound = new Sound({ level: 1 }); sound.start(); sound.beep(0);
  const [, tone, hiss] = made[0]!.gains; for (const g of [tone!, hiss!]) { expect(g.gain.calls.length).toBe(3); for (const [, v] of g.gain.calls) expect(v).toBeGreaterThan(0); } expect(tone!.gain.calls.map(([, , t]) => t)).toEqual([11, 11.012, 11.5]);
});
it('lets a sound come from one side, and the next from the middle again', () => {
  vi.stubGlobal('AudioContext', Context); const sound = new Sound({ level: 1 }); sound.start(); expect(sound.from(-3)).toBe(true); expect(sound.from(0)).toBe(true); const [c] = made; expect(c!.pans.map((p) => p.pan.value)).toEqual([-1]); expect(c!.pans[0]!.connect).toHaveBeenCalledWith(c!.gains[0]);
});
