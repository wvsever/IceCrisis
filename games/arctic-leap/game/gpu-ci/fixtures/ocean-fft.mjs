import { WebGPUGraphics } from '../../src/rendering/webgpu-graphics.ts';
import { createOceanSpectrum, referenceOceanSample, SEA_STATES, SPECTRAL_GRID as N } from '../../../../../arctic-engine/water/ocean-spectrum.ts';
import { OCEAN_EVOLVE_WGSL, oceanInverseFftWgsl, OCEAN_SURFACE_MAP_WGSL } from '../../src/rendering/ocean-fft-shaders.ts';
import { referenceSurfaceTexel } from '../../src/rendering/ocean-surface-map.ts';

// Independent direct inverse DFT of the captured GPU spectrum isolates FFT
// error from backend-dependent f32 time-evolution trigonometry.
function referenceEvolvedSample(spectrum, x, z) {
  let re=0, im=0;
  for(let j=0;j<N;j++) for(let i=0;i<N;i++) {
    const k=2*(j*N+i), phase=2*Math.PI*(i*x+j*z)/N;
    const c=Math.cos(phase), s=Math.sin(phase);
    re+=spectrum[k]*c-spectrum[k+1]*s;
    im+=spectrum[k]*s+spectrum[k+1]*c;
  }
  return [re/(N*N),im/(N*N)];
}

