import type { Object3D } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { CULL } from './light-cull';

interface Program { usedTimes: number }
interface Drawn { usedTimes: number; vertexProgram: Program; fragmentProgram: Program }
/** The part of three.js that makes the programs of the graphics card. It is not public, so without it the programs are made while the game draws, with waits. */
interface Pipelines { getForRender(object: unknown, promises?: Promise<void>[] | null): Drawn; _releasePipeline(p: Drawn): void; _releaseProgram(p: Program): void }

/**
 * Has the programs of a level ready before it is shown. Made one by one in the middle of a picture, those of the ship stop the game for half a minute;
 * made side by side they take a few seconds.
 *
 * It also keeps them as long as the level is there. Things are drawn into pictures with and without smoothed edges in turn, and three.js throws a program
 * away when nothing used it for a moment, to make the same one again in the next picture.
 */
export class Ready {
  private readonly kept = new Set<Drawn>();
  private waiting: Promise<void>[] | null = null;
  private readonly pipelines: Pipelines | undefined;
  /** Another preparation ends the one before. */
  private turn = 0;
  constructor(renderer: WebGPURenderer) {
    const p = (renderer as unknown as { _pipelines?: Pipelines })._pipelines; if (!p || [p.getForRender, p._releasePipeline, p._releaseProgram].some((f) => typeof f !== 'function')) return;
    this.pipelines = p; const make = p.getForRender.bind(p);
    p.getForRender = (object, promises = null) => { const made = make(object, promises ?? (CULL.later ? [] : this.waiting)); if (made?.vertexProgram && !this.kept.has(made)) { this.kept.add(made); made.usedTimes++; made.vertexProgram.usedTimes++; made.fragmentProgram.usedTimes++; } return made; };
  }
  /** Draws until nothing is missing any more. What is not ready is left out of a picture. The first time things out of sight are drawn as well. */
  async prepare(scene: Object3D, draw: () => void, tell: (part: number) => void) {
    if (!this.pipelines) return; const turn = ++this.turn;
    const culled: Object3D[] = []; scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
    try {
      for (let round = 0; round < 6 && turn === this.turn; round++) {
        const waiting: Promise<void>[] = this.waiting = []; try { draw(); } finally { this.waiting = null; }
        if (!waiting.length) break;
        let done = 0; await Promise.all(waiting.map((w) => w.then(() => { done++; if (round === 0) tell(done / waiting.length); })));
      }
    } finally { for (const o of culled) o.frustumCulled = true; }
  }
  /** Lets go of the programs of a level that is gone. */
  release() {
    const p = this.pipelines; if (!p) return;
    for (const k of this.kept) { if (--k.usedTimes === 0) p._releasePipeline(k); for (const program of [k.vertexProgram, k.fragmentProgram]) if (--program.usedTimes === 0) p._releaseProgram(program); }
    this.kept.clear();
  }
}
