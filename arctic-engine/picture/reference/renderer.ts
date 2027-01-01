import type { WebGPURenderer } from 'three/webgpu';
import { deviceOf, observedBackend } from '../../gpu/capabilities.ts';
import type { NativeCompute } from '../../gpu/compute/native-compute.ts';
import { buildReferenceBVH, type RGB, type ReferenceTriangle } from './bvh.ts';
import { referenceTraceWGSL } from './trace-wgsl.ts';

export interface ReferenceCamera {
  origin: RGB; forward: RGB; right: RGB; up: RGB;
  /** Right and up include the perspective FOV/aspect scale. */
  sky: RGB;
}
/** Direction points from surface toward the sun. Irradiance is linear RGB
 * at normal incidence; it is not sky radiance or a lux value. */
export interface ReferenceSun { direction: RGB; irradiance: RGB }
export interface ReferenceOptions {
  id: string; width: number; height: number; seed: number;
  triangles: readonly ReferenceTriangle[];
  camera: ReferenceCamera;
  sun?: ReferenceSun;
}
/** Opt-in DEV photographic diagnostic. No second device, no frame-loop hook.
 * Output is linear RGB; use the existing picture finish for display. */
export async function openReferenceTracer(renderer: WebGPURenderer, compute: NativeCompute, options: ReferenceOptions) {
  const device=deviceOf(renderer);
  if(!device||observedBackend(renderer.backend)!=='webgpu') throw new Error('Reference tracing needs native WebGPU');
  const {id,width,height,seed}=options;
  if(!id||![width,height].every(n=>Number.isSafeInteger(n)&&n>0&&n<=4096)
    ||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff) throw new RangeError('Invalid reference configuration');
  const camera=options.camera;
  for(const v of [camera.origin,camera.forward,camera.right,camera.up,camera.sky])
    if(v.length!==3||v.some(x=>!Number.isFinite(Math.fround(x)))) throw new RangeError('Invalid reference camera');
  if(camera.sky.some(x=>x<0)||[camera.forward,camera.right,camera.up].some(v=>Math.hypot(...v)<1e-8))
    throw new RangeError('Invalid reference camera basis or sky');
  const sun=options.sun;
  let direction: RGB=[0,1,0], irradiance: RGB=[0,0,0];
  if(sun){
    const len=Math.hypot(...sun.direction);
    if(sun.direction.length!==3||!Number.isFinite(len)||len<1e-8||
       sun.irradiance.length!==3||sun.irradiance.some(x=>x<0||!Number.isFinite(Math.fround(x))))
      throw new RangeError('Invalid reference sun');
    direction=[sun.direction[0]/len,sun.direction[1]/len,sun.direction[2]/len];
    irradiance=sun.irradiance;
  }
  const bvh=buildReferenceBVH(options.triangles);
  const names:string[]=[];
  const allocate=(name:string,bytes:number,usage:GPUBufferUsageFlags)=>{
    const key='prg14/'+id+'/'+name;
    const b=compute.allocate(key,bytes,usage); names.push(key); return b;
  };
  const clean=()=>{
    if(compute.snapshot().phase==='ready') for(const key of names.splice(0).reverse()) compute.release(key);
    else names.length=0;
  };
  try {
    const {pipeline}=await compute.compile('prg14/reference',referenceTraceWGSL);
    const nodes=allocate('nodes',bvh.nodes.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);
    const triangles=allocate('triangles',bvh.triangles.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST);
    const config=allocate('config',128,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);
    const output=allocate('output',width*height*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC);
    compute.initializeBuffer(nodes,bvh.nodes.buffer);
    compute.initializeBuffer(triangles,bvh.triangles.buffer);
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:
      [nodes,triangles,config,output].map((buffer,binding)=>({binding,resource:{buffer}}))});
    const bytes=new ArrayBuffer(128), u=new Uint32Array(bytes), f=new Float32Array(bytes);
    u.set([width,height,0,seed]);
    [camera.origin,camera.forward,camera.right,camera.up,camera.sky,direction,irradiance].forEach((v,i)=>f.set(v,4+4*i));
    let samples=0, closed=false, reading=false;
    const ready=()=>{if(closed) throw new Error('Reference tracer closed'); compute.assertReady();};
    return {
      width,height,
      stats:()=>({samples, triangles:bvh.triangleCount,nodes:bvh.nodeCount,
        bufferBytes:nodes.size+triangles.size+config.size+output.size,
        backend:'webgpu-compute' as const}),
      /** Queue ordering makes successive uniform writes and dispatches safe. */
      sample(){
        ready();
        if(reading||samples>=1_000_000) throw new Error('Reference read in progress or sample budget reached');
        u[2]=samples;
        compute.initializeBuffer(config,bytes);
        compute.submitPass('prg14/reference',pass=>{
          pass.setPipeline(pipeline);pass.setBindGroup(0,group);
          compute.dispatch(pass,Math.ceil(width/8),Math.ceil(height/8));
        });
        samples++;
      },
      reset(){ready();if(reading) throw new Error('Reference read in progress');samples=0;},
      /** Borrowed GPU buffer; valid until disposal/loss. No per-sample readback. */
      output,
      /** Explicit diagnostic capture only. Returns a detached linear RGBA snapshot. */
      async capture(){
        ready();if(reading||samples===0) throw new Error('Reference capture unavailable');
        reading=true;
        const key='prg14/'+id+'/capture';
        let staging:GPUBuffer|undefined;
        try{
          staging=compute.allocate(key,output.size,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);
          const target=staging;
          compute.submit('prg14/capture',encoder=>compute.copy(encoder,output,target,output.size));
          await target.mapAsync(GPUMapMode.READ);
          ready();
          const result=new Float32Array(target.getMappedRange().slice(0));
          target.unmap();return result;
        }finally{
          if(staging&&compute.snapshot().phase==='ready') compute.release(key);
          reading=false;
        }
      },
      dispose(){if(closed)return;if(reading)throw new Error('Finish reference capture before disposal');closed=true;clean();},
    };
  } catch(error){clean();throw error;}
}
