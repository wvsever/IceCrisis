import { createHash } from 'node:crypto';
import { expectedReplayModelPaths } from './playable-parity-contract.mjs';

// Minimal valid synthetic receipts used only to regression-test the contract.
export function newDomainValue(w, head, backend) {
  const base = { head, requested: backend, actual: backend, status: 'verified', errors: [], external: [] };
  const frame = { requested: backend, actual: backend, draws: 1, triangles: 2, distinctColors: 17 };
  if (w.replayParity) {
    const hash = 'a'.repeat(64), seed = 20261227;
    const plannedTape = Array.from({length:80}, (_,i) => ({walk:i<6, charge:i>=6&&i<18, catch:i===19}));
    const initial = {tick:0,bear:{x:0}};
    const models = expectedReplayModelPaths.map(path=>({path,bytes:100,sha256:hash}));
    const digest = files=>createHash('sha256').update(JSON.stringify(files)).digest('hex');
    const run = api => {
      const graphics = {backend:api,phase:'ready',gpuFailure:null,gpuFramesCompleted:81,nodePresentedFrames:81};
      return {browser:'synthetic-browser',identity:{canvasContext:api,graphics:{...graphics,gpuFramesCompleted:1,nodePresentedFrames:1},light:'daylight',course:{seed},
        aim:{yaw:0},viewport:{width:640,height:360,devicePixelRatio:1},userAgent:'synthetic'},
        initial:structuredClone(initial), controls:structuredClone(plannedTape),
        trace:Array.from({length:80},(_,i)=>({tick:i+1,bear:{x:0}})),
        shots:[0,18,19,80].map(tick=>({tick,file:api+'-tick-'+tick+'.png',bytes:100,sha256:hash,
          graphics:{...graphics,gpuFramesCompleted:tick+1,nodePresentedFrames:tick+1},passes:{main:{calls:1,triangles:1}}})),
        final:{graphics,drawn:{passes:{main:{calls:1,triangles:1}}}},
        restarted:structuredClone(initial),errors:[],external:[],assets:models.map(f=>({...f,status:200}))};
    };
    const files=[{path:'index.html',bytes:100,sha256:hash},...models];
    return {schema:1,replayContractVersion:1,seed,quality:'low',environment:'software CPU runner',
      commit:head,build:{status:'hashed-static-build',commit:head,lockfileSha256:hash,files,
        digest:createHash('sha256').update(JSON.stringify(files)).digest('hex')},
      runtimeAssets:{status:'response-bytes-matched',sessions:[1,2].map(session=>({session,count:models.length,digest:digest(models),files:structuredClone(models)}))},
      plannedTape,webgl:run('webgl2'),webgpu:run('webgpu')};
  }
  if (w.daylight) return { ...base, frames: ['combined','direct-only','environment-only','no-shadows','no-haze','no-layered-clouds','sunward'].map(mode =>
    ({ ...frame, mode, readback: { distinctColors: 17, changedPixels: mode === 'combined' ? 0 : 1 } })),
    samples: [1,0.5,0].map(reference => ({ reference, pixel: [Math.round(reference*255),0,0,255] })) };
  if (w.night) return { ...base, frames: [[0,1],[0,0],[45,1],[0,1]].map(([seconds,intensity]) => ({ ...frame, seconds,intensity })), changedChannels: [1,2] };
  if (w.scenery) return { ...base, frames: ['daylight','aurora'].flatMap((profile,i) =>
    [['baseline',0,1],['node',0,1],['slush',0,2],['slush',12,3],['slush',0,2]].map(([mode,time,digest]) =>
      ({ ...frame, profile, mode,time,digest: digest+10*i }))) };
  if (w.pack) return { ...base, frames: [[0,2,1,1],[Math.PI,1,0,2],[0,2,1,1]].map(([yaw,near,far,digest]) =>
    ({ ...frame, yaw, selected: {near,far,triangles:2}, submitted:2,digest })) };
  return undefined;
}
