/** Synthetic AR-01 qualification only: GPU-produced commands, no CPU argument
 * upload or readback until all render passes complete. Each target is independent. */
export async function indirectDrawWitness(c, device) {
  const commands = c.allocate('draw-commands', 36, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT);
  const index = c.allocate('draw-indices', 12, GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST);
  const read = c.allocate('draw-pixels', 12, GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
  const targets = [];
  try {
    device.queue.writeBuffer(index, 0, new Uint32Array([0, 1, 2]));
    const init = await c.compile('draw-arguments', `
      @group(0) @binding(0) var<storage, read_write> args: array<u32>;
      @compute @workgroup_size(1) fn main() {
        args[0] = 3u; args[1] = 1u; args[2] = 0u; args[3] = 0u;
        args[4] = 3u; args[5] = 1u; args[6] = 0u; args[7] = 0u; args[8] = 0u;
      }`);
    const zero = await c.compile('zero-draw-arguments', `
      @group(0) @binding(0) var<storage, read_write> args: array<u32>;
      @compute @workgroup_size(1) fn main() { args[1] = 0u; args[5] = 0u; }`);
    const module = device.createShaderModule({ code: `
      @vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
        var p = array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
        return vec4f(p[i],0,1);
      }
      @fragment fn fs() -> @location(0) vec4f { return vec4f(1,0,0,1); }` });
    const messages = (await module.getCompilationInfo()).messages.map(m => ({ type: m.type, message: m.message }));
    if (messages.some(m => m.type === 'error')) throw Error('Draw shader failed');
    const pipeline = await device.createRenderPipelineAsync({
      layout: 'auto', vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
      primitive: { topology: 'triangle-list' }
    });
    const bind = p => device.createBindGroup({ layout: p.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: commands } }] });
    const initial = bind(init.pipeline), empty = bind(zero.pipeline);
    for (let i=0;i<3;i++) targets.push(device.createTexture({ size:[1,1], format:'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC }));
    c.submit('indirect draw witness', encoder => {
      const compute = (p,b) => {
        const pass = encoder.beginComputePass(); pass.setPipeline(p); pass.setBindGroup(0,b);
        c.dispatch(pass,1); pass.end();
      };
      const render = (i,indexed) => {
        const pass = encoder.beginRenderPass({colorAttachments:[{view:targets[i].createView(),loadOp:'clear',
          storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
        pass.setPipeline(pipeline);
        if (indexed) pass.setIndexBuffer(index,'uint32');
        c.drawIndirect(pass,commands,indexed?16:0,indexed);
        pass.end();
        encoder.copyTextureToBuffer({texture:targets[i]},{buffer:read,offset:i*4},[1,1,1]);
      };
      compute(init.pipeline,initial);
      render(0,false); render(1,true);
      compute(zero.pipeline,empty);
      render(2,false);
    });
    await c.completed();
    await read.mapAsync(GPUMapMode.READ);
    let bytes;
    try { bytes = Array.from(new Uint8Array(read.getMappedRange())); }
    finally { read.unmap(); }
    return { direct:bytes.slice(0,4), indexed:bytes.slice(4,8), zeroInstances:bytes.slice(8,12),
      compilation:[...init.messages,...zero.messages,...messages] };
  } finally {
    for (const texture of targets) texture.destroy();
    c.release('draw-commands'); c.release('draw-indices'); c.release('draw-pixels');
  }
}
