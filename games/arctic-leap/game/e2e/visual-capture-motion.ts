/** VPT-01B: post-capture analysis of actual presented diagnostic poses.
 * This module is not part of gameplay or the animation scenario catalogue. */
import type { CameraFrame } from '../src/camera/evidence';
import type { AnimationFrame } from '../src/rendering/animation-evidence';
import { poseMeasurements, type BearPoseFrame } from '../src/rendering/diagnostic-bear-pose';
import { DT } from '../src/simulation/constants';
import { floePose, toLocal, type Course } from '../src/simulation/course';

export interface MotionCapture {
  id: string;
  tick: number;
  sha256: string;
  frame: { camera: CameraFrame | null; animation: AnimationFrame | null };
}

// Screening values, not wildlife-anatomy limits or pass/fail requirements.
// Versioned explicitly so independent reviewers can reproduce every flag.
export const MOTION_SCREENING_V1 = Object.freeze({
  contactClearanceMetres: 0.025, contactShadeMinimum: 0.1,
  slideMetresPerTick: 0.012, segmentChangeMetres: 0.002, segmentChangeFraction: 0.02,
  jointTurnDegreesPerTick: 25, jointTranslationMetresPerTick: 0.02, blendWeightVariation: 0.35,
  renderTimeToleranceSeconds: 0.00001,
});

const finite = (values: readonly number[]) => values.every(Number.isFinite);
const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));
function quaternionDelta(a: readonly number[], b: readonly number[]) {
  const norm = Math.hypot(...a) * Math.hypot(...b);
  if (!Number.isFinite(norm) || norm <= 1e-12) throw Error('Invalid motion quaternion');
  const dot = Math.abs(a.reduce((sum, v, i) => sum + v * b[i]!, 0) / norm);
  return 2 * Math.acos(Math.min(1, dot)) * 180 / Math.PI;
}
function unique<T>(items: readonly T[], key: (item: T) => string) {
  const map = new Map(items.map(item => [key(item), item]));
  if (map.size !== items.length) throw Error('Duplicate motion evidence identity');
  return map;
}
function matched<T>(left: readonly T[], right: readonly T[], key: (item: T) => string) {
  const a = unique(left, key), b = unique(right, key);
  if (a.size !== b.size || [...a.keys()].some(id => !b.has(id))) throw Error('Motion evidence inventory changed');
  return [...a.keys()].sort().map(id => ({ id, a: a.get(id)!, b: b.get(id)! }));
}
type Sample = { source: MotionCapture; pose: BearPoseFrame; animation: AnimationFrame };
function read(source: MotionCapture, course: Course): Sample {
  const camera = source.frame.camera, pose = camera?.diagnostic?.pose, animation = source.frame.animation;
  if (!camera || !pose || !animation || camera.tick !== source.tick || animation.tick !== source.tick ||
      camera.mode !== animation.mode || !Number.isSafeInteger(source.tick) || source.tick < 0 ||
      !Number.isFinite(animation.time) || animation.time < Math.max(0, source.tick-1)*DT-1e-8 ||
      animation.time > source.tick*DT+1e-8 || !/^[0-9a-f]{64}$/.test(source.sha256))
    throw Error('Missing matching motion frame: ' + source.id);
  if (animation.supportFloe !== null && (!Number.isSafeInteger(animation.supportFloe) || !course.floes[animation.supportFloe]))
    throw Error('Invalid motion support floe');
  if (!pose.joints.length || pose.limbs.length !== 4 || pose.pawContacts.length !== 4 || !pose.clips.length ||
      pose.joints.some(j => j.world.length !== 3 || j.local.length !== 3 || j.rotation.length !== 4 ||
        !finite([...j.world,...j.local,...j.rotation]) || Math.hypot(...j.rotation) <= 1e-12) ||
      pose.limbs.some(l => !finite([l.upperMetres,l.lowerMetres,l.flexionDegrees,l.pawDegrees]) ||
        Math.min(l.upperMetres,l.lowerMetres) <= 0) ||
      pose.clips.some(c => !finite([c.time,c.duration,c.weight]) || c.duration <= 0 || c.weight < 0 || c.weight > 1+1e-8) ||
      pose.pawContacts.some(p => !Number.isFinite(p.shade) || (p.supported &&
        (animation.supportFloe === null || p.x === null || p.z === null || p.clearanceMetres === null ||
        !finite([p.x,p.z,p.clearanceMetres])))))
    throw Error('Malformed motion pose: ' + source.id);
  unique(pose.joints, j=>j.name); unique(pose.limbs,l=>l.id); unique(pose.pawContacts,p=>p.joint); unique(pose.clips,c=>c.name);
  return { source, pose, animation };
}

