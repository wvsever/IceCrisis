import { AdditiveBlending, Box3, BufferAttribute, BufferGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, PlaneGeometry, Quaternion, Sphere, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NodeMaterial } from 'three/webgpu';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { SHARE } from './light-shade';
import { wound, type Paint } from './ship-outside-paint';
import { CLOCK, POWER } from './ship-outside-shaders';
import { Solid } from './solid';
import type { Stage } from './stage';
import { abs, attribute, cameraPosition, cameraProjectionMatrix, cos as cosine, Discard, dot, exp, float, Fn, fract, If, length, max as most, min as least, mix, modelViewMatrix, normalize, normalWorldGeometry, positionGeometry, positionView, positionWorld, pow, select, sin as sine, smoothstep, texture, uniform, uv, varyingProperty, vec2, vec3, vec4 } from './tsl';

const { sin, cos, max, min, random } = Math;

/** Everything on the ship that the wind moves: steam, exhaust, driven snow, cloth, hanging lamps and a hook. */
export function life(stage: Stage, paint: Paint) {
  const wind = { gust: 0, run: 0 }; plumes(stage, wind); cloths(stage, wind); hanging(stage, paint, wind);
  stage.each(({ seconds }) => { const g = max(0, stage.game.blowing()); wind.gust += (g - wind.gust) * (1 - Math.exp(-seconds * (g > wind.gust ? 5 : 1.4))); wind.run += seconds * (1 + wind.gust * 2.4); });
}
type Wind = { gust: number; run: number };

