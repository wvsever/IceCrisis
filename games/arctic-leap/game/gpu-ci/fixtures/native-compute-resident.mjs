import { ResidentBufferPair } from '../../src/rendering/resident-buffer-pair.ts';

/** Synthetic integer neighbor stencil: explicit seed, fixed ticks and two
 * immutable directional bind groups. No host readbacks until each replay ends. */
export async function residentWitness(c,device) {
  const pair=new ResidentBufferPair(c,'resident',16);
  const read=c.allocate('resident-read',16,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
  try {
    const {pipeline}=await c.compile('resident-stencil',`
      @group(0) @binding(0) var<storage,read> src:array<u32>;
      @group(0) @binding(1) var<storage,read_write> dst:array<u32>;
      @compute @workgroup_size(4) fn main(@builtin(global_invocation_id) id:vec3u) {
        let i=id.x; if(i>=arrayLength(&src)){return;}
        dst[i]=src[i]*3u+src[(i+1u)%arrayLength(&src)]+1u;
      }`);
    const binds=[0,1].map(i=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:pair.buffers[i]}},{binding:1,resource:{buffer:pair.buffers[1-i]}}]}));
    const baseline=c.snapshot();
    const execute=async initial=>{
      pair.reset(new Uint32Array(initial).buffer);
      for(let tick=1;tick<=5;tick++) pair.advance(tick,(source)=>{
        c.submitPass('resident-step',pass=>{pass.setPipeline(pipeline);pass.setBindGroup(0,binds[source]);c.dispatch(pass,1);});
      });
      const cursor=pair.snapshot(), beforeRead=c.snapshot();
      c.submit('resident-proof',encoder=>c.copy(encoder,pair.active,read,16));
      await c.completed(); await read.mapAsync(GPUMapMode.READ);
      let values; try {values=Array.from(new Uint32Array(read.getMappedRange()));} finally {read.unmap();}
      return {cursor,beforeRead,values};
    };
    const first=await execute([1,2,3,4]), replay=await execute([1,2,3,4]), alternate=await execute([4,3,2,1]);
    return {baseline,first,replay,alternate};
  } finally {pair.dispose();c.release('resident-read');}
}
