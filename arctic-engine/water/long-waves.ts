/** Long, low waves that carry what floats. One table gives their height to the program and to the graphics card, so what floats lies on the water that is drawn. */
import { cos, Fn, sin, uniform, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

/** Height in metres, how it turns along x and along z in radians for each metre, and in radians for each second. */
export type LongWave = readonly [high: number, x: number, z: number, pace: number];
export class LongWaves {
  /** Seconds, for everything that moves with the sea. */ readonly time = uniform(0);
  /** How high the sea goes: 1 on a quiet day, more in a storm. */ readonly much = uniform(1);
  private readonly waves: readonly LongWave[];
  constructor(waves: readonly LongWave[]) { this.waves = waves; }
  /** Height of the water at a place, `t` seconds after the start. */
  readonly heightAt = (x: number, z: number, t: number) => this.waves.reduce((sum, [a, kx, kz, w]) => sum + a * Math.sin(x * kx + z * kz + t * w), 0) * this.much.value;
  /** The same on the graphics card at `time`, with the slopes along x and z in y and z. */
  at(p: Node<'vec2'>): Node<'vec3'> {
    return Fn(() => {
      const sum = vec3(0).toVar();
      for (const [a, kx, kz, w] of this.waves) { const at = p.x.mul(kx).add(p.y.mul(kz)).add(this.time.mul(w)).toVar(), c = cos(at).mul(a).toVar(); sum.addAssign(vec3(sin(at).mul(a), c.mul(kx), c.mul(kz))); }
      return sum.mul(this.much);
    })() as unknown as Node<'vec3'>;
  }
}
