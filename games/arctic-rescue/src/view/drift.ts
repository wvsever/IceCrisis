/**
 * The sea around the pack ice: brash that the swell has ground off its edge, and further out growlers and pieces of old ridges. For the eye only, and
 * made so that nobody takes it for ice that carries a bear: brash is less than a metre across and lies almost awash, and what is larger stands on edge
 * or is round, further away than any bear jumps.
 */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { attribute, color, float, mix, positionLocal, positionWorld, sin, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE } from '../../../ice-race/src/view/noise.ts';
import { clouds, frozen, SUNWARD } from '../../../ice-race/src/view/frozen.ts';
import { chunk, plate, remnant, smooth, value } from '../../../ice-race/src/view/ice-shapes.ts';
import { slab } from '../../../common/view/hummock.ts';
import { seaTime, swell } from '../../../common/view/swell.ts';
import { rimMaterial } from '../../../common/view/water.ts';
import { SWAY } from '../sim/map.ts';

/** Metres of open water between brash and the ice of the rules, whichever way that sways, and the distance from which larger pieces lie. */
const CLEAR = SWAY + 0.12, FAR = 12.5, REACH = 30, CELL = 58;

/** Ice that goes up and down with the sea under each point of it, so it also tilts. `positionLocal` is a place in the world: the instances have been put in already and the meshes stand at the origin. */
function afloat(deep: number, light: number, snow: number, glacier: boolean) {
  const m = new MeshStandardNodeMaterial({ metalness: 0 }), p = positionLocal, bob = sin(seaTime.mul(1.35).add(p.x.mul(0.9)).add(p.z.mul(1.3))).mul(0.014);
  Object.assign(m, frozen({ snow: float(snow), glow: float(0.06), rough: float(0.22), scale: float(1), deep: color(new Color(deep)), light: color(new Color(light)) } as unknown as Parameters<typeof frozen>[0], glacier, false));
  m.positionNode = p.add(vec3(0, (swell(p.x as Node<'float'>, p.z as Node<'float'>).x as Node<'float'>).add(bob), 0)); m.shadowSide = DoubleSide; return m;
}

/** Crumbs of ice on the water, in the attribute `thick` as much of them as gather there. */
function slush() {
  const m = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.75, transparent: true, depthWrite: false }), p = positionLocal, q = positionWorld.xz, thick = attribute<'float'>('thick', 'float');
  // Each size of crumbs is turned another way, so the picture that they come from does not show its rows.
  const read = (by: number, a: number) => texture(clouds(), vec2(q.x.mul(Math.cos(a)).sub(q.y.mul(Math.sin(a))), q.x.mul(Math.sin(a)).add(q.y.mul(Math.cos(a)))).mul(by)).z, crumbs = read(1.13, 0.5).mul(0.4).add(read(0.31, 1.3).mul(0.3)).add(read(3.7, 2.2).mul(0.3)), lies = smoothstep(0.6, 0.39, thick.mul(0.34).add(crumbs).sub(0.17).oneMinus());
  m.positionNode = p.add(vec3(0, swell(p.x as Node<'float'>, p.z as Node<'float'>).x as Node<'float'>, 0));
  m.colorNode = vec4(mix(vec3(0.2, 0.42, 0.5), vec3(0.62, 0.74, 0.8), smoothstep(0.45, 0.62, crumbs)), lies.mul(smoothstep(0, 0.35, thick)).mul(0.55)); return m;
}

