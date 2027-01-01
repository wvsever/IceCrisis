import { createHash } from 'node:crypto';
import { expectedReplayModelPaths } from './playable-parity-contract.mjs';
import { lightPictures, nightPictures } from './live-scene-contract.mjs';
import { syntheticPb09 } from './pb09-receipt-fixtures.mjs';

// Minimal valid synthetic receipts used only to regression-test the contract.
export function newDomainValue(w, head, backend) {
  const base = { head, requested: backend, actual: backend, status: 'verified', errors: [], external: [] };
  const frame = { requested: backend, actual: backend, draws: 1, triangles: 2, distinctColors: 17 };
  if (w.ar01) {
    const account=(phase,reservedBytes,resourceCount,submissions,tslDispatches,peakReservedBytes)=>({
      phase,limit:4096,reservedBytes,resourceCount,submissions,tslDispatches,peakReservedBytes,
      uncapturedErrors:0,lastError:null,lastCpuSubmitMs:submissions+tslDispatches?1:null});
    return {...base,browser:'synthetic',result:{actual:backend,status:'executed',errors:[],validation:null,
      identity:{threeRevision:'188',adapter:{isFallbackAdapter:true}},
      capabilities:{backend,features:[],indirectDispatch:true,indirectDraw:true,maxBufferSize:4096,
        maxStorageBufferBindingSize:4096,maxComputeWorkgroupsPerDimension:4},
      compilation:[],native:[17,20,23,26],tsl:[7,11,15,19],
      storageTextureValidation:null,storageTexture:{values:[30,33,36,39],order:['store','sample'],
        textureBytes:16,textures:1,allocatedDelta:48,submissions:2,releasedDelta:0,remainingTextures:0,
        pool:{reused:true,values:[30,33,36,39],submissions:2,reservedDelta:16,trimmedDelta:0,
          report:{idleTextures:1,idleBytes:16,activeTextures:0,hits:1,misses:1,evictions:0}}},
      draw:{order:['initialize','draw','zero','draw-empty'],direct:[255,0,0,255],indexed:[255,0,0,255],zeroInstances:[0,0,0,255],compilation:[]},
      beforeRelease:account('ready',76,5,1,2,76),afterRelease:account('ready',16,1,1,2,76),
      afterDraw:account('ready',16,1,5,2,76),afterLoss:account('lost',0,0,5,2,76),
      replacement:account('ready',0,0,0,0,0),replacementFeatures:['timestamp-query'],scheduleValidation:null,
      schedule:{order:['add','multiply'],plan:{runs:3,lastTick:3},value:159,enabled:true,
        baseline:account('ready',40,4,0,0,40),afterRuns:account('ready',40,4,3,0,40),
        afterRelease:account('ready',32,2,4,0,40),timing:{status:'available',pending:0,discarded:0,samples:1,skipped:1,last:{label:'add',milliseconds:0.1}}},
      residentValidation:null,resident:{baseline:account('ready',80,5,4,0,80),
        ...Object.fromEntries([['first',9,[2581,3245,3189,2589]],['replay',15,[2581,3245,3189,2589]],['alternate',21,[3221,2557,2613,3213]]].map(([key,n,values])=>[key,{cursor:{tick:5,activeIndex:1,initialized:true,disposed:false},beforeRead:account('ready',80,5,n,0,80),values}]))},
      residentReleased:account('ready',32,2,22,0,80),scheduleDisposed:account('disposed',0,0,22,0,80),fallbackCompute:false,staleRejected:true,replacementDevice:true}};
  }
  if (w.pb09) return syntheticPb09(head, backend);
  if (w.playableNight) {
    const graphics = { backend, phase: 'ready', gpuFailure: null, gpuFramesCompleted: 2 };
    return { ...base, status: 'playable-night', light: 'aurora', quality: 'low', seed: 123,
      before: graphics, after: graphics, draws: 2, triangles: 10, airborneTick: 12, frozenTick: 15,
      pausedTick: 15, canvasRemoved: true };
  }
  if (w.liveScene) {
    // Every light has a grey of its own; every quality agrees.
    const grey = { aurora: 20, daylight: 160, overcast: 120, 'golden-hour': 90 };
    return { ...base, frames: (w.liveScene === 'night' ? nightPictures : lightPictures).map(([light, quality]) => ({
      light, quality, api: backend, phase: 'ready', pictures: 2, errors: [],
      blocks: Array.from({ length: 144 }, () => Array(3).fill(grey[light])), marks: 100, around: [40, 50, 60] })) };
  }
  if (w.liveRecovery) {
    const snapshot=(tick,device,canvas,generation,paused,frames)=>({
      identity:{actual:backend,canvas,device:backend==='webgpu'?device:null,view:3,
        requestedDevice:backend==='webgpu',requestedDeviceCount:backend==='webgpu'?generation+1:0},
      graphics:{backend,phase:'ready',startup:{requested:backend,selected:backend},
        recovery:{phase:generation?'recovered':'idle',generation,attempts:generation,failure:null},
        ...(backend==='webgpu'?{gpuFailure:null,gpuFramesCompleted:frames,nodePresentedFrames:frames+1,
          lastDeviceLoss:generation?{reason:'destroyed'}:null,recoveryCleanupFailure:null}:{})},
      state:{tick,score:{fish:0}},aim:{yaw:0},camera:{position:[0,1,2]},
      drawn:{passes:{main:{calls:1,triangles:1}}},seed:123,paused,canvasCount:1});
    const before=snapshot(10,2,1,0,true,2);
    const disposed={phase:'disposed',detached:true,canvasCount:0,deviceLoss:backend==='webgpu'?'destroyed':null};
    if(backend==='webgl2') return {...base,status:'webgl2-control-no-native-recovery',before,disposed};
    return {...base,status:'native-game-device-destroyed-and-replaced',before,after:snapshot(10,5,4,1,true,0),
      resumed:snapshot(17,5,4,1,false,3),loss:'destroyed',oldDetached:true,disposed};
  }
  if (w.playableLoss) {
    const snap=(tick,frames,phase='ready')=>({actual:'webgpu',paused:phase==='lost',
      graphics:{backend:'webgpu',phase,gpuFailure:phase==='lost'?'Device lost':null,recovery:{phase:phase==='lost'?'failed':'idle'},gpuFramesCompleted:frames,nodePresentedFrames:frames,
        startup:{requested:'webgpu',selected:'webgpu',reason:'native-webgpu'}},
      state:{tick,bear:{floe:0},score:{fish:0}},drawn:{passes:{main:{calls:1,triangles:1}}},seed:123});
    const frozen=snap(12,3,'lost'),fresh=snap(2,1);
    return {...base,status:'replacement-rejected-fresh-session',fixture:'diagnostic-shapes',lossReason:'destroyed',
      before:snap(10,2),frozen,afterInput:structuredClone(frozen),replacementRejections:1,controls:{resume:0,restart:0,exit:1},
      disposed:{phase:'disposed',canvasDetached:true,state:structuredClone(frozen.state)},
      oldAfterFresh:{phase:'disposed',state:structuredClone(frozen.state)},
      fresh,freshFinal:snap(6,4),distinctDevice:true,distinctCanvas:true,distinctView:true,
      freshDisposed:{phase:'disposed',canvasDetached:true},freshLossReason:'destroyed'};
  }
  if (w.core) {
    const browser = {schema:1,browser:'synthetic-browser',environment:'CPU-runner software graphics; no hardware performance claim'};
    if (w.name === 'capability') return { ...base,...browser,secureContext:true,error:null,
      ...(backend==='webgpu'?{adapter:{isFallbackAdapter:true},checks:{pixel:[255,0,0,255],compilation:[],
        compute:42,validation:null,uncaptured:[],deviceLoss:'destroyed',reinitialize:true}}:
        {renderer:'SwiftShader',checks:{pixel:[255,0,0,255]}}) };
    if (w.name === 'game-startup') {
      const fault={installed:true,calls:[{adapter:true,method:'requestDevice'}]};
      return {...base,...browser,secureContext:true,actual:backend,sessions:[backend,backend],
        status:'backend-observed-startup-only',startupSelections:[1,2].map(()=>({requested:'auto',
          reason:backend==='webgpu'?'native-webgpu':'api-unavailable'})),
        ...(backend==='webgpu'?{injectedFailure:{kind:'request-device-rejection',fixture:'diagnostic-shapes',
          automatic:{fault,actual:'webgl2',graphics:{backend:'webgl2',phase:'ready',startup:{requested:'auto',
            selected:'webgl2',reason:'initialization-failed'}},seed:123,tick:2,passes:{main:{calls:1,triangles:1}},
            canvasCount:1,titleHidden:true,problemHidden:true},disposed:{phase:'disposed',detached:true},
          forced:{fault:structuredClone(fault),problem:'Experimental WebGPU startup failed: initialization-failed',canvasCount:0,
            titleHidden:false,gameHidden:true,hasDebugView:false,startEnabled:true}}}: {})};
    }
    if (w.name === 'negative-shader-paths') return {...base,invalidShaderRejected:true,recovered:true,
      ...(backend==='webgpu'?{rejected:true,messages:[{type:'error',message:'invalid shader'}],validation:'invalid shader',subsequentError:null}:
        {log:'invalid shader',error:0,pixel:[0,255,0,255]})};
    if (w.name === 'csp-negative-paths') return {...base,localOK:true,fetchBlocked:true,scriptBlocked:true,
      externalExecuted:false,attempts:[],violations:['connect-src','script-src-elem'].map(directive=>({directive,
        disposition:'enforce',blocked:'https://gpu-ci.invalid'}))};
    if (w.name === 'insecure-context') return {...base,protocol:'http:',secure:false,gpuExposed:false};
    throw Error('Unknown synthetic core receipt');
  }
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
