import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NativeCompute } from '../../gpu/compute/native-compute.ts';
import type { StorageTexture2D } from '../../gpu/compute/storage-texture.ts';

const flags = { COPY_SRC:1, COPY_DST:2, TEXTURE_BINDING:4, STORAGE_BINDING:8, RENDER_ATTACHMENT:16 };
const spec: StorageTexture2D = {width:2,height:2,format:'r32uint',usage:12};
beforeEach(()=>{vi.stubGlobal('GPUTextureUsage',flags);});
afterEach(()=>{vi.unstubAllGlobals();});
function session(limit=64) {
  const destroys: ReturnType<typeof vi.fn>[]=[];
  const createTexture=vi.fn((_descriptor: GPUTextureDescriptor)=>{
    const destroy=vi.fn(); destroys.push(destroy); return {destroy} as unknown as GPUTexture;
  });
  const submit=vi.fn();
  const device={limits:{maxTextureDimension2D:64},createTexture,
    createCommandEncoder:vi.fn(()=>({finish:()=>({})})),queue:{submit},
    addEventListener:vi.fn(),removeEventListener:vi.fn(),lost:new Promise(()=>{})};
  const renderer={backend:{isWebGPUBackend:true,device}};
  const compute=new NativeCompute(renderer as unknown as ConstructorParameters<typeof NativeCompute>[0],
    device as unknown as GPUDevice,limit);
  return {compute,createTexture,destroys,submit};
}
describe('PRG-01 scoped transient texture submissions',()=>{
  it('reuses exact descriptors after submission but never aliases simultaneous leases',()=>{
    const {compute,createTexture,destroys,submit}=session();
    let first:GPUTexture|undefined;
    compute.submitTransientTextures('frame 1',[spec],(_encoder,textures)=>{first=textures[0];});
    compute.submitTransientTextures('frame 2',[spec,spec],(_encoder,textures)=>{
      expect(textures[0]).toBe(first); expect(textures[1]).not.toBe(first);
      expect(compute.transientTextureReport().activeTextures).toBe(2);
      expect(()=>compute.release('@ar01/transient-texture/1')).toThrow();
    });
    expect(createTexture).toHaveBeenCalledTimes(2);
    expect(submit).toHaveBeenCalledTimes(2);
    expect(compute.transientTextureReport()).toEqual({idleTextures:2,idleBytes:32,activeTextures:0,hits:1,misses:2,evictions:0});
    expect(compute.snapshot().reservedBytes).toBe(32);
    compute.trimTransientTextures();
    expect(compute.snapshot().reservedBytes).toBe(0);
    compute.dispose(); for(const destroy of destroys) expect(destroy).toHaveBeenCalledTimes(1);
  });
  it('evicts idle allocations under shared budget pressure and checks descriptor identity',()=>{
    const {compute,createTexture,destroys}=session(32);
    compute.submitTransientTextures('first',[spec,spec],()=>{});
    compute.allocateStorageTexture('persistent',{...spec,width:4});
    expect(destroys[0]).toHaveBeenCalledTimes(1); expect(destroys[1]).toHaveBeenCalledTimes(1);
    expect(compute.transientTextureReport().evictions).toBe(2);
    expect(()=>compute.submitTransientTextures('full',[spec],()=>{})).toThrow();
    compute.release('persistent');
    compute.submitTransientTextures('different',[{...spec,usage:8}],()=>{});
    compute.submitTransientTextures('original',[spec],()=>{});
    expect(createTexture).toHaveBeenCalledTimes(5);
    compute.dispose(); for(const destroy of destroys) expect(destroy).toHaveBeenCalledTimes(1);
  });
  it('cleans failed encodes, rejects nesting and clears all allocations on loss',()=>{
    const {compute,destroys,submit}=session();
    expect(()=>compute.submitTransientTextures('failure',[spec],()=>{throw Error('encode failed');})).toThrow('encode failed');
    expect(submit).not.toHaveBeenCalled();
    expect(compute.snapshot().reservedBytes).toBe(0);
    expect(()=>compute.submitTransientTextures('nested',[spec],()=>{compute.submit('bad',()=>{});})).toThrow('Nested');
    expect(()=>compute.submitTransientTextures('bad return',[spec],()=>42)).toThrow('synchronous');
    expect(submit).not.toHaveBeenCalled();
    compute.submitTransientTextures('good',[spec],()=>{});
    compute.invalidate(); compute.dispose();
    expect(compute.snapshot()).toMatchObject({phase:'disposed',reservedBytes:0,resourceCount:0,
      transientTextures:{idleTextures:0,idleBytes:0,activeTextures:0}});
    for(const destroy of destroys) expect(destroy).toHaveBeenCalledTimes(1);
    expect(()=>compute.submitTransientTextures('stale',[spec],()=>{})).toThrow();
  });
  it('bounds retained descriptors even when budget permits more',()=>{
    const {compute,createTexture}=session(65536);
    for(let width=1;width<=17;width++) compute.submitTransientTextures('frame',[{...spec,width}],()=>{});
    expect(createTexture).toHaveBeenCalledTimes(17);
    expect(compute.transientTextureReport()).toMatchObject({idleTextures:16,evictions:1});
    compute.dispose();
  });
});
