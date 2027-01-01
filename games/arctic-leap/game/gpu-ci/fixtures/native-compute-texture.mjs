/** Specialized WGSL witnesses raw storage texture → sampled texture → buffer.
 * One diagnostic readback only, after both GPU passes. No Three internals. */
export async function storageTextureWitness(c, device) {
  const baseline=c.snapshot();
  const ids=[];
  const own=(id,allocate)=>{const resource=allocate();ids.push(id);return resource;};
  let result;
  try {
    const field=own('texture-field',()=>c.allocateStorageTexture('texture-field',{
      width:2,height:2,format:'r32uint',usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING}));
    const output=own('texture-output',()=>c.allocate('texture-output',16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC));
    const read=own('texture-read',()=>c.allocate('texture-read',16,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ));
    const view=field.createView();
    const writer=await c.compile('texture-writer',`
      @group(0) @binding(0) var target: texture_storage_2d<r32uint, write>;
      @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
        textureStore(target,vec2i(id.xy),vec4u(10u+id.x+2u*id.y,0u,0u,0u));
      }`);
    const reader=await c.compile('texture-reader',`
      @group(0) @binding(0) var source: texture_2d<u32>;
      @group(0) @binding(1) var<storage,read_write> output: array<u32>;
      @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
        output[id.x+2u*id.y]=textureLoad(source,vec2i(id.xy),0).x*3u;
      }`);
    const writeBind=device.createBindGroup({layout:writer.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:view}]});
    const readBind=device.createBindGroup({layout:reader.pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:view},{binding:1,resource:{buffer:output}}]});
    const step=(pipeline,bind)=>pass=>{pass.setPipeline(pipeline);pass.setBindGroup(0,bind);c.dispatch(pass,2,2);};
    const plan=c.createSchedule([
      {id:'sample',kind:'native',after:['store'],reads:['field'],writes:['output'],encode:step(reader.pipeline,readBind)},
      {id:'store',kind:'native',writes:['field'],encode:step(writer.pipeline,writeBind)},
    ]);
    const allocated=c.snapshot();
    plan.run(0);
    c.submit('texture diagnostic',encoder=>c.copy(encoder,output,read,16));
    await read.mapAsync(GPUMapMode.READ);
    let values;
    try {values=Array.from(new Uint32Array(read.getMappedRange()));} finally {read.unmap();}
    result={values,order:plan.order,textureBytes:allocated.resourceAccounting.ownedTextureBytes,
      textures:allocated.resourceAccounting.ownedTextures,allocatedDelta:allocated.reservedBytes-baseline.reservedBytes,
      submissions:c.snapshot().submissions-baseline.submissions};
    const transientSpec={width:2,height:2,format:'r32uint',
      usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING};
    const poolBaseline=c.snapshot();
    let first, reused=false;
    for(let i=0;i<2;i++) c.submitTransientTextures('pooled texture '+i,[transientSpec],(encoder,textures)=>{
      const texture=textures[0];
      if(i===0) first=texture; else reused=texture===first;
      const pooledView=texture.createView();
      const a=device.createBindGroup({layout:writer.pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:pooledView}]});
      const b=device.createBindGroup({layout:reader.pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:pooledView},{binding:1,resource:{buffer:output}}]});
      let pass=encoder.beginComputePass();step(writer.pipeline,a)(pass);pass.end();
      pass=encoder.beginComputePass();step(reader.pipeline,b)(pass);pass.end();
      if(i===1)c.copy(encoder,output,read,16);
    });
    // The identity comparison above is witness-only; never reuse an escaped handle.
    first=undefined;
    await read.mapAsync(GPUMapMode.READ);
    let pooledValues;
    try {pooledValues=Array.from(new Uint32Array(read.getMappedRange()));} finally {read.unmap();}
    const pooled=c.snapshot();
    c.trimTransientTextures();
    result.pool={reused,values:pooledValues,submissions:pooled.submissions-poolBaseline.submissions,
      reservedDelta:pooled.reservedBytes-poolBaseline.reservedBytes,report:pooled.transientTextures,
      trimmedDelta:c.snapshot().reservedBytes-poolBaseline.reservedBytes};
  } finally {for(const id of ids.reverse()) c.release(id);}
  const released=c.snapshot();
  return {...result,releasedDelta:released.reservedBytes-baseline.reservedBytes,
    remainingTextures:released.resourceAccounting.ownedTextures};
}
