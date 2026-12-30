import { AdditiveBlending, BoxGeometry, DoubleSide, Group, LatheGeometry, Matrix4, Mesh, PlaneGeometry, Quaternion, ShaderMaterial, TorusGeometry, Vector2, Vector3, type BufferGeometry, type Object3D } from 'three';
import type { V3 } from '../sim/solid';
import { chance } from './station-snow';
import { PAINT, sign, thing, type Kit, type Parts, type Tone } from './station-steel';
import { ring } from './station-tower';

const P = PAINT, UP = new Vector3(0, 1, 0);
/** The matrix that turns +Y to `axis` and moves to `at`. */
export const along = (at: V3, axis: V3) => new Matrix4().compose(new Vector3(...at), new Quaternion().setFromUnitVectors(UP, new Vector3(...axis).normalize()), new Vector3(1, 1, 1));
const add = (a: V3, d: Vector3, k: number): V3 => [a[0] + d.x * k, a[1] + d.y * k, a[2] + d.z * k];

/** A turned or cast body around an axis: pairs of radius and height. Corners between far steps stay sharp. */
export function turned(p: Parts, tone: Tone, at: V3, axis: V3, profile: [number, number][], sides = 24): void {
  const pts: Vector2[] = []; profile.forEach(([r, y], n) => { pts.push(new Vector2(r, y)); const a = profile[n - 1], b = profile[n + 1]; if (a && b) { const u = Math.atan2(y - a[1], r - a[0]), v = Math.atan2(b[1] - y, b[0] - r); if (Math.abs(Math.sin((u - v) / 2)) > 0.45) pts.push(new Vector2(r, y)); } });
  const g: BufferGeometry = new LatheGeometry(pts, sides); const flat = g.toNonIndexed(); flat.computeVertexNormals();
  // Smooth around, sharp along: the lathe's own normals are wrong at doubled points, so take each strip's.
  const q = flat.attributes.position!, n = flat.attributes.normal!; for (let k = 0; k < q.count; k++) { const x = q.getX(k), z = q.getZ(k), r = Math.hypot(x, z); if (r > 1e-5) { const ny = n.getY(k), s = Math.sqrt(Math.max(0, 1 - ny * ny)) * Math.sign(n.getX(k) * x + n.getZ(k) * z || 1); n.setXYZ(k, (x / r) * s, ny, (z / r) * s); } }
  flat.deleteAttribute('uv'); p.put(tone, flat, along(at, axis));
}
/** A pair of flanges with their gasket, bolts and nuts, around a pipe. */
export function flange(p: Parts, at: V3, axis: V3, radius: number, tone: Tone = P.dark, bolts = 8, thick = 0.05) {
  const d = new Vector3(...axis).normalize(), side = Math.abs(d.y) > 0.9 ? new Vector3(1, 0, 0) : UP.clone(), s = side.clone().addScaledVector(d, -side.dot(d)).normalize(), t = d.clone().cross(s);
  for (const k of [-1, 1]) turned(p, tone, add(at, d, k * (thick / 2 + 0.006)), axis, [[radius * 0.5, -thick / 2], [radius - 0.008, -thick / 2], [radius, -thick / 2 + 0.008], [radius, thick / 2 - 0.008], [radius - 0.008, thick / 2], [radius * 0.5, thick / 2]], 26);
  p.rod(P.rubber, add(at, d, -0.007), add(at, d, 0.007), radius * 0.9, 20);
  for (let n = 0; n < bolts; n++) { const a = (n + 0.5) * Math.PI * 2 / bolts, c = s.clone().multiplyScalar(Math.cos(a)).addScaledVector(t, Math.sin(a)).multiplyScalar(radius * 0.8), o = add(at, c, 1), r = radius * 0.085; p.rod(P.zinc, add(o, d, -thick - 0.035), add(o, d, thick + 0.035), r * 0.55, 6); for (const k of [-1, 1]) p.rod(P.zinc.worn(0.4), add(o, d, k * (thick + 0.006)), add(o, d, k * (thick + 0.006 + r * 0.9)), r, 6); }
}
/** A round gauge with a rim, a glass and a needle. `value` 0 to 1. Its needle stands still; see `needle` for one that moves. */
export function gauge(kit: Kit, p: Parts, flat: Parts, at: V3, out: V3, r: number, value?: number) {
  const d = new Vector3(...out).normalize(); turned(p, P.dark, at, out, [[0.001, -0.045], [r * 0.92, -0.045], [r, -0.035], [r, 0.012], [r * 0.93, 0.018], [r * 0.88, 0.01], [r * 0.87, 0.001]], 22); sign(kit, flat, 'gauge', add(at, d, 0.003), out, r * 1.8);
  if (value !== undefined) { const m = needle(kit, r); m.applyMatrix4(facing(add(at, d, 0.007), out)); m.updateMatrixWorld(true); const a = turn(value); m.children.forEach((c) => { if (c instanceof Mesh) p.put(P.black, c.geometry as BufferGeometry, new Matrix4().makeRotationZ(a).premultiply(m.matrixWorld)); }); }
}
const turn = (value: number) => 2.36 - value * 4.71;
/** Turns a drawing that looks along +Z to `out`. */
export const facing = (at: V3, out: V3) => new Matrix4().lookAt(new Vector3(...out), new Vector3(), UP).setPosition(...at);
/** The needle of a gauge; turn its child about Z with `needleAt`. */
export function needle(kit: Kit, r: number): Group { const g = new Group(), n = thing(kit, (p) => { p.put(P.black, new BoxGeometry(r * 0.07, r * 0.72, 0.004).translate(0, r * 0.26, 0)).rod(P.black, [0, 0, -0.003], [0, 0, 0.005], r * 0.12, 10); }, false); for (const c of [...n.children]) g.add(c); return g; }
export const needleAt = turn;