const result = { status: 'failed', actual: null, cases: [], errors: [] };
let session;
try {
  const opened = await WebGPUGraphics.openForGame();
  if (opened.status !== 'ready') throw Error('Native session: ' + opened.status);
  session = opened.session;
  result.actual = session.diagnostics.backend;
  result.identity = session.diagnostics.rendererIdentity;
  const { device } = session;
  const bytes = N*N*8, mapBytes = N*N*16, c = session.computeArchitecture(98304);
  device.pushErrorScope('validation');
  try {
    const modes = c.allocate('ar05-modes', N*N*16, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    const time = c.allocate('ar05-time', 16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    const a = c.allocate('ar05-a', bytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const b = c.allocate('ar05-b', bytes, GPUBufferUsage.STORAGE);
    const surface = c.allocate('ar05-surface', mapBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    const readback = c.allocate('ar05-readback', 2*bytes+mapBytes, GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
    const evolve = await c.compile('ar05-evolve', OCEAN_EVOLVE_WGSL);
    const rows = await c.compile('ar05-rows', oceanInverseFftWgsl('row'));
    const columns = await c.compile('ar05-columns', oceanInverseFftWgsl('column'));
    const map = await c.compile('ar05-surface-map', OCEAN_SURFACE_MAP_WGSL);
    result.compilation = [...evolve.messages, ...rows.messages, ...columns.messages, ...map.messages];
    const bind = (p, buffers) => device.createBindGroup({layout:p.pipeline.getBindGroupLayout(0), entries:buffers.map((buffer,binding)=>({binding,resource:{buffer}}))});
    const initBind = bind(evolve,[modes,time,a]), rowBind = bind(rows,[a,b]), colBind = bind(columns,[b,a]), mapBind = bind(map,[a,surface]);
    for (const state of ['calm','rough']) {
      const coefficients = createOceanSpectrum(20261227,state);
      device.queue.writeBuffer(modes,0,coefficients);
      let original, originalSurface;
      for (const t of [0,3.75,0]) {
        device.queue.writeBuffer(time,0,new Float32Array([t,0,0,0]));
        c.submit('ar05 spectral frame', encoder => {
          for (const [kernel,group,groups] of [[evolve,initBind,Math.ceil(N*N/64)],[rows,rowBind,1],[columns,colBind,1],[map,mapBind,Math.ceil(N*N/64)]]) {
            const pass=encoder.beginComputePass(); pass.setPipeline(kernel.pipeline); pass.setBindGroup(0,group);
            c.dispatch(pass,groups); pass.end();
            // Capture the evolved input before the FFT overwrites it.
            if(kernel===evolve) c.copy(encoder,a,readback,bytes,0,bytes);
          }
          c.copy(encoder,a,readback,bytes);
          c.copy(encoder,surface,readback,mapBytes,0,2*bytes);
        });
        // Qualification readback only: never a proposed runtime dependency.
        await c.completed();
        await readback.mapAsync(GPUMapMode.READ);
        const captured=new Float32Array(readback.getMappedRange().slice(0)); readback.unmap();
        const field=captured.subarray(0,N*N*2), evolved=captured.subarray(N*N*2,N*N*4), surfaceMap=captured.subarray(N*N*4);
        if(!evolved.every(Number.isFinite)) throw Error('Nonfinite evolved spectrum');
        let maxHeight=0,maxImaginary=0,maxError=0,maxFftError=0,maxEvolutionError=0,maxReplayDelta=null;
        let worstSample=null;
        const samples=[];
        let mean=0;
        for(let i=0;i<field.length;i+=2) {
          if (!Number.isFinite(field[i]) || !Number.isFinite(field[i+1])) throw Error('Nonfinite spectral field');
          maxHeight=Math.max(maxHeight,Math.abs(field[i])); maxImaginary=Math.max(maxImaginary,Math.abs(field[i+1])); mean+=field[i]/(N*N);
        }
        for(const [x,z] of [[0,0],[1,3],[7,11],[16,8],[31,31],[3,29]]) {
          const ref=referenceOceanSample(coefficients,t,x,z), i=2*(z*N+x);
          const gpuRef=referenceEvolvedSample(evolved,x,z);
          const error=Math.max(Math.abs(field[i]-ref[0]),Math.abs(field[i+1]-ref[1]));
          const fftError=Math.max(Math.abs(field[i]-gpuRef[0]),Math.abs(field[i+1]-gpuRef[1]));
          const evolutionError=Math.max(Math.abs(gpuRef[0]-ref[0]),Math.abs(gpuRef[1]-ref[1]));
          const sample={x,z,error,fftError,evolutionError};
          samples.push(sample);
          if(worstSample===null||error>maxError) worstSample=sample;
          maxError=Math.max(maxError,error);
          maxFftError=Math.max(maxFftError,fftError);
          maxEvolutionError=Math.max(maxEvolutionError,evolutionError);
        }
        if(original) {
          maxReplayDelta=0;
          for(let i=0;i<field.length;i++) maxReplayDelta=Math.max(maxReplayDelta,Math.abs(field[i]-original[i]));
        } else original=field;
        // Compare every texel, including both periodic seams and corners.
        let maxNormalError=0,maxUnitError=0,maxMapHeightError=0,maxMapReplayDelta=null,minNormalY=1;
        for(let z=0;z<N;z++) for(let x=0;x<N;x++) {
          const i=4*(z*N+x), ref=referenceSurfaceTexel(field,x,z);
          const nx=surfaceMap[i],ny=surfaceMap[i+1],nz=surfaceMap[i+2],h=surfaceMap[i+3];
          if(![nx,ny,nz,h].every(Number.isFinite)) throw Error('Nonfinite surface map');
          maxNormalError=Math.max(maxNormalError,Math.abs(nx-ref[0]),Math.abs(ny-ref[1]),Math.abs(nz-ref[2]));
          maxUnitError=Math.max(maxUnitError,Math.abs(Math.hypot(nx,ny,nz)-1));
          maxMapHeightError=Math.max(maxMapHeightError,Math.abs(h-ref[3]));
          minNormalY=Math.min(minNormalY,ny);
        }
        if(originalSurface) {
          maxMapReplayDelta=0;
          for(let i=0;i<surfaceMap.length;i++) maxMapReplayDelta=Math.max(maxMapReplayDelta,Math.abs(surfaceMap[i]-originalSurface[i]));
        } else originalSurface=surfaceMap;
        result.cases.push({state,t,maxHeight,maxImaginary,maxError,maxFftError,maxEvolutionError,worstSample,samples,maxReplayDelta,mean,bound:SEA_STATES[state].crestBound,
          surface:{texels:N*N,maxNormalError,maxUnitError,maxMapHeightError,maxMapReplayDelta,minNormalY}});
      }
    }
    result.beforeRelease=c.snapshot();
    for(const id of ['ar05-modes','ar05-time','ar05-a','ar05-b','ar05-surface','ar05-readback']) c.release(id);
    result.afterRelease=c.snapshot();
  } finally { result.validation=(await device.popErrorScope())?.message??null; }
  result.status='executed';
} catch(error) { result.errors.push(String(error)); }
finally {
  try { session?.dispose(); } catch(error) { result.errors.push(String(error)); }
  window.oceanFftResult=result;
}
