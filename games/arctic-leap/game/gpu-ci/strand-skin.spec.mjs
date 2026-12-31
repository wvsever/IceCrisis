import { expect,test } from '@playwright/test';
import { createServer } from 'vite';
import { createHash } from 'node:crypto';
import { readFile,writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const runtime='games/arctic-leap/development/assets/polar-bear-cub/integration/85fbc1f35e56e37f0d66c3d038bb704060a5ba006553969b3e73b5092f40619f/model.glb';
const hash='c74c44f436088cd3c6719153b7c65e1b439c453170a4c6a274091a4359ec6711';
if(process.env.GPU_CI_BACKEND==='webgpu')test('AR-02 adult DEV roots follow independently skinned corners on native compute',async({browser},info)=>{
  // Read immutable bytes from the checked-out exact head. Do not copy the
  // review-only DEV model to public/, build outputs, or any release directory.
  const bytes=execFileSync('git',['show','HEAD:'+runtime],{maxBuffer:32*1024*1024});
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(hash);
  const server=await createServer({plugins:[{name:'ar02-exact-adult-test-only',configureServer(server){
    server.middlewares.use('/__ar02-frost.glb',(_req,res)=>{res.setHeader('Content-Type','model/gltf-binary');res.end(bytes);});
  }}],server:{host:'127.0.0.1',port:0,strictPort:true}});
  const page=await browser.newPage(),errors=[],frames=[],dynamics=[];
  test.setTimeout(180000);
  let status;
  try{
    await server.listen();const address=server.httpServer?.address();if(!address||typeof address==='string')throw Error('Missing fixture address');
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+address.port+'/gpu-ci/fixtures/strand-skin.html');
    await page.waitForFunction(()=>window.frostStrandStatus!==undefined,undefined,{timeout:60000});
    status=await page.evaluate(()=>window.frostStrandStatus);
    expect(status.status,status.reason).toBe('ready');expect(status.actual).toBe('webgpu');expect(status.runtimeSha256).toBe(hash);
    const t=status.duration*.37;
    for(const [time,cards,strands] of [[0,true,false],[0,false,false],[0,false,true],[t,false,true],[0,false,true]]){
      const f=await page.evaluate(args=>window.drawFrostStrands(...args),[time,cards,strands]);
      const name='ar02-adult-'+frames.length+'.png',path=info.outputPath(name);
      await page.locator('canvas').screenshot({path});
      frames.push({...f,name,sha256:createHash('sha256').update(await readFile(path)).digest('hex')});
      expect(f.actual).toBe('webgpu');expect(f.finite).toBe(true);
      expect(f.maxRootError).toBeLessThan(0.0001);expect(f.maxError).toBeLessThan(0.001);
      expect(f.rootCount).toBe(2048);expect(f.snapshot.reservedBytes).toBe(f.logicalBytes);
      expect(f.snapshot.tslDispatches).toBe(frames.length);expect(f.snapshot.uncapturedErrors).toBe(0);
    }
    expect(frames[2].triangles-frames[1].triangles).toBe(2048*8);
    expect(frames[2].frameHash).not.toBe(frames[3].frameHash);
    expect(frames[2].frameHash).toBe(frames[4].frameHash);
    expect(frames[2].pixelHash).toBe(frames[4].pixelHash);
    // AR-03 uses the same immutable bytes, pose, camera and skinned frame.
    // The disabled-motion control isolates deformation from the skin dispatch.
    const dry={alpha:1,strength:1,wetness:0,waterline:0,snow:0};
    const enabled=await page.evaluate(()=>window.enableFrostDynamics());
    expect(enabled.reservedBytes).toBe(frames[0].logicalBytes+64);
    const capture=async(name,time,input=dry)=>{
      const f=await page.evaluate(({time,input})=>window.drawFrostStrands(time,false,true,input),{time,input});
      const path=info.outputPath(name+'.png');
      await page.locator('canvas').screenshot({path});
      dynamics.push({...f,name:name+'.png',sha256:createHash('sha256').update(await readFile(path)).digest('hex')});
      expect(f.actual).toBe('webgpu');expect(f.finite).toBe(true);
      expect(f.maxRootError).toBeLessThan(0.0001);expect(f.maxError).toBeLessThan(0.001);
      expect(f.snapshot.reservedBytes).toBe(enabled.reservedBytes);
      expect(f.snapshot.uncapturedErrors).toBe(0);
      return f;
    };
    const rest=await capture('ar03-adult-rest',t);
    await page.evaluate(()=>window.advanceFrostGuides(60,1));
    const bent=await capture('ar03-adult-bent',t);
    expect(bent.frameHash).toBe(rest.frameHash);
    expect(bent.pixelHash).not.toBe(rest.pixelHash);
    const repeated=await capture('ar03-adult-repeat',t);
    expect(repeated.pixelHash).toBe(bent.pixelHash);
    const disabled=await capture('ar03-adult-disabled',t,{...dry,strength:0});
    expect(disabled.pixelHash).toBe(rest.pixelHash);
    const wet=await capture('ar03-adult-wet',t,{...dry,wetness:1,waterline:10});
    expect(wet.pixelHash).not.toBe(bent.pixelHash);
    expect(wet.frameHash).toBe(bent.frameHash);
    await page.evaluate(()=>window.advanceFrostGuides(61,-1));
    const previous=await capture('ar03-adult-previous',t,{...dry,alpha:0});
    expect(previous.pixelHash).toBe(bent.pixelHash);
    const posed=await capture('ar03-adult-animated',0);
    expect(posed.frameHash).not.toBe(bent.frameHash);
    expect(posed.guideTick).toBe(61);
    expect(posed.snapshot.tslDispatches).toBe(frames.length+dynamics.length+61);
    expect(errors).toEqual([]);await page.evaluate(()=>window.disposeFrostStrands());
  }finally{
    await writeFile(info.outputPath('ar02-adult-strand-skin.json'),JSON.stringify({head:process.env.HEAD_SHA??null,environment:'software WebGPU, exact adult DEV GLB; unlit strand witness, not optical acceptance',status,frames,dynamics,errors},null,2));
    await page.close();await server.close();
  }
});