/** Links of a chain between two points, every second one turned. */
export function chain(p: Parts, tone: Tone, from: V3, to: V3, link = 0.055, sag = 0) {
  const a = new Vector3(...from), b = new Vector3(...to), n = Math.max(2, Math.round(a.distanceTo(b) * (1 + sag) / (link * 1.25))), at = (t: number) => a.clone().lerp(b, t).addScaledVector(UP, -sag * 4 * t * (1 - t) * a.distanceTo(b) * 0.4), shape = new TorusGeometry(link * 0.42, link * 0.13, 5, 10).scale(0.8, 1.75, 1);
  for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, d = at(Math.min(1, t + 0.01)).sub(at(t - 0.01)).normalize(); p.put(tone, shape, new Matrix4().compose(at(t), new Quaternion().setFromUnitVectors(UP, d).multiply(new Quaternion().setFromAxisAngle(UP, k % 2 ? Math.PI / 2 : 0)), new Vector3(1, 1, 1))); }
}
/** A plastic tie around a bundle that runs along `axis`, with its cut end sticking out. */
export function tie(p: Parts, at: V3, axis: 'x' | 'y' | 'z', r: number, seed = 0) { const v: V3 = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1]; ring(p, P.black, at, v, r, 0.0045, 10); const a = chance(seed) * 6.3, e = axis === 'y' ? [Math.cos(a), 0.2, Math.sin(a)] : axis === 'x' ? [0.1, Math.cos(a), Math.sin(a)] : [Math.cos(a), Math.sin(a), 0.1]; p.rod(P.black, [at[0] + e[0]! * r, at[1] + e[1]! * r, at[2] + e[2]! * r], [at[0] + e[0]! * (r + 0.05), at[1] + e[1]! * (r + 0.05), at[2] + e[2]! * (r + 0.05)], 0.003, 4); }
/** Slats in a frame, open to the dark behind them. `out` is horizontal. */
export function louvre(p: Parts, tone: Tone, at: V3, out: V3, w: number, h: number) {
  const was = p.frame.clone(); p.frame.multiply(facing(at, out)); p.box(P.black, [w - 0.04, h - 0.04, 0.012], [0, 0, 0.002]);
  for (const k of [-1, 1]) p.box(tone, [w, 0.05, 0.06], [0, k * (h / 2 - 0.025), 0.02]).box(tone, [0.05, h - 0.1, 0.06], [k * (w / 2 - 0.025), 0, 0.02]);
  const n = Math.round((h - 0.1) / 0.075); for (let k = 0; k < n; k++) p.put(tone, new BoxGeometry(w - 0.1, 0.008, 0.075), new Matrix4().makeRotationX(0.75).setPosition(0, -h / 2 + 0.05 + (k + 0.5) * (h - 0.1) / n, 0.026)); p.frame.copy(was);
}
/** A lamp in a cage under a hood. Its glass goes dark with the power. */
export function bulkhead(kit: Kit, p: Parts, at: V3, out: V3, power = 2, color = 0xffd6a0) {
  const d = new Vector3(...out).normalize(), was = p.frame.clone(); p.frame.multiply(facing(at, out)); p.rod(P.dark, [0, 0, 0], [0, 0, 0.03], 0.1, 16).put(kit.stage.bulbs, new LatheGeometry([new Vector2(0.066, 0), new Vector2(0.066, 0.05), new Vector2(0.05, 0.085), new Vector2(0.02, 0.1), new Vector2(0.001, 0.102)], 14).rotateX(Math.PI / 2).translate(0, 0, 0.028)); ring(p, P.dark, [0, 0, 0.05], [0, 0, 1], 0.083, 0.006, 16);
  for (let n = 0; n < 4; n++) { const a = n * Math.PI / 4, c = Math.cos(a), s = Math.sin(a); p.rod(P.dark, [c * 0.085, s * 0.085, 0.03], [c * 0.06, s * 0.06, 0.125], 0.005, 5).rod(P.dark, [-c * 0.085, -s * 0.085, 0.03], [-c * 0.06, -s * 0.06, 0.125], 0.005, 5).rod(P.dark, [c * 0.06, s * 0.06, 0.125], [-c * 0.06, -s * 0.06, 0.125], 0.005, 5); }
  p.box(P.dark, [0.24, 0.012, 0.16], [0, 0.12, 0.07]); const w = new Vector3(...at).addScaledVector(d, 0.4).applyMatrix4(was); p.frame.copy(was); if (power) kit.stage.lamp(w, color, power);
}