/** `width` and `length` are those of the pack ice, which lies between x = -width / 2 and width / 2 from the shore at z = 0 on. */
export function driftIce({ width, length }: { width: number; length: number }, sun: Vector3): Group {
  SUNWARD.value.copy(sun).normalize(); const root = new Group(); let seed = 5077; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, half = width / 2, coast = half + 25;
  /** How far a place is from the pack ice and the shore. */
  const off = (x: number, z: number) => Math.min(Math.hypot(Math.max(0, Math.abs(x) - half), Math.max(0, z - length, -z)), Math.hypot(Math.max(0, Math.abs(x) - coast), Math.max(0, z, -34 - z)));
  /** A place at a distance from the edge: `t` runs along the edge from the shore, around the far end, and back. At both corners it goes around in a bow. */
  const BOW = 24, all = (length + BOW) * 2 + width, bow = (a: number, d: number): [number, number] => [half + Math.cos(a) * d, length + Math.sin(a) * d];
  const beside = (t: number, d: number): [number, number] => { if (t > all / 2) { const [x, z] = beside(all - t, d); return [-x, z]; } return t < length ? [half + d, t] : t < length + BOW ? bow(((t - length) / BOW) * 1.5708, d) : [half - (t - length - BOW), length + d]; };
  /** How much loose ice gathers at a place, 0 to 1: in bays along the edge and in tongues that the wind draws out, never as a border of even width. */
  const lies = (t: number, d: number, x: number, z: number) => { const thin = d / REACH; return smooth(0.16 + thin * 0.62, 0.42 + thin * 0.78, value(t * 0.045, 3) * 0.55 + value(x * 0.17 + 40, z * 0.17 + 40, 5) * 0.55); };
  const cells = new Map<string, Matrix4[]>(), at = new Vector3(), turn = new Quaternion(), tip = new Quaternion(), size = new Vector3(), up = new Vector3(0, 1, 0), way = new Vector3();
  const cellOf = (x: number, z: number) => z > length - 20 ? `end ${x < 0}` : `${x < 0} ${Math.floor(z / CELL)}`;
  const put = (kind: number, x: number, z: number, wide: number, thick: number, y: number, tilt: number) => {
    turn.setFromAxisAngle(up, random() * 6.283); const a = random() * 6.283; tip.setFromAxisAngle(way.set(Math.cos(a), 0, Math.sin(a)), tilt); const key = `${kind} ${cellOf(x, z)}`; let list = cells.get(key); if (!list) cells.set(key, list = []);
    list.push(new Matrix4().compose(at.set(x, y, z), tip.clone().multiply(turn), size.set(wide, thick, wide * (0.6 + 0.4 * random()))));
  };
  const taken = new Map<number, number[]>();
  /** One piece of brash of at most `wide` metres, unless it would come too near to the ice or lie on another one. */
  const brash = (x: number, z: number, wide: number) => {
    if (off(x, z) < wide * 0.55 + CLEAR) return; const i = Math.floor(x), j = Math.floor(z);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const near = taken.get((i + a) * 4096 + j + b); if (near) for (let n = 0; n < near.length; n += 3) if ((near[n]! - x) ** 2 + (near[n + 1]! - z) ** 2 < ((near[n + 2]! + wide) * 0.43) ** 2) return; }
    const own = i * 4096 + j, list = taken.get(own); if (list) list.push(x, z, wide); else taken.set(own, [x, z, wide]);
    if (random() < 0.8) put(0, x, z, wide * 0.9, 0.07 + wide * 0.11, 0.005 + wide * 0.02, (random() - 0.5) * 0.24); else put(1, x, z, wide * 0.7, wide * 0.36, 0.01, (random() - 0.5) * 1.2);
  };

  // Larger ice first, as brash gathers around it.
  const lumps: { x: number; z: number; r: number }[] = [], heaps = new Map<string, BufferGeometry[]>(), edge: number[] = [], rim: number[] = [], ring: number[] = [];
  const heap = (kind: string, x: number, z: number, g: BufferGeometry) => { const key = `${kind} ${cellOf(x, z)}`; let list = heaps.get(key); if (!list) heaps.set(key, list = []); list.push(g); };
  const growlers = [2, 5].map((n) => remnant(n, n === 5, 3)), slabs = [11, 12, 13, 14].map(slab);
  for (let t = 9; t < all - 9; t += 7 + random() * 17) {
    const d = FAR + 3.5 + random() ** 1.6 * 30, [x, z] = beside(t, d), ridge = random() < 0.55, r = ridge ? 1.4 + random() * 1.1 : 0.8 + random() * 1.5; if (off(x, z) < FAR + r * 1.3 || lumps.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 3)) continue;
    lumps.push({ x, z, r });
    if (!ridge) heap('growler', x, z, growlers[Math.floor(random() * 2)]!.clone().applyMatrix4(new Matrix4().compose(at.set(x, -0.1, z), turn.setFromAxisAngle(up, random() * 6.3), size.set(r * 1.9, r * (0.9 + random() * 0.7), r * 1.6))));
    else {
      // Two or three slabs that froze together on edge.
      const a = random() * 6.3, many = 2 + Math.floor(random() * 2);
      for (let n = 0; n < many; n++) { const b = a + (random() - 0.5) * 0.9, tilt = 0.85 + random() * 0.5, high = r * (1.5 + random() * 0.6) * (n ? 0.75 : 1), o = (n - (many - 1) / 2) * 0.75;
        turn.setFromUnitVectors(up, way.set(Math.cos(b) * Math.sin(tilt), Math.cos(tilt), Math.sin(b) * Math.sin(tilt))).multiply(tip.setFromAxisAngle(up, random() * 6.3));
        heap('slab', x, z, slabs[Math.floor(random() * 4)]!.clone().applyMatrix4(new Matrix4().compose(at.set(x + Math.cos(a) * o, high * 0.16, z + Math.sin(a) * o), turn, size.set(high, 0.35 + random() * 0.3, high * (0.7 + random() * 0.3))))); }
    }
    // The ice below shines through the water around it.
    const from = edge.length / 3, N = 18; for (const [out, v] of [[0.7, 1], [1.1, 0.62], [1.7, 0]] as const) for (let k = 0; k < N; k++) { const a = (k / N) * 6.2832, l = r * out * (0.85 + 0.3 * value(Math.cos(a) * 1.4 + x, Math.sin(a) * 1.4 + z)); edge.push(x + Math.cos(a) * l, 0.03, z + Math.sin(a) * l); rim.push(v); }
    for (let k = 0; k < N * 2; k++) { const a = from + k, b = from + Math.floor(k / N) * N + ((k + 1) % N); ring.push(a, b, a + N, b, b + N, a + N); }
    for (let n = 0; n < 14; n++) { const a = random() * 6.3, l = r * 0.9 + random() ** 1.7 * 3.5; if (off(x + Math.cos(a) * l, z + Math.sin(a) * l) > 5) brash(x + Math.cos(a) * l, z + Math.sin(a) * l, 0.15 + 0.6 * random() ** 2); }
  }
  // Between the pieces the sea is full of crumbs and slush, too thin to be anything but water. The same net says how thick the brash lies.
  const film = new BufferGeometry(), OUT = [0.2, 1.2, 2.4, 4, 6, 8.5, 12, 17, 23, REACH + 1], many = OUT.length, along = Math.round(all / 1.6), place: number[] = [], thick: number[] = [], net: number[] = [];
  for (let i = 0; i <= along; i++) for (const [j, d] of OUT.entries()) { const t = (i / along) * all, [x, z] = beside(t, d); place.push(x, 0.012, z); thick.push(lies(t, d, x, z)); if (i < along && j) { const a = i * many + j - 1, b = a + many; net.push(a, b, a + 1, a + 1, b, b + 1); } }
  for (let n = 0; n < 52000; n++) {
    const u = random() * along, i = Math.floor(u), d = CLEAR + random() ** 2.6 * REACH; let j = 0; while (OUT[j + 1]! < d) j++; const a = i * many + j, e = (d - OUT[j]!) / (OUT[j + 1]! - OUT[j]!), side = (n: number) => thick[n]! * (1 - e) + thick[n + 1]! * e;
    if (random() < side(a) * (1 - u + i) + side(a + many) * (u - i)) { const [x, z] = beside((u / along) * all, d); brash(x, z, 0.12 + 0.82 * random() ** 2.3); }
  }
  // Slush fades out sooner than brash, and before it comes to the shore. Right beside the ice the sea washes it away.
  thick.forEach((v, n) => { const t = (Math.floor(n / many) / along) * all; thick[n] = n % many ? v * smooth(16, 5, OUT[n % many]!) * Math.min(1, t / 6, (all - t) / 6) : 0; });
  // A little of it lies along the shore as well.
  for (let n = 0; n < 700; n++) brash((n % 2 ? 1 : -1) * (half + 1 + random() * 26), CLEAR + random() ** 2 * 9, 0.12 + 0.75 * random() ** 2.2);

  film.setAttribute('position', new BufferAttribute(new Float32Array(place), 3)); film.setAttribute('normal', new BufferAttribute(new Float32Array(place.map((_, n) => (n % 3 === 1 ? 1 : 0))), 3)); film.setAttribute('thick', new BufferAttribute(new Float32Array(thick), 1)); film.setIndex(net);
  const mush = new Mesh(film, slush()); mush.receiveShadow = true; root.add(mush);

  const ice = afloat(0x3f8fb0, 0xc3e2ea, 0.95, false), berg = afloat(0x2f7fa6, 0xb9deea, 0.95, true), show = (o: Mesh) => { o.castShadow = o.receiveShadow = true; root.add(o); };
  const bits = [plate(4, 7, 1, true), chunk(5, 1)];
  for (const [key, list] of cells) { const o = new InstancedMesh(bits[Number(key[0])]!, ice, list.length); list.forEach((m, n) => o.setMatrixAt(n, m)); o.computeBoundingSphere(); show(o); }
  for (const [key, list] of heaps) show(new Mesh(mergeGeometries(list)!, key.startsWith('g') ? berg : ice));
  const glow = new BufferGeometry(); glow.setAttribute('position', new BufferAttribute(new Float32Array(edge), 3)); glow.setAttribute('rim', new BufferAttribute(new Float32Array(rim), 1)); glow.setIndex(ring); const around = new Mesh(glow, rimMaterial(NOISE)); around.renderOrder = 1; root.add(around);
  root.name = 'drift ice'; return root;
}
