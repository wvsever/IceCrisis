import { describe, expect, test } from 'vitest';
import { GpuFrames } from '../src/rendering/gpu-frames';
import { TemporalSequence } from '../../../../arctic-engine/picture/temporal-sequence.ts';

// The sequence itself is tested in the engine; this is how the game's frames use it.
describe('AR-09 temporal samples in the frames of the game', () => {
  test('GpuFrames warm-up and two-frame pipeline preserve temporal phase', async () => {
    const t=new TemporalSequence(), indices:number[]=[], finish:(()=>void)[]=[], failures:string[]=[];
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
    expect(draw()).toBe(true);
    expect(draw()).toBe(true);
    expect(draw()).toBe(false);
    const [first,second]=finish.splice(0);
    second!();
    await settle();
    expect(t.diagnostics().acceptedSamples).toBe(1);
    first!();
    await settle();
    expect(indices).toEqual([0,1,2]);
    expect(frames.completed).toBe(3);
    expect(t.diagnostics()).toMatchObject({lastReset:'initial',acceptedSamples:3});
    expect(failures).toEqual([]);
  });
});
