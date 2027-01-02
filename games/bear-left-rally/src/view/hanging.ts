/** A bridge that hangs on two cables between two towers of concrete, as the Hardanger Bridge does: a flat box of steel, and a thin rope every ten metres. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, TubeGeometry, Vector3, type Material } from 'three';
import type { Stage } from '../sim/stage.ts';

/** Metres from the middle of the road to a cable, and how high the cable is over the road in the middle; where the towers stand, as a share of the bridge, and how high they rise over the road for each metre between them. */
const SIDE = 5.5, LOW = 2.6, FOOT = 0.115, RISE = 0.115;
type Outline = (s: number) => readonly (readonly [side: number, up: number])[];

export function hangs(stage: Stage, a: number, b: number, along: (outline: Outline, every: number) => BufferGeometry, root: Group) {
  const { road, level, bed } = stage, long = b - a, ta = a + long * FOOT, tb = b - long * FOOT, high = LOW + (tb - ta) * RISE, middle = (a + b) / 2;
  const steel = new MeshStandardMaterial({ color: 0x9fa9ae, roughness: 0.5, metalness: 0.35 }), concrete = new MeshStandardMaterial({ color: 0xa5a6a3, roughness: 0.85 }), rope = new MeshStandardMaterial({ color: 0xc6ccd0, roughness: 0.5, metalness: 0.3 }), red = new MeshStandardMaterial({ color: 0x300000, emissive: 0xff1408, emissiveIntensity: 5 });
  const show = (g: BufferGeometry, m: Material) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = true; root.add(o); return o; }, at = (s: number, side: number, y: number) => { const p = road.pointAt(s, side); return new Vector3(p.x, y, p.z); };
  // The box under the road, with sharp noses on both sides against the wind.
  show(along(() => [[-4.5, -0.07], [4.5, -0.07], [SIDE + 1, -0.95], [3.1, -2.5], [-3.1, -2.5], [-SIDE - 1, -0.95]], 6), steel);
  /** Height of a cable over the sea. */
  const cable = (s: number) => { if (s >= ta && s <= tb) { const u = (s - middle) / (tb - middle); return level(middle) + LOW + (level(ta) + high - level(middle) - LOW) * u * u; } const u = s < ta ? (s - a) / (ta - a) : (b - s) / (b - tb), end = s < ta ? a : b, top = s < ta ? ta : tb; return (level(end) - 0.6) * (1 - u) + (level(top) + high) * u - 1.6 * u * (1 - u); };
  const ropes: Matrix4[] = []; for (const way of [-1, 1]) {
    for (const [from, to, many] of [[a, ta, 12], [ta, tb, 60], [tb, b, 12]] as const) show(new TubeGeometry(new CatmullRomCurve3(Array.from({ length: many + 1 }, (_, n) => { const s = from + ((to - from) * n) / many; return at(s, way * SIDE, cable(s)); })), many * 2, 0.24, 8), rope);
    for (let s = Math.ceil((ta + 6) / 10) * 10; s < tb - 5; s += 10) { const foot = level(s) - 0.7, tall = cable(s) - foot, p = at(s, way * SIDE, foot); ropes.push(new Matrix4().compose(p, new Quaternion(), new Vector3(1, tall, 1))); }
  }
  const thin = new InstancedMesh(new CylinderGeometry(0.05, 0.05, 1, 5).translate(0, 0.5, 0), rope, ropes.length); ropes.forEach((m, n) => thin.setMatrixAt(n, m)); thin.castShadow = true; thin.computeBoundingSphere(); root.add(thin);
  // The towers: two legs that lean towards each other, a beam under the road and two over it.
  for (const s of [ta, tb]) {
    const q = road.pointAt(s), y = level(s), foot = Math.min(...[-8, 8].map((side) => { const p = road.pointAt(s, side); return bed.height(p.x, p.z); })) - 3, top = y + high + 1.4, tower = new Group(); tower.position.set(q.x, 0, q.z); tower.rotation.y = Math.atan2(q.tx, q.tz); root.add(tower);
    const put = (g: BufferGeometry, m: Material = concrete) => { const o = new Mesh(g, m); o.castShadow = o.receiveShadow = true; tower.add(o); }, lean = (h: number) => 5.6 + 3.2 * ((top - h) / (top - foot)) ** 1.2;
    for (const way of [-1, 1]) { put(leg(foot, top, (h) => way * lean(h), (h) => 1.15 + 0.75 * ((top - h) / (top - foot)), (h) => 1.5 + 1.1 * ((top - h) / (top - foot)))); put(new SphereGeometry(0.32, 12, 8).translate(way * 5.6, top + 0.3, 0), red); }
    for (const [h, tall] of [[y - 4.6, 2.6], [y + high * 0.56, 2.2], [top - 2.6, 2.6]] as const) put(new BoxGeometry(lean(h) * 2, tall, 1.9).translate(0, h, 0));
  }
}
/** A leg from `foot` to `top`, with its middle, half its width and half its depth at each height. */
function leg(foot: number, top: number, middle: (h: number) => number, wide: (h: number) => number, deep: (h: number) => number): BufferGeometry {
  const MANY = 10, at: number[] = []; const ring = (n: number) => { const h = foot + ((top - foot) * n) / MANY, m = middle(h), w = wide(h), d = deep(h); return [[m - w, h, -d], [m + w, h, -d], [m + w, h, d], [m - w, h, d]] as const; };
  for (let n = 0; n < MANY; n++) { const p = ring(n), q = ring(n + 1); for (let k = 0; k < 4; k++) { const l = (k + 1) % 4; at.push(...p[k]!, ...q[k]!, ...q[l]!, ...p[k]!, ...q[l]!, ...p[l]!); } }
  const [e, f, g, i] = ring(MANY); at.push(...e!, ...i!, ...g!, ...e!, ...g!, ...f!); const o = new BufferGeometry(); o.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); o.computeVertexNormals(); return o;
}
