import { describe, expect, it } from 'vitest';
import { ResidentBufferPair } from '../src/rendering/resident-buffer-pair';
import type { NativeCompute } from '../../../../arctic-engine/gpu/compute/native-compute.ts';
import { vi } from 'vitest';

describe('resident buffer pair cursor',()=>{
  it('initializes, rejects missing ticks and does not advance on failed submission',()=>{
    vi.stubGlobal('GPUBufferUsage',{STORAGE:1,COPY_SRC:2,COPY_DST:4});
    const released:string[]=[];
    const c={allocate:(id:string)=>({id}),release:(id:string)=>released.push(id),assertReady(){},
      initializeBuffer(){},snapshot:()=>({phase:'ready'})} as unknown as NativeCompute;
    try {
      const pair=new ResidentBufferPair(c,'test',16);
      expect(()=>pair.advance(1,()=>{})).toThrow();
      pair.reset(new ArrayBuffer(16),5);
      expect(()=>pair.advance(7,()=>{})).toThrow();
      expect(()=>pair.advance(6,()=>{throw Error('encode');})).toThrow();
      expect(pair.snapshot()).toMatchObject({tick:5,activeIndex:0});
      pair.advance(6,(a,b)=>{expect([a,b]).toEqual([0,1]);});
      expect(pair.snapshot()).toMatchObject({tick:6,activeIndex:1});
      pair.dispose();pair.dispose();
      expect(released).toEqual(['test:0','test:1']);
    } finally {vi.unstubAllGlobals();}
  });
});
