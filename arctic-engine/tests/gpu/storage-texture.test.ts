import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NativeCompute } from '../../gpu/compute/native-compute.ts';
import { storageTextureBytes, type StorageTexture2D } from '../../gpu/compute/storage-texture.ts';

const flags = { COPY_SRC:1, COPY_DST:2, TEXTURE_BINDING:4, STORAGE_BINDING:8, RENDER_ATTACHMENT:16 };
const spec: StorageTexture2D = {width:2,height:3,format:'rgba16float',usage:flags.STORAGE_BINDING | flags.TEXTURE_BINDING};
beforeEach(()=>{vi.stubGlobal('GPUTextureUsage',flags);});
afterEach(()=>{vi.unstubAllGlobals();});

function session(limit=64) {
  const destroy=vi.fn();
  const texture={destroy} as unknown as GPUTexture;
  const createTexture=vi.fn((_descriptor: GPUTextureDescriptor)=>texture);
  const device={limits:{maxTextureDimension2D:16},createTexture,
    addEventListener:vi.fn(),removeEventListener:vi.fn(),lost:new Promise(()=>{})};
  const renderer={backend:{isWebGPUBackend:true,device}};
  const compute=new NativeCompute(renderer as unknown as ConstructorParameters<typeof NativeCompute>[0],
    device as unknown as GPUDevice,limit);
  return {compute,createTexture,destroy,texture};
}

describe('PRG-01 native storage texture ownership',()=>{
  it('counts exact logical texel bytes and rejects invalid descriptions',()=>{
    expect(storageTextureBytes(spec,16)).toBe(48);
    expect(storageTextureBytes({...spec,format:'rgba32float'},16)).toBe(96);
    for(const width of [0,-1,1.5,17,NaN]) expect(()=>storageTextureBytes({...spec,width},16)).toThrow();
    for(const usage of [0,4,16,24,2**32+8,NaN]) expect(()=>storageTextureBytes({...spec,usage},16)).toThrow();
    expect(()=>storageTextureBytes({...spec,format:'depth32float' as StorageTexture2D['format']},16)).toThrow();
    expect(()=>storageTextureBytes({...spec,width:2**40,height:2**40},2**40)).toThrow();
  });
  it('uses the existing budget and resource IDs and releases exactly once',()=>{
    const {compute,createTexture,destroy,texture}=session();
    expect(compute.allocateStorageTexture('field',spec)).toBe(texture);
    expect(createTexture).toHaveBeenCalledWith({label:'field',size:{width:2,height:3,depthOrArrayLayers:1},
      dimension:'2d',mipLevelCount:1,sampleCount:1,format:'rgba16float',usage:12});
    expect(compute.snapshot()).toMatchObject({reservedBytes:48,resourceCount:1,
      resourceAccounting:{ownedTextureBytes:48,ownedTextures:1,ownedBuffers:0,tslRegistrations:0}});
    expect(()=>compute.allocateStorageTexture('field',spec)).toThrow();
    expect(()=>compute.allocateStorageTexture('another',spec)).toThrow();
    expect(createTexture).toHaveBeenCalledTimes(1);
    compute.release('field');
    expect(()=>compute.release('field')).toThrow();
    compute.dispose();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(compute.snapshot()).toMatchObject({reservedBytes:0,peakReservedBytes:48,resourceCount:0,
      resourceAccounting:{ownedTextureBytes:0,ownedTextures:0}});
  });
  it('rolls back a synchronous allocation failure and invalidates on loss',()=>{
    const {compute,createTexture,destroy}=session();
    createTexture.mockImplementationOnce(()=>{throw Error('allocation failure');});
    expect(()=>compute.allocateStorageTexture('field',spec)).toThrow('allocation failure');
    expect(compute.snapshot()).toMatchObject({reservedBytes:0,resourceCount:0});
    compute.allocateStorageTexture('field',spec);
    compute.invalidate(); compute.dispose();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(compute.snapshot()).toMatchObject({reservedBytes:0,resourceCount:0});
    expect(()=>compute.allocateStorageTexture('field',spec)).toThrow();
  });
});
