import { Vector3, type Object3D } from 'three';
import { toLocal, type FloePose } from '../simulation/course';
import type { BearAnimationSnapshot } from './animation';
import type { Weathering } from '../../../../../arctic-engine/creatures/fur-weather.ts';

export const ANIMATION_LANDMARKS = ['head','neck1','neck2','chest','pelvis','jaw',
  ...['L','R'].flatMap(side => ['upperarm','forearm','paw','fingers','thigh','shin','foot','toes'].map(name => name+'.'+side))];

/** CPU presentation witness for the already posed rig. Never changes the
 * mixer, pose, authoritative physics or renderer. Joint origins are not soles. */
export function sampleAnimationFrame(model: Object3D, animation: BearAnimationSnapshot,
  tick: number, time: number, shakePhase: number, coat: Weathering, support: { id: number; pose: FloePose } | null) {
  const point = new Vector3();
  const joints = ANIMATION_LANDMARKS.map(name => {
    const node = model.getObjectByName(name) ?? model.getObjectByName(name.replace('.', ''));
    if (!node) return { name, world: null, floeLocal: null };
    node.getWorldPosition(point);
    return { name, world: point.toArray(), floeLocal: support ? toLocal(support.pose, point.x, point.z) : null };
  });
  return { schema: 1 as const, tick, time, mode: animation.mode, clips: animation.clips.clips.map(clip=>({...clip})),
    stride: animation.stride, sampledTime: animation.sampledTime ?? null, shakePhase,
    coat: {...coat}, supportFloe: support?.id ?? null, joints };
}

export type AnimationFrame = ReturnType<typeof sampleAnimationFrame>;
