/// <reference types="vite/client" />
import FarWorker from './light-far-worker?worker&inline';
import { simplifier, work, type Job, type Shape } from './light-simpler';

const size = (j: Job) => j.corners.length;
/** Makes things simpler beside the page, so that a level does not wait for it. Where a browser gives no workers, the page does it in between. `over`: true once nobody needs it any more. */
export async function farShapes(jobs: readonly Job[], over: () => boolean): Promise<Shape[][][]> {
  const made: Shape[][][] = [], left = jobs.map((_, n) => n).sort((a, b) => size(jobs[a]!) - size(jobs[b]!)); await simplifier;
  const here = async () => { for (let n = left.pop(); n !== undefined && !over(); n = left.pop()) { made[n] = work(jobs[n]!); await new Promise((go) => setTimeout(go)); } };
  const beside = async () => {
    let w: Worker; try { w = new FarWorker(); } catch { return; }
    try {
      for (let n = left.pop(); n !== undefined && !over(); n = left.pop()) {
        const answer = await new Promise<Shape[][] | undefined>((go) => { w.onmessage = (e: MessageEvent<Shape[][]>) => go(e.data); w.onerror = (e) => { e.preventDefault(); go(undefined); }; w.postMessage(jobs[n!]!); });
        if (!answer) { left.push(n); return; } made[n] = answer;
      }
    } finally { w.terminate(); }
  };
  if (typeof Worker !== 'undefined') await Promise.all(Array.from({ length: Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 2) - 2)) }, beside));
  await here(); return made;
}
