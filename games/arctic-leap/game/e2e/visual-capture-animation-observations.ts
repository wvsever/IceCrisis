import type { AnimationFrame } from '../src/rendering/animation-evidence';
import { ANIMATION_LANDMARKS } from '../src/rendering/animation-evidence';
import { DT } from '../src/simulation/constants';
import type { BearMode } from '../src/simulation/simulation';
import { SHAKE_LENGTH } from '../../../../arctic-engine/creatures/shake.ts';

const requiredClips = ['idle','walk','run','crouch','launch','airborne','catch','land','swim','climb'];
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

export function requireAnimationFrame(frame: AnimationFrame | null, tick: number, mode: BearMode): AnimationFrame {
  if (!frame || frame.schema !== 1 || frame.tick !== tick || frame.mode !== mode ||
      !finite(frame.time) || frame.time < Math.max(0,tick-1)*DT-1e-8 || frame.time > tick*DT+1e-8 ||
      !finite(frame.sampledTime) || frame.sampledTime < 0 || !finite(frame.stride) ||
      !finite(frame.shakePhase) || frame.shakePhase < 0 || frame.shakePhase > SHAKE_LENGTH ||
      (frame.shakePhase > 0 && mode !== 'ice'))
    throw Error('Missing or inconsistent presented animation at tick ' + tick);
  const names = new Set(frame.clips.map(clip=>clip.name));
  if (names.size !== frame.clips.length || requiredClips.some(name=>!names.has(name)) ||
      frame.clips.some(c=>!finite(c.duration) || c.duration <= 0 || !finite(c.time) || c.time < 0 ||
        c.time > c.duration+1e-8 || !finite(c.weight) || c.weight < 0 || c.weight > 1+1e-8) ||
      Math.abs(frame.clips.reduce((sum,c)=>sum+c.weight,0)-1)>1e-6)
    throw Error('Invalid observed clip blend at tick ' + tick);
  if (![frame.coat.wet,frame.coat.line,frame.coat.snow,frame.coat.coatSnow].every(n=>finite(n)&&n>=0&&n<=1+1e-8))
    throw Error('Invalid coat sample at tick ' + tick);
  const supported = mode === 'ice' || mode === 'climb';
  if ((supported ? !Number.isInteger(frame.supportFloe) || frame.supportFloe! < 0 : frame.supportFloe !== null) ||
      frame.joints.length !== ANIMATION_LANDMARKS.length ||
      frame.joints.some((j,i)=>j.name!==ANIMATION_LANDMARKS[i] ||
        (j.world === null ? j.floeLocal !== null :
          j.world.length!==3 || !j.world.every(finite) ||
          (supported ? !j.floeLocal || !finite(j.floeLocal.x) || !finite(j.floeLocal.z) : j.floeLocal!==null))))
    throw Error('Invalid posed landmark inventory at tick ' + tick);
  return frame;
}

/** Missing joint origins are explicit; never infer paw contact or artistic
 * acceptance from rig origins, clip weights or the shake controller alone. */
export function summarizeAnimationFrames(frames: readonly AnimationFrame[]) {
  const observedClips = [...new Set(frames.flatMap(f=>f.clips.filter(c=>c.weight>1e-6).map(c=>c.name)))].sort();
  const missingLandmarks = [...new Set(frames.flatMap(f=>f.joints.filter(j=>j.world===null).map(j=>j.name)))].sort();
  return { observedClips, missingLandmarks, shakeTicks:frames.filter(f=>f.shakePhase>0).map(f=>f.tick),
    maxObservedWetness:Math.max(0,...frames.map(f=>f.coat.wet)) };
}