const screen = MOTION_SCREENING_V1;
function analyzePair(a: Sample, b: Sample, course: Course) {
  const from = a.source, to = b.source;
  if (a.pose.mode !== b.pose.mode) throw Error('Motion diagnostic mode changed');
  const joints = matched(a.pose.joints,b.pose.joints,j=>j.name).map(({id,a,b}) => {
    if (a.parent !== b.parent) throw Error('Motion joint hierarchy changed: ' + id);
    const turnDegrees = quaternionDelta(a.rotation,b.rotation), localTranslationMetres = distance(a.local,b.local);
    return { joint:id, turnDegrees, localTranslationMetres, worldTravelMetres:distance(a.world,b.world),
      flagged:turnDegrees > screen.jointTurnDegreesPerTick || localTranslationMetres > screen.jointTranslationMetresPerTick };
  });
  const limbs = matched(a.pose.limbs,b.pose.limbs,l=>l.id).map(({id,a,b}) => {
    if (a.jointNames.join('\0') !== b.jointNames.join('\0')) throw Error('Motion limb identity changed: ' + id);
    const upperChangeMetres=b.upperMetres-a.upperMetres, lowerChangeMetres=b.lowerMetres-a.lowerMetres;
    const upperChangeFraction=upperChangeMetres/a.upperMetres, lowerChangeFraction=lowerChangeMetres/a.lowerMetres;
    return { limb:id, upperChangeMetres, lowerChangeMetres, upperChangeFraction, lowerChangeFraction,
      flexionChangeDegrees:b.flexionDegrees-a.flexionDegrees, pawChangeDegrees:b.pawDegrees-a.pawDegrees,
      flagged:(Math.abs(upperChangeMetres)>screen.segmentChangeMetres && Math.abs(upperChangeFraction)>screen.segmentChangeFraction) ||
        (Math.abs(lowerChangeMetres)>screen.segmentChangeMetres && Math.abs(lowerChangeFraction)>screen.segmentChangeFraction) };
  });
  const sameSupport = a.animation.supportFloe !== null && a.animation.supportFloe === b.animation.supportFloe;
  // Only screen sustained contact proxies on the SAME moving floe. Do not
  // confuse drifting/rotating ice, swing phase or landing with foot sliding.
  const pawContacts = matched(a.pose.pawContacts,b.pose.pawContacts,p=>p.joint).map(({id,a:pa,b:pb}) => {
    const near = (p: BearPoseFrame['pawContacts'][number]) => p.supported && p.clearanceMetres !== null &&
      Math.abs(p.clearanceMetres)<=screen.contactClearanceMetres && p.shade>=screen.contactShadeMinimum;
    if (!sameSupport || !near(pa) || !near(pb))
      return { joint:id, status:'not-comparable' as const, slideMetres:null, flagged:false };
    const floe=course.floes[a.animation.supportFloe!]!;
    const p0=toLocal(floePose(floe,a.animation.time),pa.x!,pa.z!);
    const p1=toLocal(floePose(floe,b.animation.time),pb.x!,pb.z!);
    const slideMetres=Math.hypot(p1.x-p0.x,p1.z-p0.z);
    return { joint:id, status:'contact-proxy' as const, slideMetres, flagged:slideMetres>screen.slideMetresPerTick };
  });
  const clips = matched(a.pose.clips,b.pose.clips,c=>c.name).map(({id,a,b}) => {
    if (a.duration !== b.duration) throw Error('Motion clip duration changed: ' + id);
    return { name:id, fromTime:a.time,toTime:b.time,fromWeight:a.weight,toWeight:b.weight,weightChange:b.weight-a.weight };
  });
  const weightVariation=clips.reduce((sum,c)=>sum+Math.abs(c.weightChange),0)/2;
  return { from:{id:from.id,tick:from.tick,sha256:from.sha256},to:{id:to.id,tick:to.tick,sha256:to.sha256},
    renderDeltaSeconds:b.animation.time-a.animation.time, fromMode:a.animation.mode,toMode:b.animation.mode,
    supportFloe:sameSupport?a.animation.supportFloe:null,joints,limbs,pawContacts,clips,
    transition:{weightVariation,flagged:weightVariation>screen.blendWeightVariation} };
}

