import { describe, expect, test } from 'vitest';
import { PerspectiveCamera, Vector4 } from 'three';
import { TemporalSequence, temporalJitter, jitteredProjection, type TemporalReset } from '../src/rendering/temporal-sequence';

describe('AR-09 deterministic temporal sample lifecycle', () => {
  test('fixed bounded Halton cycle, independent of clock', () => {
    expect(temporalJitter(0)[0]).toBe(0);
    expect(temporalJitter(0)[1]).toBeCloseTo(-1/6);
    expect(temporalJitter(1)[0]).toBe(-0.25);
    expect(temporalJitter(1)[1]).toBeCloseTo(1/6);
    const cycle=Array.from({length:8},(_,i)=>temporalJitter(i));
    expect(new Set(cycle.map(j=>j.join(','))).size).toBe(8);
    expect(cycle.every(j=>j.every(v=>Math.abs(v)<0.5))).toBe(true);
    expect(temporalJitter(8)).toEqual(cycle[0]);
    expect(()=>temporalJitter(-1)).toThrow();
  });

  test('projection is translated in NDC without changing source camera or depth', () => {
    const camera=new PerspectiveCamera(55,16/9,0.1,100);
    const original=camera.projectionMatrix.clone(), inverse=camera.projectionMatrixInverse.clone();
    const point=new Vector4(0.2,0.3,-4,1), a=point.clone().applyMatrix4(original);
    const j=jitteredProjection(original,[0.25,-0.25],800,400), b=point.clone().applyMatrix4(j);
    expect(b.x/b.w-a.x/a.w).toBeCloseTo(0.5/800,12);
    expect(b.y/b.w-a.y/a.w).toBeCloseTo(-0.5/400,12);
    expect(b.z).toBe(a.z);
    expect(b.w).toBe(a.w);
    expect(camera.projectionMatrix.equals(original)).toBe(true);
    expect(camera.projectionMatrixInverse.equals(inverse)).toBe(true);
    expect(()=>jitteredProjection(original,[0,0],0,400)).toThrow();
    expect(()=>jitteredProjection(original,[0.6,0],800,400)).toThrow();
  });

  test('only accepted ticket advances, never a repeated or copied completion', () => {
    const t=new TemporalSequence(), a=t.begin();
    expect(t.complete({...a})).toBe(false);
    expect(t.complete(a)).toBe(true);
    expect(t.complete(a)).toBe(false);
    const b=t.begin();
    expect(b.index).toBe(1);
    expect(t.complete(b)).toBe(true);
    expect(t.diagnostics().acceptedSamples).toBe(2);
  });

  const resets: TemporalReset[]=['resolution','replay','camera-cut','model','lighting','device-loss'];
  test.each(resets)('%s invalidates pending samples and restarts the phase', reason => {
    const t=new TemporalSequence();
    t.complete(t.begin());
    const stale=t.begin();
    t.invalidate(reason);
    const current=t.begin();
    expect(current.index).toBe(0);
    expect(current.generation).toBeGreaterThan(stale.generation);
    expect(current.jitter).toEqual(temporalJitter(0));
    expect(t.complete(stale)).toBe(false);
    t.abort(stale);
    expect(t.complete(current)).toBe(true);
    expect(t.diagnostics()).toMatchObject({acceptedSamples:1,lastReset:reason});
  });

  test('failed or overlapping submission fences previous work', () => {
    const t=new TemporalSequence(), a=t.begin(), b=t.begin();
    expect(t.diagnostics().lastReset).toBe('overlap');
    expect(t.complete(a)).toBe(false);
    t.abort(b);
    expect(t.diagnostics()).toMatchObject({lastReset:'failed-frame',acceptedSamples:0});
    expect(t.begin().index).toBe(0);
  });

  test('disposal is terminal; stale completions cannot revive history', () => {
    const t=new TemporalSequence(), a=t.begin();
    t.invalidate('disposed');
    t.abort(a,'device-loss');
    expect(t.complete(a)).toBe(false);
    expect(()=>t.begin()).toThrow('disposed');
    expect(t.diagnostics()).toMatchObject({disposed:true,lastReset:'disposed',acceptedSamples:0});
  });
});
