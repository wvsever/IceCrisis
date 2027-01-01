import { describe, expect, it } from 'vitest';
import { gapOf, medalOf, packed, unpacked } from '../src/records.ts';
import { autopilot } from '../src/sim/driver.ts';
import { newRun, RATE, step, type Keys, type Run } from '../src/sim/rally.ts';
import { stage as stageOf } from '../src/sim/stage.ts';
import { Copy, Passed, rulesOf, Tape } from '../src/sim/tape.ts';

const stage = stageOf();
/** Drives with a tape that keeps it. */
function kept(brave: number, most = RATE * 400, drive: (k: Keys, r: Run) => Keys = (k) => k) { const r = newRun(stage), tape = new Tape(), passed = new Passed(); for (let n = 0; n < most && r.finish === null; n++) { step(stage, r, tape.add(drive(autopilot(stage, r, brave), r))); passed.mark(r); } return { r, tape, passed }; }
const gold = kept(0.74), silver = kept(0.66), bronze = kept(0.56);

describe('a tape', () => {
  it('gives the whole run again, to the last bit, also after it was kept as words', () => {
    const tape = unpacked(packed(gold.tape, 'x', gold.r.finish!), 'x', gold.r.finish!)!, copy = new Copy(stage, tape); while (!copy.ended) copy.step(); expect(copy.run).toEqual(gold.r);
  });
  it('also gives a run again in which everything goes wrong', () => {
    const wild = kept(0.9, RATE * 60, (k, r) => (r.tick > 600 ? { ...k, gas: 1, wheel: Math.sin(r.tick / 40), hand: r.tick % 90 < 20, back: r.tick % 1500 === 0 } : k)); expect(wild.r.resets).toBeGreaterThan(0); expect(wild.r.car.harm.body).toBeGreaterThan(0); const copy = new Copy(stage, wild.tape); while (!copy.ended) copy.step(); expect(copy.run).toEqual(wild.r);
  });
  it('keeps every position that it gives', () => { const t = new Tape(); for (let n = -10; n <= 10; n++) { const k = t.add({ wheel: n / 10, gas: Math.abs(n) / 10, brake: 1 - Math.abs(n) / 10, hand: n % 2 === 0, back: n % 3 === 0 }); expect(Math.abs(k.wheel - n / 10)).toBeLessThan(0.005); expect(new Tape(t.data, t.data.length).add(k)).toEqual(k); } expect(t.at(99)).toEqual({ gas: 0, brake: 0, wheel: 0, hand: false, back: false }); expect(t.at(10).wheel).toBe(0); });
  it('is not believed when it is broken, of other rules, or of another time', () => { const words = packed(gold.tape, 'x', 100); expect(words.length).toBeLessThan(80_000); expect(unpacked(words, 'x', 100)).not.toBeNull(); for (const [w, r, f] of [[words, 'y', 100], [words, 'x', 101], [words, 'x', undefined], [null, 'x', 100], ['', 'x', 100], ['x:100:', 'x', 100], ['x:100:%%%', 'x', 100], ['x:100:AAAAAA==', 'x', 100]] as const) expect(unpacked(w, r, f)).toBeNull(); });
  it('knows the rules by what they do', () => { expect(rulesOf(stage)).toBe(rulesOf(stage)); expect(rulesOf({ ...stage, surface: (x, z) => { const s = stage.surface(x, z); return { ...s, grip: s.grip * 1.01 }; } })).not.toBe(rulesOf(stage)); });
});
describe('a race against the ghost', () => {
  it('says who is ahead', () => { expect(silver.passed.behind(gold.passed)).toBeGreaterThan(5 * RATE); expect(gold.passed.behind(silver.passed)).toBe(-silver.passed.behind(gold.passed)!); expect(new Passed().behind(gold.passed)).toBeNull(); expect([gapOf(72, 60), gapOf(-30, 60), gapOf(1, 60)]).toEqual(['+1.2', '-0.5', '±0.0']); });
});
describe('medals', () => {
  it('can all be won without hitting anything', () => { expect([gold, silver, bronze].map(({ r }) => medalOf(r.finish!, stage.medals))).toEqual(['gold', 'silver', 'bronze']); for (const { r } of [gold, silver, bronze]) { expect(r.down).toEqual([]); expect(r.resets).toBe(0); } expect(medalOf(stage.medals[2] + 1, stage.medals)).toBeNull(); });
});
