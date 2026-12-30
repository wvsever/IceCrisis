import type { AnimationFrame } from '../src/rendering/animation-evidence';

type Joint = AnimationFrame['joints'][number];
type Sample = { id: string; frame: AnimationFrame };
type Group = { id: string; frames: readonly string[] };
const paws = ['paw.L','paw.R','foot.L','foot.R','fingers.L','fingers.R','toes.L','toes.R'];
const chains = ['L','R'].flatMap(side=>[
  ['upperarm','forearm','paw'],['thigh','shin','foot'],
].map(chain=>chain.map(name=>name+'.'+side)));

const distance = (a: readonly number[],b: readonly number[]) =>
  Math.hypot(a[0]!-b[0]!,a[1]!-b[1]!,a[2]!-b[2]!);

function angle(a: Joint | undefined,b: Joint | undefined,c: Joint | undefined) {
  if (!a?.world || !b?.world || !c?.world) return null;
  const u=a.world.map((n,i)=>n-b.world![i]!);
  const v=c.world.map((n,i)=>n-b.world![i]!);
  const length=Math.hypot(...u)*Math.hypot(...v);
  if (length <= 1e-12) return null;
  return Math.acos(Math.max(-1,Math.min(1,u.reduce((n,x,i)=>n+x*v[i]!,0)/length)));
}

/** Measured CPU rig-origin changes, not sole contacts or defect classifications.
 * Never compute an instantaneous speed across skipped simulation ticks. */
export function movementIntervals(samples: readonly Sample[],groups: readonly Group[]) {
  if (!samples.length || samples.some((s,i)=>!s.id || (i>0 && s.frame.tick<=samples[i-1]!.frame.tick)))
    throw Error('Missing or unordered movement samples');
  const byId=new Map(samples.map(s=>[s.id,s]));
  if (byId.size!==samples.length || new Set(groups.map(g=>g.id)).size!==groups.length)
    throw Error('Duplicate movement evidence identity');
  return groups.map(group=>{
    const ordered=group.frames.map(id=>{
      const sample=byId.get(id);
      if (!sample) throw Error('Unknown movement frame '+id);
      return sample;
    });
    if (!ordered.length || ordered.some((s,i)=>i>0 && s.frame.tick<=ordered[i-1]!.frame.tick))
      throw Error('Empty or unordered movement group '+group.id);
    const intervals=ordered.slice(1).map((right,i)=>{
      const left=ordered[i]!,a=left.frame,b=right.frame;
      const tickDelta=b.tick-a.tick, seconds=b.time-a.time;
      const consecutive=tickDelta===1 && seconds>0;
      const sameFloe=a.supportFloe!==null && a.supportFloe===b.supportFloe &&
        a.mode==='ice' && b.mode==='ice';
      const first=new Map(a.joints.map(j=>[j.name,j])),second=new Map(b.joints.map(j=>[j.name,j]));
      const joints=a.joints.map(j=>{
        const next=second.get(j.name);
        const displacement=j.world && next?.world ? distance(j.world,next.world) : null;
        return {name:j.name,worldDisplacementM:displacement,
          worldSpeedMps:consecutive && displacement!==null ? displacement/seconds : null};
      });
      const pawMotion=paws.map(name=>{
        const x=first.get(name),y=second.get(name);
        const displacement=sameFloe && x?.floeLocal && y?.floeLocal ?
          Math.hypot(x.floeLocal.x-y.floeLocal.x,x.floeLocal.z-y.floeLocal.z) : null;
        return {name,floeRelativeHorizontalM:displacement,
          floeRelativeSpeedMps:consecutive && displacement!==null ? displacement/seconds : null,
          verticalDisplacementM:x?.world && y?.world ? y.world[1]!-x.world[1]! : null};
      });
      const articulation=chains.map(([upper,middle,lower])=>{
        const names=[upper!,middle!,lower!];
        const from=angle(first.get(names[0]!),first.get(names[1]!),first.get(names[2]!));
        const to=angle(second.get(names[0]!),second.get(names[1]!),second.get(names[2]!));
        const delta=from!==null && to!==null ? to-from : null;
        const segment=(map:Map<string,Joint>,i:number)=>{
          const x=map.get(names[i]!)?.world,y=map.get(names[i+1]!)?.world;
          return x&&y ? distance(x,y) : null;
        };
        return {chain:names,fromRad:from,toRad:to,deltaRad:delta,
          angularSpeedRadPerSec:consecutive && delta!==null ? delta/seconds : null,
          segmentLengthsM:[0,1].map(i=>({before:segment(first,i),after:segment(second,i)}))};
      });
      const weights=new Map(a.clips.map(c=>[c.name,c.weight]));
      const nextWeights=new Map(b.clips.map(c=>[c.name,c.weight]));
      const clipBlendL1=[...new Set([...weights.keys(),...nextWeights.keys()])]
        .reduce((sum,name)=>sum+Math.abs((weights.get(name)??0)-(nextWeights.get(name)??0)),0);
      return {from:left.id,to:right.id,fromTick:a.tick,toTick:b.tick,tickDelta,seconds,
        consecutive,sameFloe,modeTransition:a.mode+'->'+b.mode,clipBlendL1,
        joints,pawMotion,articulation};
    });
    return {id:group.id,frameCount:ordered.length,consecutiveIntervals:intervals.filter(i=>i.consecutive).length,
      sampledIntervals:intervals.filter(i=>!i.consecutive).length,intervals};
  });
}
