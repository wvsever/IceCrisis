/** What stands along the snow scooter course: a village at a frozen lake, a trawler in the ice, huts, a mast on the summit, and all that shows the way. */
import { Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Object3D, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Node } from 'three/webgpu';
import { attribute, cameraViewMatrix, float, fract, length, max, smoothstep, texture, vec3, vec4 } from 'three/tsl';
import type { SnowCourse } from '../../sim/snow-course.ts';
import { Air, type Flight } from '../air.ts';
import { breathe } from '../../../../../arctic-engine/gpu/breathe.ts';
import { shownOf } from '../../../../../arctic-engine/picture/film.ts';
import { GEAR } from '../harbour-gear.ts';
import { openObjects, type Objects } from '../harbour-objects.ts';
import type { Thing as Stock } from '../harbour-plan.ts';
import { isHouse, settlement, type Kind, type Plot } from '../../../../../arctic-engine/built/houses.ts';
import { block, chance, joined, Kit, OLD, rod, slab, v, Yard } from '../../../../../arctic-engine/built/kit.ts';
import { mountains } from '../../../../../arctic-engine/land/mountain.ts';
import { cloud, inPoint, whole } from '../../../../../arctic-engine/effects/particles.ts';
import type { Landscape } from '../setting.ts';
import { around, BENDS, BOARDS, FENCES, GATE, HANGS, HOLES, ICEFLAGS, isOwn, LIES, LIPS, MARKERS, NET, NETS, POWER, SPOTS, type Spot } from './plan.ts';
import { clothMaterial, Flags, netting, NORDIC, Prints, WIND, type Print } from './trail-cloth.ts';
import { BLUE, fence, flagpole, gate, hangpole, hole, HUB, marker, mastfeet, nacelle, ORANGE, power, RED, rotor, TRAILGEAR, WHITE } from './trail-gear.ts';
import { ridges, rocks } from './trail-rocks.ts';
import { shared } from '../../../../../arctic-engine/tsl/uniforms.ts';

const UP = new Vector3(0, 1, 0), BOARD = { wide: 3.4, high: 0.85 } as const;
/** The names on each signpost, in the order of the plan; the second of a pair points the other way. */
const NAMES: readonly (readonly Print[])[] = [['HAIRPIN', 'OLD HUT', 'LAKE'], ['VALLEY', 'SUMMIT'], ['SUMMIT', 'VIEW', 'HARBOUR'], ['HAIRPIN', 'VILLAGE']];

let objects: Objects | null = null;

