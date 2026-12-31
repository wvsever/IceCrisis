/** Run a persistent two-step dependency graph on the replacement device.
 * Sample only on demand; repeat while the single timestamp slot is pending. */
export async function scheduleWitness(c, device) {
  const data=c.allocate('schedule-value',4,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST);
  const read=c.allocate('schedule-read',4,GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ);
  device.queue.writeBuffer(data,0,new Uint32Array([3]));
  const build=async (name,expr)=>{
    const {pipeline}=await c.compile(name,`
      @group(0) @binding(0) var<storage, read_write> state: array<u32>;
      @compute @workgroup_size(1) fn main() { state[0] = ${expr}; }`);
    const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:data}}]});
    return pass=>{pass.setPipeline(pipeline);pass.setBindGroup(0,bind);c.dispatch(pass,1);};
  };
  const add=await build('schedule-add','state[0] + 2u'), mul=await build('schedule-mul','state[0] * 3u');
  const plan=c.createSchedule([{id:'multiply',kind:'native',after:['add'],encode:mul},{id:'add',kind:'native',encode:add}]);
  const enabled=c.enablePassTiming();
  const baseline=c.snapshot();
  const pending=plan.run(1,'add');
  plan.run(2,'add');
  plan.run(3);
  const afterRuns=c.snapshot();
  await pending;
  c.submit('schedule witness read',encoder=>c.copy(encoder,data,read,4));
  await c.completed();
  await read.mapAsync(GPUMapMode.READ);
  let value;
  try { value=new Uint32Array(read.getMappedRange())[0]; } finally { read.unmap(); }
  c.release('schedule-value');c.release('schedule-read');
  return {order:plan.order,plan:plan.snapshot(),value,enabled,baseline,afterRuns,afterRelease:c.snapshot(),timing:c.timingReport()};
}
