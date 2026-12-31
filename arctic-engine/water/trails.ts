/** The trail of something the size of an animal that swims, worked out from where it is now. For where `live-water.ts` cannot run: WebGL 2 has no compute passes. */
import { Vector4 } from 'three';
import { exp, Fn, If, length, Loop, max, sin, smoothstep, uniform, uniformArray, vec2, vec3 } from 'three/tsl';
import type { Node } from 'three/webgpu';

type Vec2 = Node<'vec2'>;
export class Trails {
  /** Place (x and z), the way it faces, and how strongly it stirs the water; 0 is nobody. */ private readonly all: Vector4[]; private readonly count = uniform(0); private next = 0; private readonly time: Node<'float'>;
  constructor(most: number, time: Node<'float'>) { this.all = Array.from({ length: most }, () => new Vector4()); this.time = time; }
  /** One that swims in this picture. Those that do not fit get no trail. */
  add(x: number, z: number, way: number, much: number) { this.all[this.next]?.set(x, z, way, much); this.next = Math.min(this.next + 1, this.all.length); }
  /** Call once for each picture, after everyone was added. */
  close() { this.count.value = this.next; for (let k = this.next; k < this.all.length; k++) this.all[k]!.w = 0; this.next = 0; }
  /** What they do to the water at a place: its slopes in x and y, the share of froth in z. */
  seen(p: Vec2): Node<'vec3'> {
    const swimmers = uniformArray<'vec4'>(this.all, 'vec4');
    return Fn(() => {
      const sum = vec3(0).toVar();
      If(this.count.greaterThan(0), () => { Loop(this.all.length, ({ i }) => {
        const s = swimmers.element(i), d = p.sub(s.xy).toVar();
        If(s.w.greaterThan(0).and(d.dot(d).lessThan(190)), () => {
          const ahead = vec2(s.z.sin(), s.z.cos()).toVar(), side = vec2(ahead.y, ahead.x.negate()).toVar(), along = d.dot(ahead).toVar(), across = d.dot(side).toVar(), behind = along.negate().add(0.7).toVar();
          // Two arms that open behind it, short waves in them, and rings where it treads the water.
          const arm = across.abs().sub(behind.max(0).mul(0.34)).sub(0.32).toVar(), much = smoothstep(-0.2, 0.7, behind).mul(exp(behind.max(0).mul(-0.24))).mul(exp(arm.mul(arm).mul(-2.6))).mul(s.w).toVar();
          sum.xy.addAssign(side.mul(across.sign()).sub(ahead.mul(0.4)).mul(sin(arm.mul(6.5).add(0.6)).mul(much).mul(0.34)));
          const body = length(vec2(across.div(0.62), along.div(1.35))).toVar(), ring = exp(body.sub(1).mul(-1.3)).mul(smoothstep(0.7, 1.1, body)).mul(s.w.mul(0.6).add(0.4)).toVar();
          sum.xy.addAssign(d.div(length(d).max(0.2)).mul(sin(body.mul(7).sub(this.time.mul(5.5))).mul(ring).mul(0.2)));
          const churned = smoothstep(1.55, 1, body).mul(0.62).max(smoothstep(0.55, 0.1, across.abs().sub(behind.max(0).mul(0.07))).mul(smoothstep(0, 0.6, behind)).mul(exp(behind.max(0).mul(-0.55))).mul(0.6)).max(much.mul(smoothstep(0.35, 0, arm.abs())).mul(0.42));
          sum.z.assign(max(sum.z, churned.mul(s.w)));
        });
      }); });
      return sum;
    })() as unknown as Node<'vec3'>;
  }
}