export async function scenery(course: SnowCourse, noise: Texture): Promise<Landscape> {
  objects ??= await openObjects(noise);
  const { bank, pointAt, snow } = course, { height } = snow, made = objects, root = new Group(), yard = new Yard(140), /** Too thin and too high up for a shadow. */ airy = new Yard(140), prints = new Prints(), flags = new Flags(), random = chance(77);
  // Lines so thin that their shadows would only be dots in the map of what stands still. They are drawn without any.
  const thin = new Kit();
  root.add(mountains()); await breathe();

  // Things of the plan. Houses reach down to the ground by themselves; what lies on the snow leans with it.
  const stood = (p: Spot) => {
    const h = around(p, 0, 4).map((q) => height(q.x, q.z)), low = Math.min(...h), here = height(p.x, p.z), g = snow.at(p.x, p.z), q = new Quaternion();
    if (LIES.has(p.thing)) q.setFromUnitVectors(UP, new Vector3(-g.dx, 1, -g.dz).normalize());
    // Houses of the Factory have a foundation of three metres, but their floors must be above the snow.
    const y = p.sunk !== undefined ? here - p.sunk : isHouse(p.thing) ? Math.min(Math.max(...h) - 0.15, here + 0.9) : LIES.has(p.thing) || p.thing === 'mast' || p.thing === 'flag' ? here : Math.min(here, low + (p.thing === 'rack' ? 0.7 : 0.35));
    return new Matrix4().compose(new Vector3(p.x, y, p.z), q.multiply(new Quaternion().setFromAxisAngle(UP, p.turn)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), p.list ?? 0)), new Vector3(1, 1, 1));
  };
  const placed = new Map<Stock, Matrix4[]>(), count = new Map<string, number>(), plots: Plot[] = [], turning = new Group(); let sign = 0;
  for (const p of SPOTS) {
    await breathe(); const { thing } = p, at = stood(p), n = count.get(thing) ?? 0; count.set(thing, n + 1);
    if (thing === 'flag') { const top = v(0, 7.8, 0).applyMatrix4(at); flags.flag(top.addScaledVector(WIND, 0.06), 2.5, 1.7, NORDIC.dye, n * 1.7, NORDIC.us, NORDIC.ws); }
    if (thing === 'signpost') signs(prints, yard, at, NAMES[sign++ % NAMES.length]!);
    if (thing === 'wind') { const m = new Matrix4().makeRotationY(Math.atan2(-WIND.x, -WIND.z)).setPosition(p.x, new Vector3().setFromMatrixPosition(at).y, p.z); yard.add(nacelle().root(9).move(m)); const blades = new Mesh(mergeGeometries(rotor().map((g) => { g.deleteAttribute('uv'); return g; }))!, new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 })); blades.castShadow = true; blades.position.set(0, HUB + 0.1, 0.22); turning.applyMatrix4(m); turning.add(blades); turning.userData.moves = true; root.add(turning); }
    if (isOwn(thing)) { const kit = TRAILGEAR[thing]?.(n); if (kit) yard.add(kit.move(at)); continue; }
    if (made.place) { placed.set(thing, [...(placed.get(thing) ?? []), at]); continue; }
    if (isHouse(thing)) { plots.push({ what: thing satisfies Kind, x: p.x, z: p.z, turn: p.turn, n }); continue; }
    if (thing === 'flag') yard.add(flagpole().move(at)); else yard.add(GEAR[thing]!(n).kit.move(at));
    if (thing === 'mast') yard.add(mastfeet().move(at));
  }
  if (made.place) for (const [thing, at] of placed) root.add(made.place(thing, at));
  const village = settlement(noise, plots, height); await breathe(); root.add(joined(village.root)); await breathe();
  for (const o of rocks(noise)) root.add(o); await breathe(); for (const o of ridges(noise)) root.add(o); await breathe();

  // The gate over the start with its banner, readable from both sides, and tall flags on the way to it.
  const start = pointAt(0), turn = Math.atan2(start.tx, start.tz), across = (x: number, y: number, z = 0) => v(start.x + x * start.tz + z * start.tx, y, start.z - x * start.tx + z * start.tz), feet = [1, -1].map((s) => { const p = across(s * GATE, 0); return height(p.x, p.z); }) as [number, number], beam = Math.max(height(start.x, start.z) + 7.4, Math.max(...feet) + 5.6);
  const light = new Kit(), place = new Matrix4().makeRotationY(turn).setPosition(start.x, 0, start.z); yard.add(gate(GATE, feet, beam, light).move(place)); airy.add(light.root(9).move(place));
  for (const s of [1, -1]) {
    prints.add('banner', (u, w) => across(s * (0.5 - u) * 21, beam - 2.5 + w * 2.3, -s * 0.025));
    for (const k of [1, -1]) { prints.add('start', (u, w) => across(k * GATE + s * (0.5 - u) * 2.6, beam + 0.76 + w * 0.76, -s * 0.36)); const y = feet[k > 0 ? 0 : 1]; for (const [a, b] of [[[1, -1], [-1, -1]], [[-1, -1], [-1, 1]], [[-1, 1], [1, 1]], [[1, 1], [1, -1]]] as const) if (s > 0) prints.add('pad', (u, w) => across(k * GATE + (a[0] + (b[0] - a[0]) * u) * 0.47, y + 0.42 + w * 1.5, (a[1] + (b[1] - a[1]) * u) * 0.47), [[0, 0], [1, 0], [1, 1], [0, 1]]); }
  }
  const poles = new Kit(), stick = (p: { x: number; z: number }, high: number, r: number, colour: number, lean = 0) => { const y = height(p.x, p.z), top = v(p.x + WIND.x * lean, y + high, p.z + WIND.z * lean); poles.add('plain', rod(r, v(p.x, y - 0.5, p.z), top, colour, 7, r * 0.7, true)); return { foot: v(p.x, y, p.z), top }; };
  for (let k = 0; k < 16; k++) { const side = k % 2 ? 1 : -1, s = -30 + Math.floor(k / 2) * 6.4 + (Math.floor(k / 2) > 4 ? 6 : 0), p = pointAt(s, side * (bank(s, side).edge + 1.7)), { foot } = stick(p, 4.3, 0.035, 0xdfe2e0), c = Math.floor(k / 2) % 2 ? ORANGE : BLUE; flags.feather(foot, 4.25, 0.95, (_, w) => (w < 0.12 || w > 0.88 ? WHITE : w < 0.2 ? 0x14202a : c), k * 0.9); }
  // A pair of red flags at the lip of every kicker, and orange ones on the lake.
  LIPS.forEach((p, k) => { const { top } = stick(p, 2.25, 0.028, WHITE, 0.24); flags.flag(top, 0.95, 0.62, () => RED, k * 1.1, [0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.85, 1]); });
  ICEFLAGS.forEach((p, k) => { const { top } = stick(p, 2.5, 0.026, 0x2b2f31, 0.2); flags.flag(top, 0.8, 0.5, (_, w) => (w > 0.5 ? ORANGE : WHITE), k * 1.7, [0, 0.35, 0.7, 1], [0, 0.5, 1], 0.35); });

  // The lines with the fish. The fish and their cords belong to hung.ts.
  for (const { feet: f, tops, knots } of HANGS()) {
    const [a, b] = tops.map((p) => v(...p)) as [Vector3, Vector3], [c, d] = knots.map((p) => v(...p)) as [Vector3, Vector3], out = a.clone().sub(b).setY(0).normalize();
    yard.add(hangpole(v(...f[0]), a, out, thin)); yard.add(hangpole(v(...f[1]), b, out.clone().negate(), thin)); for (const [p, q] of [[a, c], [c, d], [d, b]] as const) { thin.add('plain', rod(0.016, p, q, 0xd8cfae, 4)); flags.bunting(p, q, [ORANGE, WHITE, BLUE, WHITE], p.x); }
  }

  // Signs in the bends, on posts, and nets where they are sharpest.
  for (const b of BOARDS) {
    const y = Math.min(...[-1, 1].map((k) => height(b.x + Math.cos(b.turn) * k * 1.3, b.z - Math.sin(b.turn) * k * 1.3))), c = Math.cos(b.turn), s = Math.sin(b.turn), on = (u: number, w: number, z: number) => v(b.x + u * c + z * s, y + w, b.z - u * s + z * c), kit = new Kit();
    prints.add('arrows', (u, w) => on((u - 0.5) * BOARD.wide, 0.95 + w * BOARD.high, 0.03), undefined, b.way < 0);
    kit.add('timber', slab(BOARD.wide, BOARD.high, 0.04, 0, 0.95 + BOARD.high / 2, 0, 0x4d453a)); for (const x of [-1.25, 1.25]) kit.add('timber', rod(0.055, v(x, -1, -0.075), v(x, 1.9, -0.075), OLD, 8, 0.05, true)); kit.snow(0, 0.95 + BOARD.high, 0, BOARD.wide * 0.96, 0.09, 0.07, b.s); yard.add(kit.root(9).move(new Matrix4().makeRotationY(b.turn).setPosition(b.x, y, b.z)));
  }
  root.add(netting(NETS.map(({ from, to, side }) => { const n = Math.round((to - from) / 1.4); return Array.from({ length: n + 1 }, (_, k) => {
    const s = from + ((to - from) * k) / n, at = side * (bank(s, side).edge + NET), p = pointAt(s, at), y = height(p.x, p.z), post = k % 2 === 0, low = v(p.x, y - 0.05, p.z), high = v(p.x, y + (post ? 1.5 : 1.42), p.z);
    if (post) poles.add('plain', rod(0.03, v(p.x, y - 0.6, p.z), v(p.x, y + 1.62, p.z), (k / 2) % 2 ? WHITE : RED, 7, 0.028, true)); return { low, high, long: s - from };
  }); })));
  // Pads on the snow wall, in a row right where one would hit it. Outside a bend there is more room than along its middle.
  for (const { mid, way, radius } of BENDS) if (radius < 25) for (let k = -4; k <= 4; k++) {
    const side = -way, s = mid + 4 + (k * 2.42) / (1 + 13 / radius), p = pointAt(s, side * (bank(s, side).edge + 0.4)), face = Math.atan2(p.tz * side, -p.tx * side), y = height(p.x, p.z) - 0.22, c = Math.cos(face), i = Math.sin(face), kit = new Kit(); kit.add('plain', block(2.36, 1.05, 0.5, 0, 0.5, 0, k % 2 ? RED : WHITE, 0.09)); kit.snow(0, 1.02, 0, 2.2, 0.42, 0.07, k); yard.add(kit.root(9).move(new Matrix4().makeRotationY(face).setPosition(p.x, y, p.z)));
    if (k % 2 === 0) prints.add('pad', (u, w) => v(p.x + (u - 0.5) * 2.15 * c + 0.256 * i, y + 0.12 + w * 0.76, p.z - (u - 0.5) * 2.15 * i + 0.256 * c));
  }
  // Two crossed poles behind each stone that stops a scooter: it is low, and one comes fast.
  for (const o of course.OBSTACLES) { const p = pointAt(o.s, o.side), q = Math.sign(o.side), x = o.x + o.ox * 0.35, z = o.z + o.oz * 0.35, y = height(o.x, o.z), k = [p.tz, -p.tx] as const; for (const e of [1, -1]) { const at = (h: number, w: number) => v(x + k[0] * w * e + p.tx * 0.05 * e, y + h, z + k[1] * w * e + p.tz * 0.05 * e); poles.add('plain', rod(0.045, at(0, -0.62), at(1.75, 0.35), 0xd9c08a, 8, 0.043), rod(0.047, at(1.75, 0.35), at(2.7, 0.876), e * q > 0 ? RED : ORANGE, 8, 0.045, true)); } }
  yard.add(poles.root(9)); await breathe();

  FENCES.forEach(([a, b, c, d], n) => yard.add(fence(a, b, c, d, height, n))); yard.add(power(POWER, height, thin)); HOLES.forEach(([x, z], n) => yard.add(hole(x, height(x, z), z, n))); await yard.build(noise, root); const high = await airy.build(noise); for (const o of high.children) o.castShadow = false; root.add(high);
  { const o = new Mesh(mergeGeometries(thin.parts.get('plain')!)!, new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })); o.name = 'lines'; root.add(o); }
  root.add(prints.build());

  // Poles along the whole trail: one thing to draw.
  { const g = mergeGeometries(marker())!, o = new InstancedMesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), MARKERS.length); MARKERS.forEach(({ x, z }, n) => o.setMatrixAt(n, new Matrix4().compose(v(x, height(x, z), z), new Quaternion().setFromAxisAngle(v(Math.cos(n * 2.4), 0, Math.sin(n * 2.4)), 0.02 + random() * 0.07), new Vector3(1, 1, 1)))); o.castShadow = o.receiveShadow = true; o.name = 'markers'; root.add(o); }
  const cloth = clothMaterial(); root.add(flags.build(cloth.material));

  const flights: Flight[] = []; for (const [x, z, count, high] of [[-10, 82, 8, 13], [62, 120, 9, 19], [140, 108, 6, 12], [-96, 118, 6, 11], [-46, -100, 4, 44]] as const) for (let n = 0; n < count; n++) flights.push({ x: x + (random() - 0.5) * 30, z: z + (random() - 0.5) * 20, r: 7 + random() * 14, y: high + (random() - 0.5) * 7, speed: (random() < 0.5 ? -1 : 1) * (6 + random() * 3), phase: random() * 6.3 });
  const air = new Air(flights); air.root.userData.moves = true; root.add(air.root);
  const warm = village.smoke.filter((_, n) => n % 3 === 0).slice(0, 7), smoke = warm.length ? plumes(warm, noise) : null; if (smoke) root.add(smoke.root);

  return { root, update(time, eye, tall) { air.update(time, eye, tall); made.update?.(eye, tall); cloth.time.value = time; if (turning.children[0]) turning.children[0].rotation.z = -time * 5.2; smoke?.update(time, tall); } };
}