/** Soft clouds that need no work from the processor: each knows its source and lives on the clock. */
function plumes(stage: Stage, wind: Wind) {
  const at: number[] = [], move: number[] = [], look: number[] = [], life0: number[] = [], tint: number[] = [];
  /** `kind` 0: runs on the ship's power, 1: only in gusts, 2: always. */
  const add = (n: number, kind: number, p: () => V3, v: () => V3, size: [number, number], seconds: number, alpha: number, color: V3) => { for (let k = 0; k < n; k++) { at.push(...p()); move.push(...v()); look.push(size[0] * (0.7 + random() * 0.6), size[1] * (0.7 + random() * 0.6), alpha); life0.push(seconds * (0.8 + random() * 0.4), random(), kind, random()); tint.push(...color); } };
  const near = (p: V3, r: number) => (): V3 => [p[0] + (random() - 0.5) * r, p[1], p[2] + (random() - 0.5) * r], up = (y: number, x = 0) => (): V3 => [x + (random() - 0.5) * 0.3, y * (0.8 + random() * 0.4), (random() - 0.5) * 0.3];
  // Funnel: hot, dark at first, then a long pale trail over the starboard side.
  for (const [x, z] of [[-0.6, 62.95], [0.6, 62.95], [-0.55, 64.35], [0.5, 64.35]] as const) add(46, 0, near([x, 28.1, z], 0.3), up(3.2), [0.5, 5.5], 7, 0.2, [0.2, 0.2, 0.21]);
  add(34, 0, near([0, 28.4, 65.5], 0.2), up(2.4), [0.3, 3.4], 4.4, 0.24, [0.5, 0.53, 0.56]);
  // Warm air from the ship freezes as soon as it meets the night.
  for (const p of [[-5, 22.2, 64.4], [5.2, 22.2, 63.4], [5.2, 21.9, 65.2], [-5.4, 22.4, 66.4], [4.5, 21.8, 48.9], [-4.4, 21.8, 48.8]] as V3[]) add(20, 0, near(p, 0.3), up(1.3), [0.25, 1.7], 2.8, 0.2, [0.5, 0.55, 0.6]);
  for (const s of [-1, 1]) for (const z of [58.6, 61, 63.4, 65.8]) add(12, 0, near([s * 3.55, 22, z], 0.5), up(0.5, s * 0.9), [0.3, 1.6], 2.6, 0.15, [0.5, 0.55, 0.6]);
  for (const [p, x, z] of [[[-5.6, 11.4, 45.85], 0, -0.7], [[7.15, 19.2, 66.8], 0.9, 0], [[-7.15, 19.2, 66.8], -0.9, 0]] as [V3, number, number][]) add(16, 0, near(p, 0.6), () => [x + (random() - 0.5) * 0.2, 0.5, z + (random() - 0.5) * 0.2], [0.2, 1.4], 2.4, 0.16, [0.52, 0.57, 0.62]);
  // Cooling water smokes where it leaves her side.
  for (const s of [-1, 1]) for (const z of [28, 47]) add(12, 0, near([s * 9.2, 3.8, z], 0.2), () => [s * 0.3, 0.25 + random() * 0.3, (random() - 0.5) * 0.4], [0.2, 1.5], 3, 0.14, [0.42, 0.48, 0.54]);
  // Snow off every edge, and along the deck in low streams.
  const edge = (a: V3, b: V3, n: number, size: [number, number] = [0.12, 1.1], alpha = 0.3) => add(n, 1, () => { const t = random(); return [a[0] + (b[0] - a[0]) * t, a[1] + 0.05, a[2] + (b[2] - a[2]) * t]; }, () => [4.5 + random() * 3, 0.5 - random() * 1.6, (random() - 0.5) * 1.4], size, 1.1, alpha * 0.8, [0.6, 0.67, 0.75]);
  edge([7.6, 21, 46], [7.6, 21, 70], 90); edge([-7.6, 21, 45.4], [7.6, 21, 45.4], 50); edge([3.5, 23.4, 57], [3.5, 23.4, 68], 30); edge([1.2, 27, 9], [1.2, 27, 47], 70); edge([4.02, 17, 42.5], [4.02, 17, 46], 26); edge([2.55, 14.8, 3.5], [2.55, 14.8, 8.5], 30);
  for (const [x, z0, z1] of [[-5.4, 15, 21], [8, 26, 32], [3.5, 16.5, 19.5], [-5.4, 25, 31], [-1, 39.2, 42.2]] as const) edge([x, 11.6, z0], [x, 11.6, z1], 26);
  edge([9, 9, -4], [9, 9, 75], 110, [0.15, 1.6], 0.26);
  add(170, 1, () => [-9 + random() * 15, 9.08 + random() * 0.15, -6 + random() * 52], () => [6 + random() * 4, random() * 0.25, (random() - 0.5) * 0.8], [0.3, 1.4], 0.9, 0.12, [0.62, 0.69, 0.77]);
  const square = new PlaneGeometry(1, 1), g = new InstancedBufferGeometry(); g.index = square.index; g.setAttribute('position', square.attributes.position!); g.instanceCount = at.length / 3;
  for (const [name, list, size] of [['start', at, 3], ['going', move, 3], ['looks', look, 3], ['span', life0, 4], ['tint', tint, 3]] as const) g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(list), size));
  const gust = uniform(0), map = texture(stage.noise, vec2(0)), color = varyingProperty('vec4', 'vCloud'), turn = varyingProperty('vec3', 'vTurn'), soft = varyingProperty('float', 'vSoft'), m = new NodeMaterial();
  Object.assign(m, { name: 'ship steam', transparent: true, depthWrite: false, fog: false, lights: false });
  m.vertexNode = Fn(() => {
    const start = attribute('start', 'vec3'), going = attribute('going', 'vec3'), looks = attribute('looks', 'vec3'), span = attribute('span', 'vec4'), driven = span.z.equal(1).toVar(), ship = span.z.equal(0).toVar();
    const turns = CLOCK.div(span.x).add(span.y), age = fract(turns).toVar(), s = age.mul(span.x).toVar(), w = vec3(gust.mul(4).add(1.7), 0, 0.35);
    const p = start.add(going.mul(exp(s.mul(-1.1)).oneMinus()).div(1.1)).add(select(driven, vec3(0, s.mul(s).mul(-0.9), 0), w.mul(s.sub(exp(s.mul(-0.9)).oneMinus().div(0.9))))).toVar();
    p.addAssign(vec3(sine(s.mul(1.7).add(span.w.mul(40))), cosine(s.mul(1.3).add(span.w.mul(20))).mul(0.6), sine(s.mul(1.1).add(span.w.mul(60)))).mul(age).mul(looks.y).mul(0.16));
    // Driven snow slides on over the deck, and falls past her side.
    If(driven, () => { p.y.assign(most(p.y, select(start.y.greaterThan(9.5).or(start.x.greaterThan(8.9)), -99, 9.06))); });
    const k = select(ship, POWER, select(driven, gust.mul(gust), 1)).toVar(), q = modelViewMatrix.mul(vec4(p, 1)).toVar(), away = q.z.negate().toVar(), ground = select(driven, 1, smoothstep(0, 0.06, age));
    color.assign(vec4(attribute('tint', 'vec3').add(select(ship.and(start.y.greaterThan(27)), vec3(0.1, 0.11, 0.12).mul(smoothstep(0.05, 0.4, age)), vec3(0))), looks.z.mul(k).mul(ground).mul(pow(age.oneMinus(), 1.4)).mul(smoothstep(0.3, 2.5, away))));
    turn.assign(vec3(span.w.mul(6.3).add(age.mul(span.w.sub(0.5)).mul(2)), fract(span.w.mul(17)), fract(span.w.mul(31)))); soft.assign(select(driven, 0.35, 1));
    // Never more than 900 points of the picture wide.
    const size = select(k.lessThan(0.01), 0, least(mix(looks.x, looks.y, pow(age, 0.7)), away.mul(1800).div(SHARE.size.y.mul(cameraProjectionMatrix.element(1).y))));
    q.xy.addAssign(positionGeometry.xy.mul(size)); return cameraProjectionMatrix.mul(q);
  })();
  m.fragmentNode = Fn(() => {
    const p = positionGeometry.xy.mul(vec2(1, -1)).toVar(), r = length(p).mul(2).toVar(), c = cosine(turn.x).toVar(), e = sine(turn.x).toVar(), u = vec2(p.x.mul(c).sub(p.y.mul(e)), p.x.mul(e).add(p.y.mul(c))).toVar();
    const n = map.sample(u.mul(0.24).add(turn.yz)).r.mul(0.7).add(map.sample(u.mul(0.8).add(turn.zy)).r.mul(0.3)).toVar(), a = smoothstep(0.1, 1, r.add(float(0.55).sub(n).mul(1.9).mul(soft))).oneMinus().mul(smoothstep(0.7, 1, r).oneMinus()).mul(color.a).toVar();
    Discard(a.lessThan(0.003)); return vec4(color.rgb.mul(n.mul(0.5).add(0.75)), a);
  })();
  const cloud = new Mesh(g, m); cloud.frustumCulled = false; cloud.userData.outside = true; cloud.renderOrder = 3; stage.scene.add(cloud); stage.each(() => { gust.value = wind.gust; });
}

