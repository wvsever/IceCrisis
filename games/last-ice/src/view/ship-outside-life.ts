import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Matrix4, Mesh, MeshStandardMaterial, Points, Quaternion, ShaderMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import type { V3 } from '../sim/solid';
import { Batch } from './kit';
import { wound, type Paint } from './ship-outside-paint';
import type { Stage } from './stage';

const { sin, cos, max, min, random } = Math;

/** Everything on the ship that the wind moves: steam, exhaust, driven snow, cloth, hanging lamps and a hook. */
export function life(stage: Stage, paint: Paint) {
  const wind = { gust: 0, run: 0 }; plumes(stage, paint, wind); cloths(stage, wind); hanging(stage, paint, wind);
  stage.each(({ seconds }) => { const g = max(0, stage.game.blowing()); wind.gust += (g - wind.gust) * (1 - Math.exp(-seconds * (g > wind.gust ? 5 : 1.4))); wind.run += seconds * (1 + wind.gust * 2.4); });
}
type Wind = { gust: number; run: number };

/** Soft clouds that need no work from the processor: each knows its source and lives on the clock. */
function plumes(stage: Stage, paint: Paint, wind: Wind) {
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
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('move', new Float32BufferAttribute(move, 3)); g.setAttribute('look', new Float32BufferAttribute(look, 3)); g.setAttribute('span', new Float32BufferAttribute(life0, 4)); g.setAttribute('tint', new Float32BufferAttribute(tint, 3));
  const high = { value: 720 }, uniforms = { map: { value: stage.noise }, uClock: { value: 0 }, uGust: { value: 0 }, uPow: paint.power, uHigh: high };
  const cloud = new Points(g, new ShaderMaterial({ uniforms, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 move, look, tint; attribute vec4 span; varying vec4 vC; varying vec3 vR; varying float vSoft; uniform float uClock, uGust, uPow, uHigh;
      void main() { vSoft = span.z == 1.0 ? 0.35 : 1.0; float age = fract(uClock / span.x + span.y), s = age * span.x, turn = floor(uClock / span.x + span.y); vec3 w = vec3(1.7 + uGust * 4.0, 0.0, 0.35), p = position + move * (1.0 - exp(-s * 1.1)) / 1.1 + (span.z == 1.0 ? vec3(0.0, -0.9 * s * s, 0.0) : w * (s - (1.0 - exp(-s * 0.9)) / 0.9));
        p += vec3(sin(s * 1.7 + span.w * 40.0), cos(s * 1.3 + span.w * 20.0) * 0.6, sin(s * 1.1 + span.w * 60.0)) * age * look.y * 0.16; if (span.z == 1.0) p.y = max(p.y, position.y > 9.5 || position.x > 8.9 ? -99.0 : 9.06);
        float k = span.z == 0.0 ? uPow : span.z == 1.0 ? uGust * uGust : 1.0, size = mix(look.x, look.y, pow(age, 0.7)); vec4 q = modelViewMatrix * vec4(p, 1.0);
        float ground = span.z == 1.0 ? 1.0 : smoothstep(0.0, 0.06, age); vC = vec4(tint + (span.z == 0.0 && position.y > 27.0 ? vec3(0.1, 0.11, 0.12) * smoothstep(0.05, 0.4, age) : vec3(0.0)), look.z * k * ground * pow(1.0 - age, 1.4) * smoothstep(0.3, 2.5, -q.z)); vR = vec3(span.w * 6.3 + age * (span.w - 0.5) * 2.0, fract(span.w * 17.0), fract(span.w * 31.0));
        gl_Position = projectionMatrix * q; gl_PointSize = k < 0.01 ? 0.0 : min(900.0, size * uHigh * projectionMatrix[1][1] * 0.5 / max(0.1, -q.z)); }`,
    fragmentShader: `uniform sampler2D map; varying vec4 vC; varying vec3 vR; varying float vSoft; void main() { vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; p = vec2(p.x * cos(vR.x) - p.y * sin(vR.x), p.x * sin(vR.x) + p.y * cos(vR.x)); float n = texture2D(map, p * 0.24 + vR.yz).r * 0.7 + texture2D(map, p * 0.8 + vR.zy).r * 0.3, a = smoothstep(1.0, 0.1, r + (0.55 - n) * 1.9 * vSoft) * smoothstep(1.0, 0.7, r) * vC.a; if (a < 0.003) discard; gl_FragColor = vec4(vC.rgb * (0.75 + 0.5 * n), a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }));
  cloud.frustumCulled = false; cloud.renderOrder = 3; stage.scene.add(cloud); stage.each(({ time }) => { uniforms.uClock.value = time; uniforms.uGust.value = wind.gust; high.value = window.innerHeight * min(2, window.devicePixelRatio || 1); });
}

/** A sheet of cloth that flaps. `at` gives the place of a point at rest and how freely it moves, 0 where it is tied. */
function sheet(stage: Stage, m: MeshStandardMaterial, nu: number, nv: number, at: (u: number, v: number) => { p: V3; free: number }, blow: (u: number, v: number, t: number, g: number) => V3, wind: Wind) {
  const g = new BufferGeometry(), rest: { p: V3; free: number; u: number; v: number }[] = [], uv: number[] = [], index: number[] = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = i / nu, v = j / nv; rest.push({ ...at(u, v), u, v }); uv.push(u, v); if (i < nu && j < nv) { const a = i * (nv + 1) + j; index.push(a, a + nv + 1, a + 1, a + 1, a + nv + 1, a + nv + 2); } }
  const p = new BufferAttribute(new Float32Array(rest.length * 3), 3); g.setAttribute('position', p); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(index);
  const mesh = new Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; stage.scene.add(mesh);
  const draw = () => { rest.forEach((r, n) => { const d = r.free > 0 ? blow(r.u, r.v, wind.run, wind.gust) : [0, 0, 0]; p.setXYZ(n, r.p[0] + d[0]! * r.free, r.p[1] + d[1]! * r.free, r.p[2] + d[2]! * r.free); }); p.needsUpdate = true; g.computeVertexNormals(); }; draw();
  const mid = new Vector3(...rest[Math.floor(rest.length / 2)]!.p); stage.each(({ eye }) => { if (eye.distanceTo(mid) < 60) draw(); });
}

function cloths(stage: Stage, wind: Wind) {
  const cloth = (w: number, h: number, paintIt: (x: CanvasRenderingContext2D) => void, holes = 0) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')!; let seed = 11; const luck = () => (seed = (seed * 16807) % 2147483647) / 2147483647; paintIt(x);
    // Weave, dirt, and a frayed edge.
    for (let n = 0; n < h; n += 2) { x.fillStyle = `rgba(0,0,0,${0.05 + luck() * 0.08})`; x.fillRect(0, n, w, 1); } for (let n = 0; n < 60; n++) { const r = 10 + luck() * 60, px = luck() * w, py = luck() * h, g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, `rgba(${luck() < 0.5 ? '20,16,12' : '190,200,205'},.16)`); g.addColorStop(1, 'rgba(60,60,60,0)'); x.fillStyle = g; x.fillRect(px - r, py - r, r * 2, r * 2); }
    x.globalCompositeOperation = 'destination-out'; if (holes) { for (let n = 0; n < h; n += 3) { const d = holes * (0.2 + luck() ** 3); x.fillRect(w - d, n, d, 3); } for (let n = 0; n < 7; n++) { x.beginPath(); x.ellipse(w * (0.5 + luck() * 0.5), luck() * h, 2 + luck() * 6, 1 + luck() * 3, 0, 0, 7); x.fill(); } }
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return new MeshStandardMaterial({ map: t, side: DoubleSide, roughness: 0.92, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.05 });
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
export function shafts(stage: Stage, paint: Paint, list: readonly { at: V3; to: V3; long?: number }[]) {
  const m = new ShaderMaterial({ uniforms: { uPow: paint.power, tint: { value: new Color(1, 0.76, 0.48) }, map: { value: stage.noise }, uClock: paint.time }, transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
    vertexShader: 'varying vec3 vN, vV, vW; varying float vT; void main() { vec4 q = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -q.xyz; vT = uv.y; vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * q; }',
    fragmentShader: 'uniform float uPow, uClock; uniform vec3 tint; uniform sampler2D map; varying vec3 vN, vV, vW; varying float vT; void main() { float e = abs(dot(normalize(vN), normalize(vV))), a = pow(e, 1.8) * pow(vT, 2.4) * 0.16 * uPow * smoothstep(0.3, 3.0, length(vV)); a *= 0.6 + 0.8 * texture2D(map, vec2(vW.x + vW.z, vW.y) * 0.13 + vec2(-uClock * 0.05, uClock * 0.02)).r; gl_FragColor = vec4(tint * a, 1.0); }' });
  for (const { at, to, long = 5 } of list) { const d = new Vector3(...to).sub(new Vector3(...at)).normalize(), g = new ConeGeometry(long * 0.42, long, 28, 6, true).translate(0, -long / 2, 0), c = new Mesh(g, m); c.position.set(...at); c.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), d)); c.renderOrder = 2; stage.scene.add(c); }
}
