import { expect, it } from 'vitest';
import { middle, Speed, type Seen } from '../src/speed.ts';
const SEEN: Seen = { gpu: 'A card', backend: 'webgpu', width: 1920, height: 1080, level: 1, light: 'night', land: false, reason: 'native-webgpu', stage: 'frozen-fjord', scale: 1.5, screen: 3, input: 'keys', loaded: 12.34, build: { sha: '0123456789abcdef', time: '2027-01-02T10:11:12.000Z' } };
it('tells how fast pictures come, and what the snow takes', async () => {
  const speed = new Speed(); expect(speed.any).toBe(false); for (let n = 0; n < 200; n++) speed.picture(n * 20, true, null); expect(speed.any).toBe(true); speed.picture(9999, false, null);
  speed.places = [{ s: 208.4, whole: 9.5, bare: 3.25 }]; const words = speed.words(SEEN);
  expect(words).toContain('A card (webgpu)'); expect(words).toContain('1 step below'); expect(words).toContain('half within 20.0 ms'); expect(words).toContain('the snow takes 6.3 ms'); expect(middle([9, 1, 5])).toBe(5);
});
it('tells minute by minute whether it gets slower, and leaves out the pauses', () => {
  const speed = new Speed(); let now = 1000; const drive = (gap: number, much: number) => { for (let n = 0; n < much; n++) speed.picture((now += gap), true, null); };
  drive(20, 2000); speed.picture((now += 20), false, null); now += 500_000; drive(20, 1002); expect(speed.minutes).toEqual([{ fps: 50, p95: 20, late: 0 }]); drive(40, 1500); expect(speed.minutes[1]).toEqual({ fps: 25, p95: 40, late: 1500 });
  const words = speed.words(SEEN); expect(words).toContain('Minute 2: 25.0 FPS, 95% within 40.0 ms, 1500 slower'); expect(words).toContain('0123456789abcdef'); expect(words).toContain('ready after 12.3 s');
  const lines = speed.lines(SEEN); expect(lines[0]).toBe('25 FPS, 40.0 ms (95%: 40.0 ms)'); expect(lines).toContain('webgpu'); expect(speed.lines({ ...SEEN, backend: 'webgl2', reason: 'repeated-loss' })).toContain('webgl2: repeated-loss'); expect(new Speed().lines(SEEN)[0]).toBe('No pictures yet');
});
