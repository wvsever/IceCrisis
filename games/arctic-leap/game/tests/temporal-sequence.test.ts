import { describe, expect, test } from 'vitest';
import { PerspectiveCamera, Vector4 } from 'three';
import { GpuFrames, MAX_GPU_FRAMES_IN_FLIGHT } from '../src/rendering/gpu-frames';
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

  test('two admitted frames have distinct samples without resetting', () => {
    const t=new TemporalSequence(), a=t.begin(), b=t.begin();
    expect([a.index,b.index]).toEqual([0,1]);
    expect(a.generation).toBe(b.generation);
    expect(t.complete(a)).toBe(true);
    t.abort(a);
    const c=t.begin();
    expect(c.index).toBe(2);
    expect(t.complete(b)).toBe(true);
    expect(t.complete(c)).toBe(true);
    expect(t.diagnostics()).toMatchObject({lastReset:'initial',acceptedSamples:3});
  });

  test('out-of-order completion buffers a successor and finally-abort is harmless', () => {
    const t=new TemporalSequence(), a=t.begin(), b=t.begin();
    expect(t.complete(b)).toBe(true);
    t.abort(b);
    expect(t.complete(b)).toBe(false);
    expect(t.diagnostics()).toMatchObject({lastReset:'initial',acceptedSamples:0});
    expect(t.complete(a)).toBe(true);
    expect(t.diagnostics()).toMatchObject({lastReset:'initial',acceptedSamples:2});
    expect(t.begin().index).toBe(2);
  });

  test('predecessor failure discards buffered successors and restarts the phase', () => {
    const t=new TemporalSequence(), a=t.begin(), b=t.begin();
    t.complete(b);
    t.abort(a);
    expect(t.complete(b)).toBe(false);
    expect(t.diagnostics()).toMatchObject({lastReset:'failed-frame',acceptedSamples:0});
    expect(t.begin().index).toBe(0);
  });

  test('overflow fences old tickets rather than growing the ordered window', () => {
    const t=new TemporalSequence(MAX_GPU_FRAMES_IN_FLIGHT);
    const old=Array.from({length:MAX_GPU_FRAMES_IN_FLIGHT},()=>t.begin());
    const next=t.begin();
    expect(t.diagnostics().lastReset).toBe('overlap');
    expect(next.index).toBe(0);
    for(const ticket of old) {
      expect(t.complete(ticket)).toBe(false);
      t.abort(ticket);
    }
    expect(t.complete(next)).toBe(true);
    expect(t.diagnostics().acceptedSamples).toBe(1);
  });

  test('a reset during two outstanding frames rejects both stale completions', () => {
    const t=new TemporalSequence(), a=t.begin(), b=t.begin();
    t.complete(b);
    t.invalidate('resolution');
    const fresh=t.begin();
    expect(t.complete(a)).toBe(false);
    expect(t.complete(b)).toBe(false);
    t.abort(a,'device-loss');
    expect(t.complete(fresh)).toBe(true);
    expect(t.diagnostics()).toMatchObject({lastReset:'resolution',acceptedSamples:1});
  });

  test('GpuFrames warm-up and three-frame pipeline preserve temporal phase', async () => {
    const t=new TemporalSequence(MAX_GPU_FRAMES_IN_FLIGHT), indices:number[]=[], finish:(()=>void)[]=[], failures:string[]=[];
    const device={pushErrorScope(){},async popErrorScope(){return null;}};
    const frames=new GpuFrames(device,()=>true,message=>failures.push(message));
    const draw=()=>frames.draw(async()=>{
      const ticket=t.begin();
      indices.push(ticket.index);
      try {
        await new Promise<void>(resolve=>finish.push(resolve));
        t.complete(ticket);
      } finally { t.abort(ticket); }
    });
    const settle=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    finish.shift()!();
    await settle();
    expect(frames.completed).toBe(1);
    for (let i=0;i<MAX_GPU_FRAMES_IN_FLIGHT;i++) expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    const [first,second,third]=finish.splice(0);
    second!();
    await settle();
    expect(t.diagnostics().acceptedSamples).toBe(1);
    first!();
    third!();
    await settle();
    expect(indices).toEqual([0,1,2,3]);
    expect(frames.completed).toBe(4);
    expect(t.diagnostics()).toMatchObject({lastReset:'initial',acceptedSamples:4});
    expect(failures).toEqual([]);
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