/** What `computeVertexNormals` of three.js does, several times quicker: this runs for every picture. */
function smoothed(g: BufferGeometry) {
  const p = g.attributes.position!.array as Float32Array, index = g.index!.array; if (!g.attributes.normal) g.setAttribute('normal', new BufferAttribute(new Float32Array(p.length), 3)); const normal = g.attributes.normal!, n = normal.array as Float32Array; n.fill(0);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3, b = index[t + 1]! * 3, c = index[t + 2]! * 3, ux = p[c]! - p[b]!, uy = p[c + 1]! - p[b + 1]!, uz = p[c + 2]! - p[b + 2]!, vx = p[a]! - p[b]!, vy = p[a + 1]! - p[b + 1]!, vz = p[a + 2]! - p[b + 2]!, x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a]! += x; n[a + 1]! += y; n[a + 2]! += z; n[b]! += x; n[b + 1]! += y; n[b + 2]! += z; n[c]! += x; n[c + 1]! += y; n[c + 2]! += z;
  }
  for (let k = 0; k < n.length; k += 3) { const l = Math.sqrt(n[k]! ** 2 + n[k + 1]! ** 2 + n[k + 2]! ** 2) || 1; n[k]! /= l; n[k + 1]! /= l; n[k + 2]! /= l; } normal.needsUpdate = true;
}
/** A sheet of cloth that flaps. `at` gives the place of a point at rest and how freely it moves, 0 where it is tied. */
function sheet(stage: Stage, m: Solid, nu: number, nv: number, at: (u: number, v: number) => { p: V3; free: number }, blow: (u: number, v: number, t: number, g: number) => V3, wind: Wind) {
  const g = new BufferGeometry(), rest: { p: V3; free: number; u: number; v: number }[] = [], uv: number[] = [], index: number[] = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = i / nu, v = j / nv; rest.push({ ...at(u, v), u, v }); uv.push(u, v); if (i < nu && j < nv) { const a = i * (nv + 1) + j; index.push(a, a + nv + 1, a + 1, a + 1, a + nv + 1, a + nv + 2); } }
  const p = new BufferAttribute(new Float32Array(rest.length * 3), 3); g.setAttribute('position', p); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(index);
  const mesh = new Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.outside = mesh.userData.alive = true; stage.scene.add(mesh);
  const draw = () => { rest.forEach((r, n) => { const d = r.free > 0 ? blow(r.u, r.v, wind.run, wind.gust) : [0, 0, 0]; p.setXYZ(n, r.p[0] + d[0]! * r.free, r.p[1] + d[1]! * r.free, r.p[2] + d[2]! * r.free); }); p.needsUpdate = true; smoothed(g); }; draw();
  // No wind takes it further than this.
  g.boundingBox = new Box3().setFromPoints(rest.map((r) => new Vector3(...r.p))).expandByScalar(3); g.boundingSphere = g.boundingBox!.getBoundingSphere(new Sphere());
  const mid = new Vector3(...rest[Math.floor(rest.length / 2)]!.p); let seen = false; mesh.onBeforeRender = () => { seen = true; }; stage.each(({ eye }) => { if (seen && eye.distanceTo(mid) < 60) draw(); seen = false; });
}