/** Moving parts that share one clock: fans, lamps on cables. */
export function fan(kit: Kit, p: Parts, at: V3, out: V3, r: number, speed = 9): void {
  const was = p.frame.clone(), here = p.frame.clone().multiply(facing(at, out)); p.frame.copy(here);
  p.box(P.steel, [r * 2.3, r * 2.3, 0.03], [0, 0, 0.0]).rod(P.black, [0, 0, 0.005], [0, 0, 0.021], r, 28); ring(p, P.dark, [0, 0, 0.05], [0, 0, 1], r + 0.02, 0.035, 30); p.bolts(P.zinc, [-r * 1.05, -r * 1.05, 0.015], [r * 1.05, -r * 1.05, 0.015], 2, [0, 0, 1], 0.02).bolts(P.zinc, [-r * 1.05, r * 1.05, 0.015], [r * 1.05, r * 1.05, 0.015], 2, [0, 0, 1], 0.02);
  for (let n = 1; n <= 5; n++) ring(p, P.zinc, [0, 0, 0.105], [0, 0, 1], (r * n) / 5.2, 0.0045, 26); for (let n = 0; n < 6; n++) { const a = n * Math.PI / 6; p.rod(P.zinc, [Math.cos(a) * r, Math.sin(a) * r, 0.1], [-Math.cos(a) * r, -Math.sin(a) * r, 0.1], 0.005, 5); } p.frame.copy(was);
  const blades = thing(kit, (q) => { q.rod(P.dark, [0, 0, 0.02], [0, 0, 0.085], r * 0.2, 14); for (let n = 0; n < 5; n++) q.put(P.zinc.worn(0.2), new BoxGeometry(r * 0.34, r * 0.74, 0.01).translate(0, r * 0.56, 0), new Matrix4().makeRotationZ(n * Math.PI * 0.4).multiply(new Matrix4().makeTranslation(0, 0, 0.055)).multiply(new Matrix4().makeRotationY(0.5))); }, false);
  const g = new Group(); g.applyMatrix4(here); g.add(blades); kit.stage.scene.add(g); let turned = chance(at[0] + at[2]) * 6; kit.stage.each(({ seconds }) => { turned += seconds * speed * kit.power.value; blades.rotation.z = turned; });
}
/** A work lamp on a cable, swaying. `power` for a light of its own. */
export function hangingLamp(kit: Kit, at: V3, drop: number, power = 0): void {
  const swing = new Group(); swing.position.set(...at); swing.add(thing(kit, (p) => { p.rod(P.rubber, [0, 0, 0], [0, -drop, 0], 0.011, 6).rod(P.dark, [0, -drop, 0], [0, -drop - 0.1, 0], 0.045, 12); turned(p, P.green, [0, -drop - 0.1, 0], [0, 1, 0], [[0.05, 0.05], [0.075, 0.02], [0.2, -0.07], [0.205, -0.085], [0.19, -0.082], [0.07, 0.0]], 22); }));
  swing.children[0]!.add(new Mesh(new LatheGeometry([new Vector2(0.001, -0.1), new Vector2(0.04, -0.09), new Vector2(0.06, -0.05), new Vector2(0.045, 0)], 12).translate(0, -drop - 0.09, 0), kit.stage.bulbs)); kit.stage.scene.add(swing); const n = at[0] * 1.7 + at[2]; let time = n;
  if (power) kit.stage.lamp([at[0], at[1] - drop - 0.5, at[2]], 0xffd6a0, power); kit.stage.each(({ seconds }) => { time += seconds; swing.rotation.set(Math.sin(time * 1.7) * 0.09 * kit.wind.value, 0, Math.sin(time * 1.31 + 1) * 0.13 * kit.wind.value + 0.03 * kit.wind.value); });
}
/** A lit window with a room behind it: the shader looks through the glass into a box with shelves, a lamp and a man's coat. */
export function litWindow(kit: Kit, p: Parts, at: V3, out: V3, w: number, h: number): void {
  const m = facing(at, out), was = p.frame.clone(), frame = p.frame.clone().multiply(m); p.frame.copy(frame);
  for (const k of [-1, 1]) p.box(P.white, [w + 0.12, 0.06, 0.07], [0, k * (h / 2 + 0.03), 0.02]).box(P.white, [0.06, h, 0.07], [k * (w / 2 + 0.03), 0, 0.02]); p.box(P.white, [0.03, h, 0.03], [0, 0, 0.02]).box(P.white.under(1), [w + 0.18, 0.025, 0.12], [0, -h / 2 - 0.06, 0.045]); p.frame.copy(was);
  const glass = new ShaderMaterial({ uniforms: { power: kit.power, size: { value: new Vector2(w, h) }, noise: { value: kit.stage.noise } },
    vertexShader: 'varying vec3 at, eye; void main(){ at = position; eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 at, eye; uniform float power; uniform vec2 size; uniform sampler2D noise; float box(vec2 p, vec2 c, vec2 r){ vec2 d = abs(p - c) - r; return 1. - smoothstep(0., .012, max(d.x, d.y)); }
      void main(){ vec3 d = normalize(at - eye), room = vec3(size.x * 1.1, size.y * .95, 1.5); vec3 t3 = (sign(d) * room - vec3(at.xy, 0.)) / d; t3.z = (-room.z) / d.z; float t = min(min(t3.x, t3.y), t3.z); vec3 q = vec3(at.xy, 0.) + d * t; vec3 c; vec3 lamp = vec3(.15, room.y * .75, -.8);
        c = t == t3.y ? (d.y > 0. ? vec3(.5, .46, .4) : vec3(.12, .1, .08)) : vec3(.42, .37, .29) * (q.y < -.1 ? .7 : 1.);
        if (t == t3.z) { float s = max(box(q.xy, vec2(-.3, .1), vec2(.34, .016)), box(q.xy, vec2(-.3, -.18), vec2(.34, .016))); c = mix(c, vec3(.1, .07, .04), s); for (float n = 0.; n < 5.; n++) { float hh = .05 + .05 * fract(n * .37 + .2); c = mix(c, vec3(.2 + .3 * fract(n * .71), .12 + .1 * fract(n * .43), .08 + .2 * fract(n * .9)), box(q.xy, vec2(-.56 + n * .125, .116 + hh), vec2(.045, hh))); c = mix(c, vec3(.1, .13 + .1 * fract(n * .6), .16), box(q.xy, vec2(-.55 + n * .13, -.164 + hh * .8), vec2(.05, hh * .8))); }
          c = mix(c, vec3(.42, .13, .03), box(q.xy, vec2(.42, -.05), vec2(.11 + .03 * sin(q.y * 7.), .3))); c = mix(c, vec3(.03), box(q.xy, vec2(.42, .29), vec2(.02, .02))); }
        float l = length(q - lamp); c *= 1.5 / (.35 + l * l); c = mix(c, vec3(0.04, .05, .055), .15);
        float hit = length(cross(d, lamp - vec3(at.xy, 0.))); c += vec3(2.6, 1.75, .9) * smoothstep(.1, .06, hit) + vec3(.35, .2, .08) * exp(-hit * 6.);
        vec2 e = size * .5 - abs(at.xy); float ice = smoothstep(.2, -.03, min(e.x, e.y) - texture2D(noise, at.xy * 1.7).r * .13 + .02 - .05 * smoothstep(0., -.3, at.y)); vec3 rime = vec3(.62, .55, .46);
        gl_FragColor = vec4(mix(c, rime, ice * .45) * power * .5 + vec3(.012, .018, .024) + vec3(.12, .15, .18) * ice * .35, 1.); }` });
  const pane = new Mesh(new PlaneGeometry(w, h), glass); pane.applyMatrix4(frame.multiply(new Matrix4().makeTranslation(0, 0, 0.012))); kit.stage.scene.add(pane);
}
/** Glow over a hot hole in the cold: a warm column that flickers and dies with the power. */
export function warmAir(kit: Kit, at: V3, r: number, high: number): Object3D {
  const m = new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { time: kit.time, power: kit.power, noise: { value: kit.stage.noise } },
    vertexShader: 'varying vec2 q; varying vec3 w; void main(){ q = uv; w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 q; varying vec3 w; uniform float time, power; uniform sampler2D noise; void main(){ float bend = texture2D(noise, vec2(w.x + w.z, w.y * .5 - time * .55) * .35).r - .5, x = abs(q.x - .5 + bend * .22) * 2., n = texture2D(noise, vec2(q.x * .5 + bend * .1, q.y * .35 - time * .32)).r; float a = pow(max(0., 1. - x), 1.6) * pow(1. - q.y, 1.7) * smoothstep(0., .04, q.y) * (.35 + n * 1.1); gl_FragColor = vec4(vec3(1., .34, .1) * a * .5 * power * (.9 + .1 * sin(time * 7.)), 1.); }' });
  const g = new Group(); for (let n = 0; n < 3; n++) { const s = new Mesh(new PlaneGeometry(r * 2, high).translate(0, high / 2, 0), m); s.rotation.y = n * Math.PI / 3; g.add(s); } g.position.set(...at); kit.stage.scene.add(g); return g;
}

// ---- Things that somebody has put down ---------------------------------------------------------------------------
/** An open-ended wrench that lies flat. */
export function wrench(p: Parts, at: V3, turnY: number, long = 0.42) { const was = p.frame.clone(); p.frame.multiply(new Matrix4().makeRotationY(turnY).setPosition(...at)); p.box(P.zinc, [0.032, 0.014, long * 0.72], [0, 0.012, 0]); for (const k of [-1, 1]) p.put(P.zinc, new TorusGeometry(0.036, 0.013, 6, 14, k > 0 ? Math.PI * 1.55 : Math.PI * 2).rotateX(Math.PI / 2).rotateY(0.9), new Matrix4().makeTranslation(0, 0.013, k * long * 0.43)); p.frame.copy(was); }
/** A shovel that leans: from the tip of its blade to the top of its handle. */
export function shovel(p: Parts, foot: V3, top: V3) { const a = new Vector3(...foot), d = new Vector3(...top).sub(a), l = d.length(), m = along(foot, d.toArray() as V3), was = p.frame.clone(); p.frame.multiply(m); p.put(P.orange, new BoxGeometry(0.27, 0.34, 0.02, 6, 6, 1).translate(0, 0.17, 0)).rod(P.wood, [0, 0.3, 0], [0, l - 0.06, 0], 0.017, 8).rod(P.wood, [-0.06, l - 0.05, 0], [0.06, l - 0.05, 0], 0.016, 8); p.frame.copy(was); }
/** A small paper or metal tag that hangs on a wire. */
export function tag(kit: Kit, p: Parts, at: V3, seed: number): void { const g = new Group(); g.position.set(...at); g.add(thing(kit, (q) => { q.rod(P.zinc, [0, 0, 0], [0, -0.07, 0], 0.003, 4).box([P.yellow, P.white, P.red][seed % 3]!.worn(0.1), [0.075, 0.12, 0.004], [0, -0.13, 0]); sign(kit, q, seed % 2 ? 'data2' : 'mark', [0, -0.13, -0.004], [0, 0, -1], 0.062, 0.1); }, false)); g.applyMatrix4(p.frame); kit.stage.scene.add(g); const y = g.rotation.y; let t = seed; kit.stage.each(({ seconds }) => { t += seconds; g.rotation.set(Math.sin(t * 2.7) * 0.12 * kit.wind.value, y + Math.sin(t * 1.9) * 0.35 * kit.wind.value, Math.sin(t * 3.3 + 1) * 0.16 * kit.wind.value); }); }
/** A red lamp in a cage that starts to beat when the pumps stop: enough to find the way, no more. */
export function emergency(kit: Kit, p: Parts, at: V3, out: V3, power = 5) {
  const was = p.frame.clone(); p.frame.multiply(facing(at, out)); p.box(P.dark, [0.2, 0.26, 0.05], [0, 0, 0.02]).rod(P.red.emergency(), [0, 0.02, 0.04], [0, 0.02, 0.13], 0.055, 16); for (let n = 0; n < 4; n++) { const a = n * Math.PI / 2 + 0.785; p.rod(P.dark, [Math.cos(a) * 0.07, 0.02 + Math.sin(a) * 0.07, 0.04], [Math.cos(a) * 0.07, 0.02 + Math.sin(a) * 0.07, 0.14], 0.006, 5); } ring(p, P.dark, [0, 0.02, 0.14], [0, 0, 1], 0.07, 0.006, 16); p.frame.copy(was);
  const w = new Vector3(...at).addScaledVector(new Vector3(...out).normalize(), 0.5).applyMatrix4(was); kit.stage.lamp(w, 0xff3018, power, () => (kit.stage.game.powerOff ? (1 - kit.power.value) * (0.55 + 0.45 * Math.sin(kit.time.value * 2.4)) : 0));
}