/** Only adjacent *presented* ticks with approximately one DT of actual
 * animation time are compared. Sparse checkpoints and startup interpolation
 * are explicitly reported, never treated as consecutive motion. */
export function analyzeCapturedMotion(captures: readonly MotionCapture[], course: Course) {
  if (!captures.length || captures.length>64) throw Error('Invalid motion capture count');
  const samples = captures.map(c=>read(c,course));
  const distinct: Sample[] = [], duplicateTicks: { tick:number; id:string; retainedId:string; sha256:string; retainedSha256:string }[] = [];
  const viewsAtTick = new Map<string | undefined, Sample>();
  for (const sample of samples) {
    const prior=distinct.at(-1);
    if (prior && sample.source.tick < prior.source.tick) throw Error('Motion captures are out of order');
    if (prior && sample.source.tick === prior.source.tick) {
      const view = sample.source.frame.camera?.diagnostic?.view;
      const sameView = viewsAtTick.get(view);
      if (JSON.stringify(poseMeasurements(sample.pose)) !== JSON.stringify(poseMeasurements(prior.pose)) ||
          JSON.stringify(sample.animation) !== JSON.stringify(prior.animation) ||
          (sameView && JSON.stringify(sample.pose) !== JSON.stringify(sameView.pose)))
        throw Error('Conflicting same-tick motion observations');
      viewsAtTick.set(view, sample);
      duplicateTicks.push({tick:sample.source.tick,id:sample.source.id,retainedId:prior.source.id,
        sha256:sample.source.sha256,retainedSha256:prior.source.sha256});
    } else {
      distinct.push(sample);
      viewsAtTick.clear();
      viewsAtTick.set(sample.source.frame.camera?.diagnostic?.view, sample);
    }
  }
  const pairs: ReturnType<typeof analyzePair>[] = [];
  const skipped: {from:string;to:string;reason:'nonconsecutive-ticks'|'render-time-gap'}[]=[];
  for (let i=1;i<distinct.length;i++) {
    const a=distinct[i-1]!,b=distinct[i]!;
    if (b.source.tick-a.source.tick!==1) skipped.push({from:a.source.id,to:b.source.id,reason:'nonconsecutive-ticks'});
    else if (Math.abs(b.animation.time-a.animation.time-DT)>screen.renderTimeToleranceSeconds)
      skipped.push({from:a.source.id,to:b.source.id,reason:'render-time-gap'});
    else pairs.push(analyzePair(a,b,course));
  }
  return { schema:1 as const,status:pairs.length?'screened-for-review':'insufficient-consecutive-evidence',
    thresholds:screen, distinctTicks:distinct.length, duplicateTicks, skipped,pairs,
    indicators:{jointDiscontinuities:pairs.reduce((n,p)=>n+p.joints.filter(j=>j.flagged).length,0),
      segmentChanges:pairs.reduce((n,p)=>n+p.limbs.filter(l=>l.flagged).length,0),
      slidingCandidates:pairs.reduce((n,p)=>n+p.pawContacts.filter(c=>c.flagged).length,0),
      comparableContactPairs:pairs.reduce((n,p)=>n+p.pawContacts.filter(c=>c.status==='contact-proxy').length,0),
      blendChanges:pairs.filter(p=>p.transition.flagged).length},
    limitations:['Screening heuristics, not anatomical acceptance or physical force measurements.',
      'Paw clearance and shade are render-contact proxies, not observed plantar contact.',
      'No flag does not establish defect-free motion; sparse or unsupported evidence is not evaluated.'] };
}
