import { chromium, expect, test } from '@playwright/test';

// Inject loss into the device actually configured on the ordinary gameplay
// canvas, not into a separate probe. Shapes keep the two sessions affordable
// on software CPU runners; canonical model coverage remains independently mandatory.
if (process.env.GPU_CI_BACKEND === 'webgpu') test('WG-09 actual gameplay device loss freezes state and permits a fresh native session', async ({}, info) => {
  test.setTimeout(240_000);
  const {channel,launchOptions,viewport,baseURL}=info.project.use;
  const browser=await chromium.launch({...launchOptions,channel});
  try {
    const page=await browser.newPage({viewport,baseURL});
    const errors=[], external=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',req=>{
      const url=new URL(req.url());
      if (!['data:','blob:'].includes(url.protocol) && url.origin!==new URL(baseURL).origin) external.push(req.url());
    });
    await page.addInitScript(()=>{
      const contexts=new WeakMap(), devices=new WeakMap();
      const request=GPUAdapter.prototype.requestDevice;
      window.__wg09RejectReplacement=false;
      window.__wg09Rejections=0;
      GPUAdapter.prototype.requestDevice=async function(...args){
        if(window.__wg09RejectReplacement){
          window.__wg09Rejections++;
          throw Error('WG-09 injected replacement device rejection');
        }
        return Reflect.apply(request,this,args);
      };
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        const result=Reflect.apply(get,this,[type,...args]);
        if(result && type==='webgpu') contexts.set(this,result);
        return result;
      };
      const configure=GPUCanvasContext.prototype.configure;
      GPUCanvasContext.prototype.configure=function(config){
        const result=Reflect.apply(configure,this,[config]);
        devices.set(this,config.device);
        return result;
      };
      window.__wg09Capture=()=>{
        const canvas=document.querySelector('#game canvas'), context=contexts.get(canvas);
        return {canvas,device:context && devices.get(context),view:window.arcticLeap};
      };
    });
    const snapshot=()=>page.evaluate(()=>{
      const {device,view}=window.__wg09Capture();
      return {actual:device?'webgpu':null,seed:view.course.seed,graphics:view.graphics(),
        state:structuredClone(view.state()),drawn:view.drawn(),paused:!!document.querySelector('[role="dialog"]')};
    });
    const ready=async()=>{
      await expect(page.locator('#game canvas')).toHaveCount(1,{timeout:60000});
      await page.waitForFunction(()=>{
        const view=window.arcticLeap;
        if(!view)return false;
        const g=view.graphics();
        if(g.phase==='lost' || g.gpuFailure) throw Error(JSON.stringify(g));
        return g.backend==='webgpu' && g.phase==='ready' && g.gpuFramesCompleted>0 && view.state().tick>1;
      },undefined,{timeout:60000});
      const s=await snapshot();
      expect(s.actual).toBe('webgpu');
      expect(s.graphics.startup.requested).toBe('webgpu');
      expect(s.graphics.startup.selected).toBe('webgpu');
      expect(s.graphics.startup.reason).toBe('native-webgpu');
      expect(s.drawn.passes.main.calls).toBeGreaterThan(0);
      expect(s.drawn.passes.main.triangles).toBeGreaterThan(0);
      expect(s.paused).toBe(false);
      return s;
    };
    await page.goto('/?debug&backend=webgpu&quality=low&light=daylight&seed=123&shapes');
    await page.check('#drag');
    await page.click('#start');
    const before=await ready();
    const old=await page.evaluateHandle(()=>window.__wg09Capture());
    await page.evaluate(()=>{window.__wg09RejectReplacement=true;});
    const lossReason=await old.evaluate(async ({device})=>{
      if(!device)throw Error('Missing actual configured gameplay device');
      const lost=device.lost;
      device.destroy();
      return (await lost).reason;
    });
    expect(lossReason).toBe('destroyed');
    await expect.poll(async()=>{const s=await snapshot();return s.graphics.phase==='lost' && s.graphics.recovery?.phase==='failed' && !!s.graphics.gpuFailure;},{timeout:70000}).toBe(true);
    const failurePanel=page.getByRole('dialog',{name:'Graphics recovery failed'});
    await expect(failurePanel).toBeVisible();
    const frozen=await snapshot();
    const replacementRejections=await page.evaluate(()=>window.__wg09Rejections);
    expect(replacementRejections).toBeGreaterThan(0);
    const controls={
      resume:await failurePanel.getByRole('button',{name:'Resume'}).count(),
      restart:await failurePanel.getByRole('button',{name:'Restart'}).count(),
      exit:await failurePanel.getByRole('button',{name:'Exit'}).count()
    };
    expect(controls).toEqual({resume:0,restart:0,exit:1});
    const assertFrozen=async()=>{
      await expect(failurePanel).toBeVisible();
      const s=await snapshot();
      expect(s.graphics.phase).toBe('lost');
      expect(s.graphics.recovery.phase).toBe('failed');
      expect(s.state).toEqual(frozen.state);
      return s;
    };
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(300);
    await page.keyboard.up('KeyW');
    const afterInput=await assertFrozen();
    await failurePanel.getByRole('button',{name:'Exit'}).click();
    await expect(page.locator('#game canvas')).toHaveCount(0);
    const disposed=await old.evaluate(({canvas,view})=>({phase:view.graphics().phase,canvasDetached:!canvas.isConnected,state:structuredClone(view.state())}));
    expect(disposed.phase).toBe('disposed');
    expect(disposed.canvasDetached).toBe(true);
    expect(disposed.state).toEqual(frozen.state);
    await expect(page.locator('#title')).toBeVisible();
    // Discard the public stale debug pointer, but retain the old objects in the handle.
    await page.evaluate(()=>{delete window.arcticLeap;window.__wg09RejectReplacement=false;});
    await page.click('#start');
    const fresh=await ready();
    expect(fresh.state.bear.floe).toBe(0);
    expect(fresh.state.score.fish).toBe(0);
    const identity=await old.evaluate(previous=>{
      const current=window.__wg09Capture();
      return {distinctDevice:!!current.device && current.device!==previous.device,
        distinctCanvas:current.canvas!==previous.canvas,distinctView:current.view!==previous.view};
    });
    expect(identity).toEqual({distinctDevice:true,distinctCanvas:true,distinctView:true});
    await page.waitForFunction(({tick,frames})=>{
      const view=window.arcticLeap,g=view.graphics();
      if(g.phase!=='ready'||g.gpuFailure)throw Error(JSON.stringify(g));
      return view.state().tick>tick && g.gpuFramesCompleted>frames;
    },{tick:fresh.state.tick,frames:fresh.graphics.gpuFramesCompleted},{timeout:30000});
    const freshFinal=await snapshot();
    const oldAfterFresh=await old.evaluate(({view})=>({phase:view.graphics().phase,state:structuredClone(view.state())}));
    expect(oldAfterFresh).toEqual({phase:'disposed',state:frozen.state});
    await old.dispose();
    const last=await page.evaluateHandle(()=>window.__wg09Capture());
    await page.keyboard.press('Escape');
    const dialog=page.getByRole('dialog',{name:'Paused'});
    await expect(dialog).toBeVisible();
    // An error without a loss ends the pictures too: no button may promise more than the way out.
    await last.evaluate(({device})=>{device.createBuffer({size:4,usage:0xffff});});
    const stopped=page.getByRole('dialog',{name:'Graphics stopped'});
    await expect(stopped).toBeVisible();
    await expect(stopped.getByRole('button')).toHaveText(['Exit']);
    await stopped.getByRole('button',{name:'Exit'}).click();
    await expect(page.locator('#game canvas')).toHaveCount(0);
    const freshDisposed=await last.evaluate(({canvas,view})=>({phase:view.graphics().phase,canvasDetached:!canvas.isConnected}));
    const freshLossReason=await last.evaluate(async ({device})=>(await device.lost).reason);
    await last.dispose();
    expect(freshDisposed).toEqual({phase:'disposed',canvasDetached:true});
    expect(freshLossReason).toBe('destroyed');
    expect(errors).toEqual([]);
    expect(external).toEqual([]);
    await info.attach('playable-device-loss',{contentType:'application/json',body:JSON.stringify({
      head:process.env.HEAD_SHA??null,requested:'webgpu',status:'replacement-rejected-fresh-session',fixture:'diagnostic-shapes',
      before,lossReason,frozen,afterInput,replacementRejections,controls,disposed,oldAfterFresh,fresh,freshFinal,...identity,
      freshDisposed,freshLossReason,errors,external
    })});
  } finally {await browser.close();}
});
