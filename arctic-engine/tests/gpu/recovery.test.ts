import { describe, expect, it } from 'vitest';
import { recovery, type RecoverySettings, type Tab } from '../../gpu/recovery.ts';
import type { Backend, Requested } from '../../gpu/renderer.ts';

/** A tab whose page can be opened again and again. */
function tab(broken = false) {
  const kept = new Map<string, string>(); let clock = 1000, heard: Record<string, () => void> = {};
  const browser: Tab = { now: () => clock, on: (e, run) => { heard[e] = run; }, storage: () => { if (broken) throw new Error('No storage'); return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); } }; } };
  return {
    kept, wait: (ms: number) => { clock += ms; }, tell: (e: string) => heard[e]?.(),
    open(requested: Requested, backend: Backend | null, more: Partial<RecoverySettings> = {}) { heard = {}; const said: [string, boolean][] = []; return { said, ...recovery({ key: 'game', requested, backend: () => backend, stopped: (why, reload) => { said.push([why, reload]); }, ...more }, browser) }; },
  };
}

describe('after the graphics card is lost', () => {
  it('tries WebGPU twice, then WebGL 2, then stops', () => {
    const t = tab();
    for (const backend of ['webgpu', 'webgpu', 'webgl2'] as const) { const p = t.open('auto', backend); expect(p.avoid).toBe(backend === 'webgl2' ? 'repeated-loss' : ''); p.lost('gone'); expect(p.said).toEqual([['gone', backend === 'webgpu']]); }
  });
  it('stays with WebGPU when that was asked for, and stops at the second loss', () => {
    const t = tab(); for (const reload of [true, false]) { const p = t.open('webgpu', 'webgpu'); expect(p.avoid).toBe(''); p.lost('gone'); expect(p.said).toEqual([['gone', reload]]); }
  });
  it('goes to WebGL 2 at once when WebGPU cannot draw the game, and stops when WebGL 2 cannot', () => {
    const t = tab(), a = t.open('auto', 'webgpu'); a.lost('shader', true); expect(a.said).toEqual([['shader', true]]);
    const b = t.open('auto', 'webgl2'); expect(b.avoid).toBe('repeated-loss'); b.lost('shader', true); expect(b.said).toEqual([['shader', false]]);
  });
  it('tries WebGL 2 three times where there is no WebGPU', () => { const t = tab(); expect([1, 2, 3].map(() => { const p = t.open('auto', 'webgl2'); p.lost('gone'); return p.said[0]![1]; })).toEqual([true, true, false]); });
  it('forgets after a while, or when told to', () => {
    const t = tab(); t.open('auto', 'webgpu').lost('a'); t.open('auto', 'webgpu').lost('b'); expect(t.open('auto', null).avoid).toBe('repeated-loss');
    t.wait(5000); expect(t.open('auto', null, { memory: 4000 }).avoid).toBe(''); const p = t.open('auto', null); expect(p.avoid).toBe('repeated-loss'); p.forget(); expect(t.open('auto', null).avoid).toBe('');
  });
  it('never reloads when it cannot count, which would go on for ever', () => { const p = tab(true).open('auto', 'webgpu'); p.lost('gone'); expect(p.said).toEqual([['gone', false]]); });
  it('says it once, and not while the page closes', () => {
    const t = tab(), p = t.open('auto', 'webgpu'); t.tell('pagehide'); p.lost('closing'); expect(p.said).toEqual([]); expect(t.kept.size).toBe(0);
    t.tell('pageshow'); expect(p.said).toEqual([['closing', true]]); p.lost('more'); expect(p.said).toHaveLength(1);
  });
  it('does not count what a phone takes from a page that is put aside, and waits until it is back', () => {
    const t = tab();
    for (let n = 0; n < 4; n++) { const p = t.open('auto', 'webgpu'); expect(p.avoid).toBe(''); t.tell('hide'); t.wait(60_000); p.lost('gone'); expect(p.said).toEqual([]); t.tell('show'); expect(p.said).toEqual([['gone', true]]); }
    // Heard only just after the return.
    const p = t.open('auto', 'webgpu'); t.tell('hide'); t.tell('pagehide'); t.wait(60_000); t.tell('pageshow'); t.tell('show'); t.wait(500); p.lost('gone'); expect(p.said).toEqual([['gone', true]]); expect(t.kept.size).toBe(0);
  });
  it('counts a loss long after a return, and one in the page that was opened after it', () => {
    const t = tab(), p = t.open('auto', 'webgpu'); t.tell('hide'); t.tell('show'); t.wait(5000); p.lost('gone'); expect(t.open('auto', 'webgpu').avoid).toBe(''); t.open('auto', 'webgpu').lost('gone'); expect(t.open('auto', null).avoid).toBe('repeated-loss');
  });
  it('is not misled by something else under its name', () => { const t = tab(); t.kept.set('game', '{"a":1}'); expect(t.open('auto', null).avoid).toBe(''); t.kept.set('game', 'x'); expect(t.open('auto', null).avoid).toBe(''); });
});
