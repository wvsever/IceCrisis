import { expect, test } from 'vitest';
import { recording, shares, TURNS } from '../src/engine-sound.ts';
const RATE = 24_000;
/** How loud one pitch is in a piece. */
const pitch = (a: Float32Array, hz: number) => { let c = 0, s = 0; a.forEach((v, n) => { c += v * Math.cos((2 * Math.PI * hz * n) / RATE); s += v * Math.sin((2 * Math.PI * hz * n) / RATE); }); return Math.hypot(c, s) / a.length; };
test('the engine is heard at the turns it makes, and repeats without a click', () => {
  for (const rpm of TURNS) for (const gas of [true, false]) {
    const a = recording(rpm, gas, RATE), fires = rpm / 30; let most = 0, jump = 0; for (let n = 1; n < a.length; n++) jump = Math.max(jump, Math.abs(a[n]! - a[n - 1]!)); for (const v of a) { most = Math.max(most, Math.abs(v)); expect(v === v).toBe(true); }
    expect(most).toBeGreaterThan(0.25); expect(most).toBeLessThanOrEqual(1); expect(Math.abs(a[0]! - a[a.length - 1]!)).toBeLessThanOrEqual(jump);
    // Four firings in two turns: that note stands out from what lies beside it.
    if (gas) expect(pitch(a, fires)).toBeGreaterThan(pitch(a, fires * 1.13) * 4);
  }
});
test('two recordings at most share the sound, and it never falls away between them', () => { for (let rpm = 600; rpm < 8000; rpm += 50) { const s = shares(rpm), on = s.filter((v) => v > 0); expect(on.length).toBeLessThanOrEqual(2); expect(on.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(0.99); } });
