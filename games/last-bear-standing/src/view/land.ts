/** The land around the sea: a fjord of the mountains of Ice Race, drawn out so some ranges are near and others far, and a glacier that comes down between two of them. */
import { Box3, BufferAttribute, BufferGeometry, Color, Group, Mesh, Sphere } from 'three';
import { abs, attribute, cameraViewMatrix, dot, float, max, mix, normalize, normalView, normalWorldGeometry, positionWorld, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { MeshStandardNodeMaterial, PhysicalLightingModel, type Node } from 'three/webgpu';
import { clouds } from '../../../../arctic-engine/ice/frozen.ts';
import { breathe } from '../../../../arctic-engine/gpu/breathe.ts';
import { iceMaterial } from '../../../../arctic-engine/ice/ice.ts';
import { hash, smooth, value } from '../../../../arctic-engine/ice/ice-shapes.ts';
import { mountains } from '../../../../arctic-engine/land/mountain.ts';
import { SUN as THERE } from '../../../../arctic-engine/picture/film.ts';
import { NOISE } from '../../../../arctic-engine/tsl/noise.ts';
import { distant, SUN, sunward } from './air.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>;
/** The land of Ice Race lies open towards its own sun, and its shadows belong to that sun. Turned by this angle all of that is right for ours. */
const TURN = Math.atan2(SUN.z, SUN.x) - Math.atan2(THERE.z, THERE.x);
/** Which way the glacier lies, half its width as an angle, and how far away its front is. */
export const GLACIER = { at: 0.06, half: 0.19, front: 395 } as const;
const apart = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** Like a bell around an angle. */
const around = (a: number, at: number, wide: number) => Math.exp(-((apart(a, at) / wide) ** 2));

/** Sunlight that other mountains hold back lies in the geometry: the shadow map only covers the arena. */
class Lit extends PhysicalLightingModel {
  override direct(data: Parameters<PhysicalLightingModel['direct']>[0], builder: Parameters<PhysicalLightingModel['direct']>[1]) {
    super.direct({ ...data, lightColor: (data.lightColor as Vec3).mul(varying(attribute<'vec4'>('light', 'vec4')).x) }, builder);
  }
}
class Rock extends MeshStandardNodeMaterial { override setupLightingModel() { return new Lit(); } }

/** Late in winter: snow on all that is not too steep, dark faces and ribs that the wind keeps bare, and blue shade. */
function rock() {
  const m = new Rock({ metalness: 0 }); m.name = 'land';
  const world = positionWorld, wn = normalize(normalWorldGeometry).toVar(), light = varying(attribute<'vec4'>('light', 'vec4')).toVar(), map = clouds();
  const side = smoothstep(0.35, 0.65, abs(wn.x).div(abs(wn.x).add(abs(wn.z)).add(1e-4))).toVar();
  const large = texture(map, world.xz.mul(0.0017)).b.toVar(), patch = texture(map, world.xz.mul(0.0125)).toVar();
  const face = (along: number, up: number, bend: Float) => { const y = world.y.mul(up).add(bend); return mix(texture(map, vec2(world.x.mul(along), y)), texture(map, vec2(world.z.mul(along).add(0.37), y)), side).toVar(); };
  // Gullies run down a face, beds of rock run along it, and broken rock is the same in all directions.
  const falls = face(0.019, 0.0046, patch.b.mul(0.05) as Float), broken = face(0.055, 0.042, large as Float), grit = face(0.21, 0.13, patch.b as Float), beds = face(0.0031, 0.031, large.mul(0.9).add(patch.b.mul(0.22)).add(falls.b.mul(0.16)) as Float);
  const kind = mix(vec3(0.05, 0.055, 0.066), vec3(0.125, 0.108, 0.096), smoothstep(0.4, 0.6, large.mul(0.6).add(beds.b.mul(0.4))));
  const stone = kind.mul(0.78).mul(falls.b.mul(0.7).add(broken.b.mul(0.8)).add(grit.b.mul(0.45)).add(beds.b.mul(0.35)).add(-0.16)).mul(light.z.mul(-1).add(1.5));
  const lies = mix(wn.y, light.w, 0.45).sub(0.66).add(light.z.sub(0.5).mul(0.62)).add(large.sub(0.5).mul(0.35)).add(falls.b.sub(0.5).mul(-0.42)).add(patch.b.sub(0.5).mul(0.2)).add(beds.b.sub(0.5).mul(0.2)).add(broken.b.sub(0.5).mul(0.24)).add(grit.b.sub(0.5).mul(0.16)).add(smoothstep(10, 120, world.y).mul(0.07)).sub(dot(wn, sunward).mul(0.03)).toVar();
  const cover = max(smoothstep(-0.03, 0.035, lies), smoothstep(-0.22, 0, lies).mul(0.13)).toVar();
  m.colorNode = mix(stone, mix(vec3(0.58, 0.7, 0.86), vec3(0.86, 0.87, 0.89), light.x.mul(smoothstep(-0.1, 0.4, dot(wn, sunward)))), cover);
  m.roughnessNode = float(0.92); m.aoNode = light.y.mul(light.y).mul(0.45).add(light.y.mul(0.55));
  // Relief finer than the grid; on a face it is along and up.
  const lean = (at: Node<'vec4'>) => at.rg.mul(2).sub(1.004), rib = lean(falls), rough = lean(broken), dune = lean(patch), fine = lean(grit), across = rib.x.mul(0.85).add(rough.x.mul(0.8)).add(fine.x.mul(0.45));
  const tilt = mix(vec3(across.mul(side.oneMinus()), rough.y.mul(0.7).add(fine.y.mul(0.4)).add(lean(beds).y.mul(0.15)), across.mul(side)), vec3(dune.x, 0, dune.y).mul(0.26), cover), v = cameraViewMatrix.mul(vec4(tilt, 0)).xyz.toVar();
  m.normalNode = normalize(normalView.sub(v.sub(normalView.mul(dot(v, normalView)))));
  return distant(m);
}

/** One ring of land. `place` gives, for the angle of a place in the world, how many times further away it lies and how many times higher it is. */
function range(from: readonly BufferGeometry[], turn: number, place: (a: number, r: number) => readonly [number, number], lit: boolean) {
  const old = from[0]!.attributes.position!.array as Float32Array, spots = new Float32Array(old.length), count = old.length / 3;
  for (let n = 0; n < count; n++) {
    const x = old[n * 3]!, z = old[n * 3 + 2]!, r = Math.hypot(x, z), a = Math.atan2(z, x) + turn, [far, high] = place(a, r), y = old[n * 3 + 1]!;
    spots[n * 3] = Math.cos(a) * r * far; spots[n * 3 + 1] = y > 0 ? y * high : y; spots[n * 3 + 2] = Math.sin(a) * r * far;
  }
  // Drawn out like this the slopes changed, so the normals are worked out anew, over all parts at once.
  const all = new BufferGeometry(), whole = new Uint32Array(from.reduce((sum, g) => sum + g.index!.count, 0)); let at = 0; for (const g of from) { whole.set(g.index!.array, at); at += g.index!.count; }
  all.setAttribute('position', new BufferAttribute(spots, 3)); all.setIndex(new BufferAttribute(whole, 1)); all.computeVertexNormals();
  let light = from[0]!.attributes.light as BufferAttribute; if (!lit) { light = light.clone(); for (let n = 0; n < count; n++) light.setX(n, 0.9); }
  return from.map((g) => {
    const part = new BufferGeometry(), box = new Box3(), index = g.index!.array, { min, max: most } = box; part.setAttribute('position', all.attributes.position!); part.setAttribute('normal', all.attributes.normal!); part.setAttribute('light', light); part.setIndex(g.index);
    for (let k = 0; k < index.length; k++) { const n = index[k]! * 3, x = spots[n]!, y = spots[n + 1]!, z = spots[n + 2]!; if (x < min.x) min.x = x; if (x > most.x) most.x = x; if (y < min.y) min.y = y; if (y > most.y) most.y = y; if (z < min.z) min.z = z; if (z > most.z) most.z = z; }
    part.boundingBox = box; part.boundingSphere = box.getBoundingSphere(new Sphere()); return part;
  });
}

/**
 * The glacier: a river of ice that comes down between the mountains, torn by crevasses where it bends over its bed, with dark bands of stone where two rivers have met,
 * and ends in a cliff in the sea. Rows run from the foot of the cliff up and then inland.
 */
function glacier() {
  const { at: way, half, front } = GLACIER, ACROSS = 260, UP = 26, BACK = 110, HIGH = 21, wide = UP + BACK, at: number[] = [], deep: number[] = [], dirt: number[] = [], index: number[] = [];
  for (let i = 0; i <= ACROSS; i++) {
    const t = (i / ACROSS) * 2 - 1, across = t * half * front, end = Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 5)), own = Math.floor(across / 5.5 + value(across * 0.21, 3, 6) * 1.6);
    // The front bulges and has bays where it broke last.
    const bay = 26 * t * t + (value(across * 0.028, 1, 2) - 0.5) * 34 + (value(across * 0.11, 1, 3) - 0.5) * 9 + hash(own, 5) * 3.2, top = HIGH * (0.55 + 0.45 * end) * (0.82 + 0.3 * value(across * 0.045, 2, 4)) - (hash(own, 7) < 0.3 ? hash(own, 8) * 5 : 0) + (hash(own, 9) - 0.5) * 2;
    for (let j = 0; j <= wide; j++) {
      const u = Math.min(1, j / UP), inland = Math.max(0, (j - UP) / BACK) ** 1.7 * 520;
      let y: number, out: number, blue = 0;
      if (inland <= 0) {
        const gap = Math.abs(value(across * 0.4 + value(u * 3, across * 0.05, 9) * 1.2, 5, 10) - 0.5) * 2, rift = smooth(0.32, 0, gap) * (0.25 + u); y = -2 + (top + 2) * u;
        out = bay + rift * 3.4 + (value(across * 0.35, y * 0.3, 11) - 0.5) * 3 + (value(across * 0.95, y * 0.7, 12) - 0.5) * 1.3 + u * 2.2 + 1.6 * smooth(3, 0.5, y); blue = Math.min(1, rift * 1.1 + smooth(5, 0, y) * 0.5) - 0.35 * smooth(0.75, 1, u);
      } else {
        out = bay + 2.2 + inland; const steep = 0.055 * inland + 15 * smooth(90, 230, inland + 60 * (value(across * 0.02, 4, 19) - 0.5)) + (18 + 34 * (value(across * 0.022, 8, 20) - 0.35)) * smooth(270, 500, inland), torn = Math.exp(-inland / 70) + 1.3 * Math.exp(-(((inland - 160) / 75) ** 2)), row = value(across * 0.035 + 7, (inland + bay * 0.6 + 14 * t * t) * 0.17, 13), split = smooth(0.42, 0.22, row) * torn;
        y = top + steep + (1 - t * t) * 3 * smooth(0, 160, inland) - 34 * smooth(0.72, 1, Math.abs(t)) + (value(across * 0.03, inland * 0.02, 14) - 0.5) * 6 * smooth(0, 60, inland) - split * 4.6 + (value(across * 0.3, inland * 0.3, 15) - 0.5) * 3.8 * torn + (value(across * 0.11, inland * 0.09, 16) - 0.5) * 5 * smooth(5, 60, inland); blue = split * 1.1 - 0.45;
      }
      const r = front + out, a = way + (across / front) * (1 + inland * 0.0007) + 0.09 * smooth(120, 520, inland); at.push(Math.cos(a) * r, y, Math.sin(a) * r); deep.push(blue);
      const line = (where: number, w: number) => Math.exp(-(((t - where - (value(inland * 0.02, 3, 17) - 0.5) * 0.05) / w) ** 2)); dirt.push(Math.min(0.85, (line(0.24, 0.028) * 0.9 + line(-0.42, 0.02) * 0.7 + smooth(0.86, 1, Math.abs(t))) * (0.35 + 0.65 * smooth(0, 40, inland)) * (0.5 + value(across * 0.5, inland * 0.2, 18))));
      if (i < ACROSS && j < wide) { const p = i * (wide + 1) + j, q = p + wide + 1; index.push(p, q, p + 1, p + 1, q, q + 1); }
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('deep', new BufferAttribute(new Float32Array(deep), 1)); g.setAttribute('dirt', new BufferAttribute(new Float32Array(dirt), 1)); g.setIndex(index); g.computeVertexNormals();
  const m = distant(iceMaterial(NOISE, { light: 0xd3e8ef, deep: 0x4386a8, glow: 0.05, snow: 0.95, geology: 'glacier', scale: 0.4 })), stones = new Color(0x4a4744); m.colorNode = mix(m.colorNode as Vec3, vec3(stones.r, stones.g, stones.b), varying(attribute<'float'>('dirt', 'float')));
  return new Mesh(g, m);
}

export async function land() {
  const root = new Group(), made = mountains().children.map((o) => (o as Mesh).geometry); await breathe(); const m = rock(); root.name = 'land';
  const show = (list: BufferGeometry[]) => { for (const g of list) root.add(new Mesh(g, m)); };
  // The near ranges. Beside the glacier they make room for it; elsewhere an arm of the fjord runs on, with its mountains further off.
  show(range(made, TURN, (a, r) => {
    const far = 1.26 + 0.75 * around(a, -2.3, 0.42) + 0.3 * around(a, 1.35, 0.3) - 0.06 * around(a, -0.75, 0.4), room = smooth(GLACIER.half * 0.62, GLACIER.half * 1.25, Math.abs(apart(a, GLACIER.at + 0.09 * smooth(420, 650, r))));
    return [far, (0.92 + 0.42 * around(a, -0.6, 0.35) - 0.12 * around(a, 1.35, 0.3) + 0.25 * around(a, -2.3, 0.42)) * (0.02 + 0.98 * room)];
  }, true)); await breathe();
  // Behind them, and across the open water under the sun, a second range that is little more than a shape in the air.
  show(range(made, TURN + 2.45, (a) => [2.05 + 0.15 * Math.sin(a * 3), 0.95 - 0.35 * around(a, Math.atan2(SUN.z, SUN.x), 0.8)], false)); await breathe();
  root.add(glacier()); return root;
}
