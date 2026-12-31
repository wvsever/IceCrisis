import { expect, test } from '@playwright/test';
import { createServer } from 'vite';
import { readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const requested=process.env.GPU_CI_BACKEND;
test('AR-02 tapered GPU vertex ribbons and stable prefixes on a synthetic groom',async({browser},info)=>{
  const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:true}});
  const page=await browser.newPage();
  const errors=[],frames=[];
  try{
    await server.listen();
    const address=server.httpServer?.address();
    if(!address||typeof address==='string')throw Error('Missing fixture address');
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+address.port+'/gpu-ci/fixtures/strand-ribbon.html?backend='+requested);
    await page.waitForFunction(()=>window.strandStatus!==undefined);
    const status=await page.evaluate(()=>window.strandStatus);
    expect(status.status,status.reason).toBe('ready');expect(status.actual).toBe(requested);
    for(const count of requested==='webgpu'?[0,5000,1250,5000,0]:[0,0]){
      const frame=await page.evaluate(count=>window.drawStrands(count),count);
      const name='ar02-'+frames.length+'-'+count+'.png',path=info.outputPath(name);
      await page.locator('canvas').screenshot({path});
      frames.push({...frame,name,sha256:createHash('sha256').update(await readFile(path)).digest('hex')});
      expect(frame.actual).toBe(requested);
    }
    if(requested==='webgpu'){
      expect(frames[1].hash).not.toBe(frames[0].hash);
      expect(frames[1].hash).toBe(frames[3].hash);
      expect(frames[1].triangles-frames[0].triangles).toBe(5000*8);
      expect(frames[2].triangles-frames[0].triangles).toBe(1250*8);
      expect(frames[1].logicalBytes).toBe(frames[2].logicalBytes);
    }
    expect(frames.at(-1).hash).toBe(frames[0].hash);
    expect(errors).toEqual([]);
    await page.evaluate(()=>window.disposeStrands());
    await writeFile(info.outputPath('ar02-strand-ribbon.json'),JSON.stringify({head:process.env.HEAD_SHA??null,requested,status,frames,environment:'software CI synthetic groom; not Frost, physical GPU timing or VRAM'},null,2));
  }finally{await page.close();await server.close();}
});