/** Boards with names on a post, one above the other, each with its tip where it points. */
function signs(prints: Prints, yard: Yard, at: Matrix4, names: readonly Print[]) {
  const kit = new Kit(); names.forEach((name, k) => {
    const y = 2.38 - k * 0.42, W = 1.95, H = 0.34, back = k % 2 === 1, x0 = back ? -W + 0.35 : -0.35, tip = back ? -1 : 1, turn = (k - 0.5) * 0.24, m = new Matrix4().makeRotationY(turn).setPosition(0, y, 0.12).premultiply(at);
    // Printed on both sides. On a board that points to the left the red tip is mirrored, and its name is not: it stands on the plain part.
    const flat = (u: number, w: number, z: number) => v(x0 + u * W, (w - 0.5) * H, z).applyMatrix4(m), edge = [[0, 0], [0.9, 0], [1, 0.5], [0.9, 1], [0, 1]] as const;
    for (const s of [1, -1]) { const ahead = s * tip > 0, u = (a: number) => (tip > 0 ? a : 1 - a); if (ahead) prints.add(name, (a, w) => flat(u(a), w, s * 0.022), edge); else { const line = [[0.1, 0], [1, 0], [1, 1], [0.1, 1], [0, 0.5]] as const; prints.add(name, (a, w) => flat(u(1 - a), w, s * 0.022), line); } }
    kit.add('timber', slab(W * 0.9, H, 0.036, x0 + W * (tip > 0 ? 0.45 : 0.55), 0, 0, 0x6d5436).applyMatrix4(new Matrix4().makeRotationY(turn).setPosition(0, y, 0.12))); kit.snow(x0 + W / 2, y + H / 2, 0.12, W * 0.7, 0.05, 0.04, k);
  }); yard.add(kit.root(9).move(at));
}