function cloths(stage: Stage, wind: Wind) {
  const cloth = (w: number, h: number, paintIt: (x: CanvasRenderingContext2D) => void, holes = 0) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!; let seed = 11; const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647; paintIt(x);
    // Weave, dirt, and a frayed edge.
    for (let n = 0; n < h; n += 2) { x.fillStyle = `rgba(0,0,0,${0.05 + luck() * 0.08})`; x.fillRect(0, n, w, 1); } for (let n = 0; n < 60; n++) { const r = 10 + luck() * 60, px = luck() * w, py = luck() * h, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(${luck() < 0.5 ? '20,16,12' : '190,200,205'},.16)`); g.addColorStop(1, 'rgba(60,60,60,0)'); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); }
    x.globalCompositeOperation = 'destination-out'; if (holes) { for (let n = 0; n < h; n += 3) { const d = holes * (0.2 + luck() ** 3); x.fillRect(w - d, n, d, 3); } for (let n = 0; n < 7; n++) { x.beginPath(); x.ellipse(w * (0.5 + luck() * 0.5), luck() * h, 2 + luck() * 6, 1 + luck() * 3, 0, 0, 7); x.fill(); } }
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return new Solid({ name: 'ship cloth', map: t, side: DoubleSide, roughness: 0.92, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.05 });
  };
  // The company's flag on the signal halyard: frayed, stiff with frost.
  const flag = cloth(512, 320, (x) => { x.fillStyle = '#6e2018'; x.fillRect(0, 0, 512, 320); x.fillStyle = '#c9c4b6'; x.fillRect(0, 128, 512, 64); x.beginPath(); x.arc(205, 160, 92, 0, 7); x.fill(); x.strokeStyle = '#6e2018'; x.lineWidth = 17; for (const y of [128, 160, 192]) { x.beginPath(); for (let k = 0; k <= 20; k++) x.lineTo(134 + k * 7.1, y + sin(k * 0.62) * 11); x.stroke(); } }, 34);
  const pole: V3 = [-2.3, 26.6, 52.6];
  sheet(stage, flag, 22, 12, (_u, v) => ({ p: [pole[0], pole[1] - (1 - v) * 1.5, pole[2]], free: 1 }), (u, v, t, g) => { const a = 0.35 + 0.65 * min(1, 0.45 + g), l = u * 2.4, w = sin(t * 5.2 - u * 7 + v * 0.8) * u * (0.2 + 0.16 * g) + sin(t * 8.3 - u * 12 + v * 2.3) * u * 0.07; return [l * a, -l * (1 - a) * 0.95 + sin(t * 3.1 - u * 5) * u * 0.08, w + l * 0.16]; }, wind);
  // Canvas laced along the rail above the bridge as a windbreak; one end has torn loose.
  const green = cloth(1024, 128, (x) => { x.fillStyle = '#46584c'; x.fillRect(0, 0, 1024, 128); x.fillStyle = '#c9c4b6'; x.font = '800 62px "Big Shoulders Display", "Arial Narrow", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('IRON TIDE', 512, 68); x.fillStyle = '#c8ccca'; for (let n = 8; n < 1024; n += 32) for (const y of [7, 121]) { x.beginPath(); x.arc(n, y, 4, 0, 7); x.fill(); } });
  sheet(stage, green, 60, 6, (u, v) => { const x = 6.2 - u * 12.4, loose = max(0, (u - 0.8) / 0.2); return { p: [x, 21.08 + v * 0.92, 45.52 - 0.02], free: max(min(1, loose * (1.25 - v)), 0.12 * Math.abs(sin(u * 12.4 * 1.963)) * sin(v * 3.14)) }; }, (u, v, t, g) => [0.12 * sin(t * 9 + u * 20), (0.18 + 0.4 * g) * (1 - v) * (0.6 + 0.4 * sin(t * 7.7 + u * 30)), -(0.15 + g * 0.5) * (0.7 + 0.6 * sin(t * 8.6 - v * 4 + u * 26))], wind);
  // A loose tarpaulin under the foremast's platform, above everybody's head.
  const tarp = cloth(256, 256, (x) => { x.fillStyle = '#3d5474'; x.fillRect(0, 0, 256, 256); x.fillStyle = 'rgba(200,205,210,.8)'; for (let n = 6; n < 256; n += 30) { x.beginPath(); x.arc(n, 7, 4, 0, 7); x.fill(); } for (let n = 0; n < 5; n++) { x.strokeStyle = 'rgba(15,20,28,.35)'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 40 + n * 47); x.lineTo(256, 44 + n * 46); x.stroke(); } }, 12);
  sheet(stage, tarp, 14, 12, (u, v) => ({ p: [-2.62, 14.35 - (1 - v) * 1.55, 4 + u * 2.6], free: (1 - v) * (u < 0.08 ? 0.35 : 1) }), (u, v, t, g) => { const f = 0.1 + 0.75 * g; return [f * (0.7 + 0.35 * sin(t * 6.1 - v * 4 + u * 3)), 0.55 * g * (0.7 + 0.5 * sin(t * 5 + u * 4)) + 0.02 * sin(t * 3), 0.12 * sin(t * 4.4 + v * 6) * (0.3 + g)]; }, wind);
}

/** Lamps in cages that swing on their cables, and the hook of the small hoist. Their light goes with them. */
function hanging(stage: Stage, paint: Paint, wind: Wind) {
  const steel = paint.part(0x5c6468, true), yellow = paint.part(0xc08c1c, true), dark = paint.part(0x202427, true), away = 500;
  const swing = (at: V3, long: number, build: (b: Batch, o: number) => void, heavy: number) => { const b = new Batch(1e4); build(b, away); const g = new Group(), mesh = b.build(); mesh.position.set(-away, 0, -away); g.add(mesh); g.position.set(...at); stage.scene.add(g); const seed = at[0] * 3.1 + at[2], rate = Math.sqrt(9.8 / long); let lean = 0; stage.each(({ time, seconds }) => { lean += (wind.gust * 0.3 * heavy - lean) * min(1, seconds * 1.6); g.rotation.z = lean + sin(time * rate + seed) * (0.025 + 0.09 * wind.gust) * heavy; g.rotation.x = cos(time * rate * 0.93 + seed * 2) * (0.02 + 0.05 * wind.gust) * heavy; }); return g; };
  for (const [x, y, z, long, power] of [[2.6, 16.5, 45.2, 0.75, 6], [-2.6, 16.5, 45.2, 0.75, 6], [1.75, 25.4, 21.6, 4.6, 12], [1.75, 25.4, 35.2, 4.6, 12], [0.9, 14.3, 7.9, 0.55, 4]] as const) {
    const g = swing([x, y, z], long, (b, o) => {
      b.rod(dark, [o, 0, o], [o, -long + 0.32, o], 0.012, 6).rod(dark, [o, -long + 0.34, o], [o, -long + 0.2, o], 0.05, 10).put(yellow, new ConeGeometry(0.2, 0.12, 18, 1, true), new Matrix4().makeTranslation(o, -long + 0.2, o)).rod(steel, [o, -long + 0.2, o], [o, -long + 0.13, o], 0.085, 12);
      b.put(stage.bulbs, new SphereGeometry(0.062, 14, 10).scale(1, 1.35, 1), new Matrix4().makeTranslation(o, -long + 0.05, o)); for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3, c = cos(a) * 0.1, e = sin(a) * 0.1; b.rod(steel, [o + c * 0.85, -long + 0.14, o + e * 0.85], [o + c, -long + 0.02, o + e], 0.006, 5).rod(steel, [o + c, -long + 0.02, o + e], [o + c * 0.3, -long - 0.1, o + e * 0.3], 0.006, 5); } b.put(steel, new TorusGeometry(0.1, 0.006, 5, 18), new Matrix4().makeRotationX(Math.PI / 2).setPosition(o, -long + 0.03, o));
    }, long > 3 ? 1 : 0.8), light = new Vector3(x, y - long - 0.3, z), down = new Vector3(); stage.lamp(light, 0xffd29a, power); stage.each(() => { g.updateMatrixWorld(); light.copy(down.set(0, -long - 0.3, 0)).applyMatrix4(g.matrixWorld); });
  }
  // The small hoist: a wire, a ball and a hook with its latch.
  swing([-4.6, 24.45, 9.8], 6.4, (b, o) => {
    for (const d of [-0.05, 0.05]) b.put(paint.wire, wound(new CylinderGeometry(0.016, 0.016, 6.1, 8), 6.1, 0.016), new Matrix4().makeTranslation(o + d, -3.05, o)); b.box(yellow, [0.3, 0.5, 0.13], [o, -6.25, o]).rod(steel, [o, -6.2, o - 0.09], [o, -6.2, o + 0.09], 0.17, 18).box(dark, [0.32, 0.1, 0.14], [o, -6.38, o]).rod(steel, [o, -6.5, o], [o, -6.68, o], 0.035, 10);
    b.put(steel, new TorusGeometry(0.12, 0.036, 9, 20, 4.4), new Matrix4().makeRotationZ(-2.6).setPosition(o, -6.82, o)).rod(dark, [o - 0.08, -6.7, o], [o + 0.11, -6.86, o], 0.012, 5);
  }, 0.8);
}

/** Air full of ice crystals shows the light of the big lamps for a few metres. */
export function shafts(stage: Stage, list: readonly { at: V3; to: V3; long?: number }[]) {
  const m = new NodeMaterial(), map = texture(stage.noise); Object.assign(m, { transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false, lights: false });
  m.fragmentNode = Fn(() => {
    const facing = abs(dot(normalize(normalWorldGeometry), normalize(cameraPosition.sub(positionWorld)))), W = positionWorld, thick = map.sample(vec2(W.x.add(W.z), W.y).mul(0.13).add(vec2(CLOCK.mul(-0.05), CLOCK.mul(0.02)))).r.mul(0.8).add(0.6);
    return vec4(vec3(1, 0.76, 0.48).mul(pow(facing, 1.8).mul(pow(uv().y.max(0), 2.4)).mul(0.16).mul(POWER).mul(smoothstep(0.3, 3, length(positionView))).mul(thick)), 1);
  })();
  // Light that is added looks the same in any order: so all cones are one, and are drawn once instead of back and front apart.
  m.forceSinglePass = true; m.name = 'light of the big lamps';
  const cones = list.map(({ at, to, long = 5 }) => { const d = new Vector3(...to).sub(new Vector3(...at)).normalize(); return new ConeGeometry(long * 0.42, long, 28, 6, true).translate(0, -long / 2, 0).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), d)).translate(...at); });
  const all = new Mesh(mergeGeometries(cones), m); all.renderOrder = 2; stage.scene.add(all);
}
