import type { WebGPURenderer } from 'three/webgpu';
import { deviceOf, observedBackend } from '../../gpu/capabilities.ts';
import { NativeCompute } from '../../gpu/compute/native-compute.ts';
import { openReferenceTracer, type ReferenceOptions } from '../../picture/reference/renderer.ts';
import type { ReferenceTriangle, RGB } from '../../picture/reference/bvh.ts';

const black:RGB=[0,0,0];
const plane:ReferenceTriangle={a:[-100,-100,0],b:[100,-100,0],c:[0,100,0],
  albedo:[0.5,0.25,0.75],emission:black};
const blocker:ReferenceTriangle={a:[-100,-100,1],b:[100,-100,1],c:[0,100,1],albedo:black,emission:black};
const camera={origin:[0,0,0.5] as RGB,forward:[0,0,-1] as RGB,
  right:[0.0001,0,0] as RGB,up:[0,0.0001,0] as RGB,sky:black};
const sun={direction:[0,0,1] as RGB,irradiance:[Math.PI,Math.PI,Math.PI] as RGB};

export async function compareReference(renderer:WebGPURenderer){
  const device=deviceOf(renderer);
  if(!device||observedBackend(renderer.backend)!=='webgpu')throw new Error('Reference fixtures require native compute');
  const compute=new NativeCompute(renderer,device,2*1024*1024);
  const cases:{name:string;apart:number;allowed:number}[]=[];
  const base:ReferenceOptions={id:'fixture',width:1,height:1,seed:31,triangles:[plane],camera,sun};
  async function check(name:string,options:ReferenceOptions,wanted:RGB,count=1,allowed=1e-4){
    const tracer=await openReferenceTracer(renderer,compute,options);
    try{
      for(let i=0;i<count;i++)tracer.sample();
      const out=await tracer.capture();
      cases.push({name,apart:Math.max(...wanted.map((x,i)=>Math.abs(x-out[i]!)),Math.abs(out[3]!-1)),allowed});
      tracer.reset();
      for(let i=0;i<count;i++)tracer.sample();
      const repeated=await tracer.capture();
      cases.push({name:name+' reset',apart:Math.max(...out.map((x,i)=>Math.abs(x-repeated[i]!))),allowed:0});
    }finally{tracer.dispose();}
    cases.push({name:name+' release',apart:compute.snapshot().reservedBytes,allowed:0});
  }
  try{
    await check('Lambertian sun',base,plane.albedo);
    await check('Occluded sun',{...base,triangles:[plane,blocker]},black);
    await check('Normal incidence GGX metal',{...base,triangles:[{...plane,roughness:1,metallic:1}]},
      [0.125,0.0625,0.1875]);
    const sky:RGB=[1,1,1];
    await check('Constant sky MIS',{...base,sun:undefined,camera:{...camera,sky}},plane.albedo,256,0.035);
    cases.push({name:'uncaptured GPU errors',apart:compute.snapshot().uncapturedErrors,allowed:0});
    return cases;
  }finally{compute.dispose();}
}