/** Thin smoke from a few chimneys, bent over by the wind: soft squares that grow and fade. */
function plumes(from: readonly Vector3[], noise: Texture): { root: Object3D; update(time: number, tall: number): void } {
  const EACH = 22, time = shared(0), tall = shared(800), n = from.length * EACH, base = new Float32Array(n * 3), own = new Float32Array(n * 2); for (let k = 0; k < n; k++) { const p = from[Math.floor(k / EACH)]!; base.set([p.x, p.y, p.z], k * 3); own.set([(k % EACH) / EACH + Math.floor(k / EACH) * 0.37, (k * 0.618) % 1], k * 2); }
  const seed = attribute<'vec2'>('own', 'vec2'), age = whole(fract(time.mul(0.085).add(seed.x)) as Node<'float'>), old = fract(time.mul(0.085).add(seed.x)).toVar(), sway = seed.y.sub(0.5).mul(old).mul(2.4);
  const place = attribute<'vec3'>('base', 'vec3').add(vec3(WIND.x, 0, WIND.z).mul(old.mul(old).mul(9).add(old.mul(4)))).add(vec3(sway.mul(-WIND.z), old.mul(6.5).sub(old.mul(old).mul(2.6)).add(sway.mul(0.4)), sway.mul(WIND.x))), view = cameraViewMatrix.mul(vec4(place, 1));
  const r = length(inPoint.sub(0.5)).mul(2), curl = texture(noise, inPoint.mul(0.23).add(whole(seed.y as unknown as Node<'float'>))).r, body = smoothstep(0, 0.75, r.oneMinus().add(curl.sub(0.55).mul(1.3)));
  const root = cloud({ base: new InstancedBufferAttribute(base, 3), own: new InstancedBufferAttribute(own, 2) }, 3, { view, size: tall.mul(0.8).mul(old.mul(2.9).add(0.4)).div(max(float(0.5), view.z.negate())), colour: shownOf(vec3(0.62, 0.66, 0.73)), alpha: body.mul(smoothstep(0, 0.05, age)).mul(age.oneMinus().pow(1.6)).mul(0.34) as Node<'float'>, least: 0.004 });
  root.userData.moves = true; root.name = 'smoke'; return { root, update(t, high) { time.value = t; tall.value = high; } };
}
