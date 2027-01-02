import { Mesh, PerspectiveCamera, PlaneGeometry, Scene } from 'three';
import { RenderTarget } from 'three/webgpu';
import { WebGPUGraphics } from '../../src/rendering/webgpu-graphics.ts';
import { createTslSpectralOcean, SPECTRAL_TSL_RESERVED_BYTES } from '../../../../../arctic-engine/water/ocean-tsl-fft.ts';
import { createOceanWaveMaterial } from '../../src/rendering/ocean-wave-material.ts';
import { createOceanSpectrum, referenceOceanSample, SEA_STATES, SPECTRAL_GRID as N, SPECTRAL_PATCH_METRES } from '../../../../../arctic-engine/water/ocean-spectrum.ts';
import { referenceSurfaceTexel } from '../../src/rendering/ocean-surface-map.ts';
import { DAYLIGHT, AURORA } from '../../src/rendering/light.ts';

const width=480,height=320,seed=20261227;
let session, target, geometry, mesh;
const materials=[];
let compute;
async function initialize() {
  const opened=await WebGPUGraphics.openForGame();
  if(opened.status!=='ready') throw Error('Native session: '+opened.status);
  session=opened.session;
  const {nodes:renderer,device}=session;
  compute=session.computeArchitecture(2*SPECTRAL_TSL_RESERVED_BYTES);
  const fields={calm:createTslSpectralOcean(compute,'ar05-calm',seed,'calm'),rough:createTslSpectralOcean(compute,'ar05-rough',seed,'rough')};
  const coefficients={calm:createOceanSpectrum(seed,'calm'),rough:createOceanSpectrum(seed,'rough')};
  renderer.setPixelRatio(1); renderer.setSize(width,height);
  renderer.setClearColor(0x102331);
  renderer.info.autoReset=false;
  target=new RenderTarget(width,height);
  renderer.setRenderTarget(target);
  const canvas=document.createElement('canvas');
  canvas.id='ocean-capture'; canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext('2d'); if(!ctx) throw Error('No capture context');
  document.body.append(canvas);
  geometry=new PlaneGeometry(SPECTRAL_PATCH_METRES,SPECTRAL_PATCH_METRES,N,N).rotateX(-Math.PI/2);
  const scene=new Scene(), camera=new PerspectiveCamera(55,width/height,0.1,100);
  camera.position.set(6,4,10); camera.lookAt(0,0,0);
  camera.coordinateSystem=renderer.coordinateSystem; camera.updateProjectionMatrix();
  const profiles={daylight:DAYLIGHT,night:AURORA};
  const entries={};
  // Separate materials only in this isolated witness. The normal game never
  // creates either spectral field or consumes this optional material input.
  for(const [name,light] of Object.entries(profiles)) for(const state of ['analytic','calm','rough']) {
    const entry=createOceanWaveMaterial('medium',light,state==='analytic'?{}:{spectral:fields[state]});
    entry.setTime(0); // freeze micro-ripples to isolate macro spectral motion
    materials.push(entry.material); entries[name+'-'+state]=entry.material;
  }
  mesh=new Mesh(geometry,entries['daylight-analytic']);
  mesh.frustumCulled=false; scene.add(mesh);
  const checked=async fn=>{
    device.pushErrorScope('validation');
    try { return await fn(); }
    finally { const error=await device.popErrorScope(); if(error) throw Error(error.message); }
  };
  window.drawOcean=async(state,profile,time)=>{
    if(!entries[profile+'-'+state]) throw Error('Unknown ocean case');
    return checked(async()=>{
      const spectral=fields[state], before=compute.snapshot();
      spectral?.prepare(time);
      mesh.material=entries[profile+'-'+state];
      renderer.info.reset();
      // No readback/fence between compute and the actual Three material draw.
      renderer.render(scene,camera);
      const draws=renderer.info.render.drawCalls;
      const bytes=new Uint8Array(await renderer.readRenderTargetPixelsAsync(target,0,0,width,height));
      if(bytes.length!==width*height*4) throw Error('Invalid render readback');
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
      ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes),width,height),0,0);
      let numerical=null;
      if(spectral) {
        const field=new Float32Array(await renderer.getArrayBufferAsync(spectral.fieldAttribute));
        const map=new Float32Array(await renderer.getArrayBufferAsync(spectral.attribute));
        if(field.length!==2*N*N||map.length!==4*N*N||!field.every(Number.isFinite)||!map.every(Number.isFinite)) throw Error('Invalid spectral storage');
        let maxDftError=0,maxMapError=0,maxHeight=0,maxImaginary=0;
        for(const [x,z] of [[0,0],[1,3],[7,11],[16,8],[31,31],[3,29]]) {
          const ref=referenceOceanSample(coefficients[state],time,x,z),i=2*(z*N+x);
          maxDftError=Math.max(maxDftError,Math.abs(ref[0]-field[i]),Math.abs(ref[1]-field[i+1]));
        }
        for(let z=0;z<N;z++) for(let x=0;x<N;x++) {
          const i=z*N+x,ref=referenceSurfaceTexel(field,x,z);
          maxHeight=Math.max(maxHeight,Math.abs(field[2*i]));
          maxImaginary=Math.max(maxImaginary,Math.abs(field[2*i+1]));
          for(let j=0;j<4;j++) maxMapError=Math.max(maxMapError,Math.abs(ref[j]-map[4*i+j]));
        }
        numerical={maxDftError,maxMapError,maxHeight,maxImaginary,bound:SEA_STATES[state].crestBound};
      }
      const after=compute.snapshot();
      return {state,profile,time,hash,draws,numerical,dispatches:after.tslDispatches-before.tslDispatches,reservedBytes:after.reservedBytes,errors:after.uncapturedErrors};
    });
  };
  window.oceanRenderDispose=()=>{
    renderer.setRenderTarget(null); target.dispose(); geometry.dispose();
    for(const material of materials) material.dispose();
    session.dispose();
    return compute.snapshot();
  };
  return {status:'ready',actual:session.diagnostics.backend,identity:session.diagnostics.rendererIdentity,initial:compute.snapshot()};
}
initialize().then(result=>window.oceanRenderStatus=result).catch(error=>{
  try {target?.dispose();geometry?.dispose();for(const material of materials) material.dispose();session?.dispose();} catch {}
  window.oceanRenderStatus={status:'failed',error:String(error)};
});
