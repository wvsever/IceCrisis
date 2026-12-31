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
