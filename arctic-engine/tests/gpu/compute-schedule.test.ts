import { describe, expect, it } from 'vitest';
import { ComputeSchedule, orderComputeSteps, type ComputeStep } from '../../gpu/compute/compute-schedule.ts';
import type { NativeCompute } from '../../gpu/compute/native-compute.ts';
const step = (id: string, after: string[] = []): ComputeStep => ({ id, after, kind:'tsl', workload:id });
describe('AR-01 persistent compute schedule', () => {
  it('orders dependencies deterministically and snapshots the plan', () => {
    const deps=['a']; const steps=[step('c', ['b']),step('b',deps),step('a')];
    const plan=orderComputeSteps(steps);
    deps.push('missing'); steps.reverse();
    expect(plan.map(s=>s.id)).toEqual(['a','b','c']);
    expect(plan[1]?.after).toEqual(['a']);
  });
  it('rejects duplicate IDs, missing dependencies and cycles', () => {
    for (const steps of [[step('a'),step('a')],[step('a',['b'])],[step('a',['b']),step('b',['a'])],[step('a',['a'])]])
      expect(()=>orderComputeSteps(steps)).toThrow();
  });
  it('runs the same persistent plan with explicit ticks and checks liveness', () => {
    const trace:string[]=[]; let live=true;
    const compute={assertReady(){if(!live)throw Error('lost');},
      submitTsl(id:string){trace.push(id);},
      submitPassBatch(_id:string, encode:(pass:GPUComputePassEncoder,index:number)=>void, labels:readonly string[]){labels.forEach((id,i)=>{trace.push(id);encode({} as GPUComputePassEncoder,i);});}
    } as unknown as NativeCompute;
    const plan=new ComputeSchedule(compute,[step('consumer',['producer']),
      {id:'producer',kind:'native',encode:(_pass,tick)=>trace.push(String(tick))}]);
    plan.run(1); plan.run(2);
    expect(trace).toEqual(['producer','1','consumer','producer','2','consumer']);
    expect(plan.snapshot()).toEqual({runs:2,lastTick:2});
    expect(()=>plan.run(-1)).toThrow(); expect(()=>plan.run(3,'consumer')).toThrow();
    live=false; expect(()=>plan.run(3)).toThrow();
  });
});

it('batches adjacent native passes but never crosses TSL boundaries',()=>{
  const submissions:string[][]=[];
  const compute={assertReady(){},submitTsl(id:string){submissions.push([id]);},
    submitPassBatch(_id:string,encode:(pass:GPUComputePassEncoder,index:number)=>void,labels:readonly string[]){
      submissions.push([...labels]); labels.forEach((_label,i)=>encode({} as GPUComputePassEncoder,i));
    }} as unknown as NativeCompute;
  const native=(id:string):ComputeStep=>({id,kind:'native',encode:()=>{}});
  new ComputeSchedule(compute,[native('a'),native('b'),step('tsl'),native('c'),native('d')]).run(1);
  expect(submissions).toEqual([['a','b'],['tsl'],['c','d']]);
});


describe('PRG-01 compute/render dependencies', () => {
  const write: ComputeStep = {id:'produce',kind:'native',writes:['commands'],encode:()=>{}};
  const render: ComputeStep = {id:'draw',kind:'render',reads:['commands'],after:['produce'],execute:()=>{}};
  it('orders mixed passes and rejects unordered resource hazards', () => {
    expect(orderComputeSteps([render,write]).map(s=>s.id)).toEqual(['produce','draw']);
    expect(()=>orderComputeSteps([write,{...render,after:[]}])).toThrow('Unordered resource hazard');
    expect(()=>orderComputeSteps([render,{...write,after:['draw']}])).toThrow('cycle');
    expect(()=>orderComputeSteps([write,{...write,id:'other'}])).toThrow('Unordered resource hazard');
    expect(()=>orderComputeSteps([{...render,after:[]},{...write,id:'overwrite'}])).toThrow('Unordered resource hazard');
    expect(()=>orderComputeSteps([{...write,writes:['commands','commands']}])).toThrow('Invalid resource declaration');
    expect(orderComputeSteps([write,step('bridge',['produce']),{...render,after:['bridge']}]).map(s=>s.id))
      .toEqual(['produce','bridge','draw']);
  });
  it('keeps render and TSL boundaries, ticks and native batches in order', () => {
    const trace:string[]=[];
    const compute={assertReady(){},submitTsl(id:string){trace.push('tsl:'+id);},
      submitPassBatch(_id:string,encode:(pass:GPUComputePassEncoder,index:number)=>void,labels:readonly string[]){
        trace.push('batch:'+labels.join(','));
        labels.forEach((_label,i)=>encode({} as GPUComputePassEncoder,i));
      }} as unknown as NativeCompute;
    const plan=new ComputeSchedule(compute,[write,{id:'next',kind:'native',after:['produce'],encode:()=>{}},
      {...render,after:['next'],execute:tick=>{trace.push('draw:'+tick);}},
      step('post',['draw']),{id:'later',kind:'native',after:['post'],encode:()=>{}}]);
    plan.run(4);
    expect(trace).toEqual(['batch:produce,next','draw:4','tsl:post','batch:later']);
    expect(plan.snapshot()).toEqual({runs:1,lastTick:4});
    expect(()=>plan.run(5,'draw')).toThrow('Timing requires a native step');
  });
  it('does not count a failed or reentrant render as a successful run', () => {
    const compute={assertReady(){}} as NativeCompute;
    const plan=new ComputeSchedule(compute,[{id:'draw',kind:'render',execute:()=>{throw Error('draw failed');}}]);
    expect(()=>plan.run(1)).toThrow('draw failed');
    expect(plan.snapshot()).toEqual({runs:0,lastTick:null});
    let nested:ComputeSchedule;
    nested=new ComputeSchedule(compute,[{id:'draw',kind:'render',execute:()=>{nested.run(2);}}]);
    expect(()=>nested.run(1)).toThrow('reentrant');
    const invalid=new ComputeSchedule(compute,[{id:'draw',kind:'render',execute:()=>42}]);
    expect(()=>invalid.run(1)).toThrow('synchronously');
  });
});
