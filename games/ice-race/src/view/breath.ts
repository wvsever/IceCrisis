/** The breath of a bear in the cold air: a few soft puffs at its mouth that the wind of the ride takes along. They are worked out from the time alone. */
import { BufferAttribute, BufferGeometry, Mesh, type Object3D, type Vector3 } from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { attribute, cameraWorldMatrix, Fn, fract, mix, modelWorldMatrixInverse, sin, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { NOW } from '../../../../arctic-engine/sky/light.ts';
import { hazed } from '../../../../arctic-engine/picture/film.ts';
import { NOISE } from '../../../../arctic-engine/tsl/noise.ts';

const PUFFS = 6;
let made: { shape: BufferGeometry; look: MeshBasicNodeMaterial } | null = null;
function make() {
  const at = new Float32Array(PUFFS * 12), index: number[] = [];
  for (let n = 0; n < PUFFS; n++) { at.set([-1, -1, n, 1, -1, n, -1, 1, n, 1, 1, n], n * 12); index.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4 + 2, n * 4 + 1, n * 4 + 3); }
  const shape = new BufferGeometry().setAttribute('position', new BufferAttribute(at, 3)).setIndex(index), look = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const own = (name: string) => uniform(0).onObjectUpdate(((f: { object: Object3D }) => (f.object.userData as Record<string, number>)[name]!) as never) as unknown as Node<'float'>;
  const p = attribute<'vec3'>('position', 'vec3'), time = own('time'), fast = own('fast'), more = varying(vec4(0), 'v_puff') as unknown as Node<'vec4'>;
  look.positionNode = Fn(() => {
    // One long breath, in puffs that leave shortly after one another.
    const age = fract(time.mul(0.42).sub(p.z.mul(0.035))).mul(1.7).toVar(), wild = fract(sin(p.z.mul(17.3)).mul(91.7)).toVar(), size = age.mul(0.24).add(0.035);
    more.assign(vec4(p.xy, smoothstep(0, 0.06, age).mul(smoothstep(1, 0.15, age)).mul(mix(0.2, 0.06, fast)), wild));
    const middle = vec3(wild.sub(0.5).mul(age).mul(0.2), age.mul(0.05).add(age.mul(age).mul(0.12)), age.mul(0.42).sub(age.mul(fast).mul(9))), aside = modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(1, 0, 0, 0))).xyz, up = modelWorldMatrixInverse.mul(cameraWorldMatrix.mul(vec4(0, 1, 0, 0))).xyz;
    return middle.add(aside.mul(p.x.mul(size))).add(up.mul(p.y.mul(size)));
  })();
  const cloud = texture(NOISE, more.xy.mul(0.14).add(vec2(more.w, more.w.mul(3.7)))).x, soft = smoothstep(1, 0.1, more.xy.length());
  look.colorNode = vec4(hazed(vec3(0.88, 0.9, 0.92).mul(NOW.air) as Node<'vec3'>), more.z.mul(soft).mul(smoothstep(0.25, 0.75, cloud))); look.name = 'breath';
  return { shape, look };
}
/** Belongs in the root of a driver; `mouth` is a place in there. */
export function breath() {
  made ??= make(); const mesh = new Mesh(made.shape, made.look); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.userData = { time: 0, fast: 0 };
  return { mesh, update(mouth: Vector3, time: number, fast: number) { mesh.position.copy(mouth); mesh.userData.time = time; mesh.userData.fast = fast; } };
}
