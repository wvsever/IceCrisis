/// <reference path="./meshopt.d.ts" />
import { BufferAttribute, BufferGeometry, Color, Data3DTexture, DoubleSide, LinearFilter, MathUtils, MeshStandardMaterial, RepeatWrapping, RGBAFormat, SkinnedMesh, Sphere, Vector3, Vector4, type Camera, type Group, type Object3D } from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { attribute, cameraViewMatrix, diffuseColor, float, Fn, fwidth, If, instanceIndex, materialNormal, materialRoughness, max, mix, normalize, normalLocal, normalView, normalViewGeometry, normalWorldGeometry, positionGeometry, positionLocal, positionViewDirection, positionWorld, property, smoothstep, tangentGeometry, tangentLocal, tangentView, texture, texture3D, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import { FINE } from '../contracts/layers.ts';
import { NOW } from '../tsl/light-now.ts';
import { MeshStandardNodeMaterial, PhysicalLightingModel, type Node, type NodeBuilder } from 'three/webgpu';
import { furBases } from './fur-base.ts';
import { keptLean } from './lean.ts';
import { Fur, FUR } from './simulated-fur.ts';
import type { Walker } from '../sim/walker.ts';

type F = Node<'float'>; type V3 = Node<'vec3'>; type V4 = Node<'vec4'>;
const { clamp } = MathUtils;
/** Wait for this before the first `Coat`: what thins out the skin below the layers of hair. Not awaited here, as a game in one classic script cannot load such a file. */
export const coatReady: Promise<void> = MeshoptSimplifier.ready;

/** Storm from 0 to 1, told by the stage: snow gathers on the bears, and there is less sun to come through their hair. `snow` is the light that the ground sends up: that of the hour, unless a game with a light of its own sets it. */
export const weather: { storm: number; snow: Color | null } = { storm: 0, snow: null };
const dull = uniform(0).onRenderUpdate(() => weather.storm) as unknown as F, sent = new Vector3(), fromSnow = uniform(sent).onRenderUpdate(() => { const { snow } = weather; return snow ? sent.set(snow.r, snow.g, snow.b) : sent.copy((NOW.cover as unknown as { value: Vector3 }).value); }) as unknown as V3;

/** Metres of the model that the cube of fine hair covers, and hairs along its edge. */
const TILE = 0.085, HAIRS = 20;
/** Metres of the model between two places where a tuft is read along its hair. */
const TUFT = 0.012;
/** A repeating cube, cut by the skin: every ball in it is a hair. R: how far it reaches. G: 1 in the middle of a tuft of hairs. B: a shade for each tuft. */
function hairField(size = 64): Data3DTexture {
  let seed = 1907; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, data = new Uint8Array(size ** 3 * 4), near = new Float32Array(size ** 3).fill(9);
  const balls = (count: number, radius: number, visit: (texel: number, way: number, ball: number) => void) => {
    const cell = size / count, r = radius * cell;
    for (let n = 0; n < count ** 3; n++) {
      const x = ((n % count) + random()) * cell, y = ((Math.floor(n / count) % count) + random()) * cell, z = (Math.floor(n / count ** 2) + random()) * cell;
      for (let k = Math.ceil(z - r); k <= z + r; k++) for (let j = Math.ceil(y - r); j <= y + r; j++) for (let i = Math.ceil(x - r); i <= x + r; i++) { const d = Math.hypot(i - x, j - y, k - z) / r; if (d < 1) visit((((k + size) % size) * size + ((j + size) % size)) * size + ((i + size) % size), d, n); }
    }
  };
  const long = Array.from({ length: HAIRS ** 3 }, () => 0.5 + 0.5 * random()), shade = Array.from({ length: 5 ** 3 }, random);
  balls(HAIRS, 0.95, (t, d, n) => { data[t * 4] = Math.max(data[t * 4]!, 255 * long[n]! * Math.sqrt(1 - d * d)); });
  balls(5, 1.4, (t, d, n) => { if (d < near[t]!) { data[t * 4 + 1] = 255 * Math.min(1, (near[t]! - d) * 1.5); near[t] = d; data[t * 4 + 2] = 255 * shade[n]!; } else data[t * 4 + 1] = Math.min(data[t * 4 + 1]!, 255 * Math.min(1, (d - near[t]!) * 1.5)); });
  const t = new Data3DTexture(data, size, size, size); t.format = RGBAFormat; t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.magFilter = t.minFilter = LinearFilter; t.needsUpdate = true; return t;
}

/**
 * How open each place of the skin is, measured once in the pose of the model: to the sky (z), and to the snow at its feet (w). X is how high its hair stands.
 * Belly and the insides of the legs get their shade from this. Rays walk through a coarse block model of the bear.
 */
function openness(skin: BufferGeometry): BufferAttribute {
  const p = skin.attributes.position!, n = skin.attributes.normal!, cell = 0.022, key = (x: number, y: number, z: number) => (((x / cell + 64) | 0) << 13) | (((y / cell + 8) | 0) << 7) | ((z / cell + 64) | 0), solid = new Uint8Array(1 << 20), { uv1, uv2 } = skin.attributes, out = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) solid[key(p.getX(i), p.getY(i), p.getZ(i))] = 1;
  const rays = Array.from({ length: 40 }, (_, k) => { const y = 1 - (2 * k + 1) / 40, r = Math.sqrt(1 - y * y), a = k * 2.39996; return [r * Math.cos(a), y, r * Math.sin(a)] as const; });
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i); let up = 0, sky = 0, down = 0, snow = 0;
    for (const [a, b, c] of rays) {
      const w = a * nx + b * ny + c * nz; if (w < 0.12) continue; let free = 1;
      for (let d = 0.05; d < 0.5; d += 0.02) { const h = y + b * d; if (h < 0) break; if (solid[key(x + a * d + nx * 0.012, h + ny * 0.012, z + c * d + nz * 0.012)]) { free = Math.min(1, d * 1.2); break; } }
      if (b > 0) { up += w; sky += w * free; }
      // Snow right under the belly lies in the shade of the bear itself.
      else { const d = y / Math.max(0.05, -b), fx = x + a * d, fz = z + c * d; down += w; snow += w * free * (d > 3 ? 1 : 0.35 + 0.65 * clamp(Math.max(Math.abs(fx) / 0.3, Math.abs(fz) / 0.55) - 0.5, 0, 1)); }
    }
    out.set([Math.max(0, uv1!.getX(i) * nx + uv1!.getY(i) * ny + uv2!.getX(i) * nz), 0, up ? sky / up : 1, down ? snow / down : 1], i * 4);
  }
  return new BufferAttribute(out, 4);
}
/** Which way the hair lies, as a tangent that is bent with the skin. W is how far it leans, and the length of `normal` stays 1. */
function groomed(skin: BufferGeometry): BufferAttribute {
  const { normal: n, uv1: a, uv2: b } = skin.attributes, out = new Float32Array(n!.count * 4), up = new Vector3(), hair = new Vector3(), all = new Float32Array(n!.count * 3);
  for (let i = 0; i < n!.count; i++) all.set([a!.getX(i), a!.getY(i), b!.getX(i)], i * 3); const kept = keptLean(skin.attributes.position!, n!, all, skin.index!.array);
  for (let i = 0; i < n!.count; i++) { up.fromBufferAttribute(n as BufferAttribute, i); hair.set(a!.getX(i), a!.getY(i), b!.getX(i)); hair.addScaledVector(up, -hair.dot(up)); const lean = hair.length(); if (lean < 1e-5) hair.set(up.y, -up.x, 0).addScaledVector(up, 0); hair.normalize(); out.set([hair.x, hair.y, hair.z, lean * kept[i]!], i * 4); }
  return new BufferAttribute(out, 4);
}
/** The loose locks are flat cards. They take their light, their shade and the lie of the hair from the skin they grow on. */
function rooted(cards: BufferGeometry, skin: BufferGeometry): BufferGeometry {
  const p = skin.attributes.position!, q = cards.attributes.position!, cell = 0.03, cells = new Map<string, number[]>(), at = (x: number, y: number, z: number) => [Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)] as const, g = new BufferGeometry();
  for (let i = 0; i < p.count; i++) { const k = at(p.getX(i), p.getY(i), p.getZ(i)).join(), c = cells.get(k); if (c) c.push(i); else cells.set(k, [i]); }
  const take = { normal: 3, tangent: 4, coat: 4 } as const, made = Object.fromEntries(Object.entries(take).map(([k, size]) => [k, new Float32Array(q.count * size)])) as Record<keyof typeof take, Float32Array>;
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), y = q.getY(i), z = q.getZ(i), [a, b, c] = at(x, y, z); let best = 0, least = Infinity;
    for (let reach = 1; reach < 4 && least === Infinity; reach++) for (let u = -reach; u <= reach; u++) for (let v = -reach; v <= reach; v++) for (let w = -reach; w <= reach; w++) for (const k of cells.get(`${a + u},${b + v},${c + w}`) ?? []) { const d = (p.getX(k) - x) ** 2 + (p.getY(k) - y) ** 2 + (p.getZ(k) - z) ** 2; if (d < least) { least = d; best = k; } }
    for (const k of ['normal', 'tangent', 'coat'] as const) for (let c = 0; c < take[k]; c++) made[k][i * take[k] + c] = skin.attributes[k]!.getComponent(best, c);
  }
  for (const name of ['position', 'uv', 'skinIndex', 'skinWeight']) g.setAttribute(name, cards.attributes[name]!);
  for (const k of ['normal', 'tangent', 'coat'] as const) g.setAttribute(k, new BufferAttribute(made[k], take[k])); return g.setIndex(cards.index);
}

/** What the colour of the coat hands on to its light: height in the coat, how much is hair and not bare skin, how open it lies, wetness, snow. */
const seen = { tip: property('float', 'coatTip') as unknown as F, hair: property('float', 'coatHair') as unknown as F, gap: property('float', 'coatGap') as unknown as F, wet: property('float', 'coatWet') as unknown as F, snow: property('float', 'coatSnow') as unknown as F, sky: property('float', 'coatSky') as unknown as F, ground: property('float', 'coatGround') as unknown as F };
type Direct = Parameters<PhysicalLightingModel['direct']>[0];
/** Light in a white coat: it goes round the body inside the hair, glides along the strands, and comes through the tips from behind. */
class CoatLight extends PhysicalLightingModel {
  private readonly along: V3 | null;
  constructor(along: V3 | null) { super(); this.along = along; }
  override direct(data: Direct, builder: NodeBuilder) {
    const l = data.lightDirection as V3, light = data.lightColor as V3, into = data.reflectedLight as unknown as Record<'directDiffuse' | 'directSpecular', V3>, v = positionViewDirection as unknown as V3, n = normalView as unknown as V3, { tip, hair, gap, wet, snow } = seen;
    const plain = vec3(0).toVar(), shine = vec3(0).toVar(); super.direct({ ...data, reflectedLight: { ...data.reflectedLight, directDiffuse: plain, directSpecular: shine } }, builder);
    const nl = n.dot(l).toVar(), nv = n.dot(v).clamp(0, 1).toVar(), body = (diffuseColor.rgb as V3).div(Math.PI);
    const soft = nl.add(0.22).div(1.22).clamp(0, 1).toVar(), tl = this.along ? this.along.dot(l).toVar() : float(0), across = tl.mul(tl).oneMinus().max(0).sqrt();
    const lit = soft.mul(mix(1, across, 0.3)).mul(gap.mul(1.2).sub(0.28));
    // Seen against the sun, the outermost hair glows.
    const against = v.dot(l).negate().clamp(0, 1), rim = nv.oneMinus().pow(2.2), through = against.mul(against).mul(rim).mul(tip).mul(mix(3, 1, wet)).mul(snow.mul(0.6).oneMinus()).mul(dull.mul(0.7).oneMinus());
    into.directDiffuse.addAssign(mix(plain, light.mul(body).mul(lit.add(through)), hair));
    const strands = this.along ? Fn(() => {
      const t = this.along!, h = l.add(v).normalize().toVar(), lobe = (lift: number, power: F) => { const th = normalize(t.add(n.mul(lift))).dot(h).toVar(); return th.mul(th).oneMinus().max(1e-4).pow(power).mul(smoothstep(-0.9, 0, th)); };
      return lobe(-0.12, mix(14, 60, wet)).mul(mix(0.035, 0.2, wet)).add(lobe(0.2, float(6)).mul(0.03)).mul(nl.mul(1.5).add(0.2).clamp(0, 1)).mul(gap);
    })() : float(0);
    into.directSpecular.addAssign(mix(shine, light.mul(strands).mul(snow.oneMinus()), hair));
  }
  override indirect(builder: NodeBuilder) {
    super.indirect(builder);
    const { reflectedLight: r } = (builder as unknown as { context: { reflectedLight: Record<'indirectDiffuse' | 'indirectSpecular', V3> } }).context, { hair, gap, wet, snow, sky, ground } = seen;
    const up = (normalView as unknown as V3).transformDirection(cameraViewMatrix.transpose()).y, body = (diffuseColor.rgb as V3).div(Math.PI);
    // Pale hair passes most light on, so its hollows are never black.
    const hollow = mix(0.4, 0.88, gap).mul(mix(0.22, 1, sky)).toVar();
    r.indirectDiffuse.mulAssign(mix(sky.mul(0.6).add(0.4), hollow, hair).mul(mix(1, vec3(0.93, 1, 1.08), hair.mul(sky.oneMinus()))));
    // Light from the snow around the paws.
    r.indirectDiffuse.addAssign(body.mul(fromSnow).mul(up.mul(-0.5).add(0.5)).mul(ground.mul(ground)).mul(mix(0.6, 1, gap)).mul(dull.mul(0.45).oneMinus()));
    r.indirectSpecular.mulAssign(mix(sky, mix(0.18, 1, wet).mul(snow.oneMinus()).mul(sky).mul(gap), hair));
  }
}
class CoatMaterial extends MeshStandardNodeMaterial { along: V3 | null = null; override setupLightingModel() { return new CoatLight(this.along); } }

/** What water and snow have done to a bear: how wet, up to which height of the model, snow on its back, snow on its legs. */
const state = uniform(new Vector4()).onObjectUpdate(({ object }) => object?.userData.coat as Vector4) as unknown as V4;
const layers = uniform(1).onObjectUpdate(({ object }) => Math.max(1, (object as unknown as { count?: number }).count ?? 1)) as unknown as F;

type Part = 'skin' | 'shell' | 'lock';
/** One recipe for the skin, the layers of hair on it and its loose locks, so they are one coat. */
function coatMaterial(source: MeshStandardMaterial, part: Part, field: Data3DTexture): CoatMaterial {
  const m = new CoatMaterial(); MeshStandardMaterial.prototype.copy.call(m, source); m.envMapIntensity = 0.62; m.alphaTest = 0; m.metalness = 0; m.metalnessMap = m.aoMap = null;
  // Limits, as at the rim of a triangle values run past those of its corners, which would show as dark dots.
  const skin = part === 'skin', shell = part === 'shell', lock = part === 'lock', own = attribute('coat', 'vec4') as unknown as V4, open = varying(own.zw).clamp(0, 1), rest = varying(positionGeometry), wetAt = state.x.mul(smoothstep(state.y.sub(0.05), state.y.add(0.06), positionGeometry.y).oneMinus()), wet = varying(wetAt).clamp(0, 1);
  const standAt = own.x, stand = varying(standAt).max(0), out = normalLocal.normalize();
  const at = shell ? float(instanceIndex).div(layers).oneMinus() : float(1), h = varying(at).clamp(0, 1);
  if (shell) {
    // Wet hair lies down on the body.
    m.normalMap = null; m.positionNode = positionLocal.add(out.mul(standAt.mul(1.35).mul(at).mul(wetAt.mul(0.55).oneMinus()).add(smoothstep(0.006, 0.014, standAt).mul(0.002)))).add(tangentLocal.mul(tangentGeometry.w).mul(at.pow(1.5)).mul(1.25));
  } else if (lock) { m.side = DoubleSide; m.positionNode = positionLocal.sub(out.mul(wetAt.mul(0.02).mul(uv().y.oneMinus()))); }
  else {
    // Under long hair the skin lies a little lower, because the simpler skin that the layers follow cuts through it here and there where a joint bends.
    m.positionNode = positionLocal.sub(out.mul(standAt.mul(0.4).min(0.008))); m.shadowSide = DoubleSide; m.castShadowPositionNode = positionLocal.add(out.mul(standAt.mul(0.6)));
  }
  if (!skin) { m.alphaToCoverage = true; m.along = normalize(varying((tangentView as unknown as V3).add(normalViewGeometry.mul(0.4)))) as unknown as V3; }
  // Inner hair looks its shadow up where the coat throws it, or it would lie in the shadow of its own tips.
  m.receivedShadowPositionNode = positionWorld.add(normalWorldGeometry.mul(varying(standAt).mul(1.4).mul(h.oneMinus()).add(0.02)));

  const lie = shell ? normalize(varying(tangentGeometry.xyz)) as unknown as V3 : null;
  const relief = property('float', 'coatRelief') as unknown as F;
  m.colorNode = Fn(() => {
    // The level of the pictures follows from the size of a pixel on the bear. Left to the graphics card, their seams would show as dark dots.
    const pixel = fwidth(rest).length().toVar(), detail = pixel.mul(420).max(1).log2(), painted = (lock ? texture(source.map!, uv()) : texture(source.map!, uv()).level(detail) as unknown as V4).rgb.toVar(), fine = smoothstep(0.0012, 0.0055, pixel).oneMinus().toVar(), tufted = smoothstep(0.004, 0.014, pixel).oneMinus().toVar(), p = rest.div(TILE), a = texture3D(field, p).level(float(0)).toVar(), wide = texture3D(field, p.mul(0.31)).level(float(0)).toVar();
    const long = smoothstep(0.005, 0.018, stand).toVar(), some = smoothstep(0.002, 0.009, stand).toVar();
    // Dark skin has no hair: nose, lips and pads. Dark dots where the hair is long are only seams of the picture.
    const furred = smoothstep(0.003, 0.009, stand).toVar(), light = smoothstep(0.12, shell ? 0.5 : 0.36, painted.r).max(furred).toVar(), hair = lock ? float(1) : smoothstep(0.0005, 0.003, stand).mul(light).toVar();
    // The model brings the shade between its broad locks. They part more when wet. Short hair has none, or the seams of the picture would show.
    const locks = lock ? wide.g : mix(0.7, smoothstep(0.52, 0.98, texture(source.aoMap!, uv()).level(detail.sub(1).max(0)).r), long).toVar(),  tuft = float(0.62).toVar(), alpha = float(1).toVar();
    // Hairs that are smaller than a point give way to the tufts that they stand in, and only those, further off, to an even coat. A tuft is long the way the hair lies.
    if (shell) If(tufted.mul(fine.oneMinus()).greaterThan(0), () => {
      const q = p.mul(0.31), step = lie!.mul(TUFT * 0.31 / TILE), beside = (k: number) => texture3D(field, q.add(step.mul(k))).level(float(0)).r;
      tuft.assign(mix(0.62, wide.r.add(beside(1)).add(beside(-1)).div(3).sub(0.55).mul(1.9).add(0.62).clamp(0.1, 1), tufted.mul(some)));
    });
    const reach = mix(tuft, a.r, fine).toVar();
    seen.tip.assign(h); seen.hair.assign(hair); seen.wet.assign(wet); seen.sky.assign(open.x); seen.ground.assign(open.y); relief.assign(0);
    if (shell) {
      const parted = mix(0.42, 0.72, wet).mul(long), top = locks.oneMinus().mul(parted).oneMinus().mul(wide.g.oneMinus().mul(0.22).mul(long).oneMinus()).toVar();
      // Along the outline the longest of many hairs decide how far the coat reaches.
      const edge = (normalViewGeometry as unknown as V3).dot(positionViewDirection).abs().oneMinus().pow(3).mul(0.3), tall = reach.mul(0.75).add(0.3).add(edge).mul(top).toVar();
      alpha.assign(smoothstep(h.sub(0.09), h.add(0.09), tall).mul(hair)); alpha.lessThan(0.06).discard();
      seen.gap.assign(mix(0.42, 1, smoothstep(0.1, 1, h.div(top.max(0.2)).mul(0.62).add(locks.mul(0.38))).mul(tuft.sub(0.62).mul(some).mul(wet.mul(0.5).add(0.5)).add(1)))); relief.assign(locks.sub(0.6).add(tuft.sub(0.62).mul(wet.mul(0.1).add(0.8))).mul(long));
    } else if (lock) {
      const way = uv().y.oneMinus(), c = (texture(source.map!, uv()) as unknown as V4).a; alpha.assign(smoothstep(0.22, 0.6, c).mul(smoothstep(0, 0.12, way))); alpha.lessThan(0.06).discard();
      seen.tip.assign(way); seen.gap.assign(mix(0.5, 1, way.mul(0.7).add(0.3)));
    } else seen.gap.assign(mix(1, mix(0.8, 0.5, long).mul(mix(0.7, 1, locks)), hair));
    // Painted cream, seen as white hair: ivory at the root, nearly clear at the tip, each tuft its own shade.
    const pale = max(painted.r, max(painted.g, painted.b)), tone = mix(0.5, a.b, fine).mul(0.5).add(wide.b.mul(0.5)).sub(0.5).mul(0.1).add(1), ivory = mix(vec3(0.74, 0.62, 0.47), vec3(0.8, 0.74, 0.645), seen.tip).mul(tone).mul(mix(vec3(1, 0.95, 0.87), vec3(1), locks));
    const c = mix(painted, mix(painted, ivory, smoothstep(0.3, 0.62, pale).max(furred).mul(furred.mul(0.13).add(0.85))), hair).toVar(), soaked = wet.mul(smoothstep(0.34, 0.02, positionWorld.y).mul(0.5).add(0.5));
    c.mulAssign(mix(vec3(1), mix(vec3(0.33, 0.29, 0.24), vec3(0.66, 0.62, 0.56), locks), soaked));
    // Water draws the hairs of a tuft together into a point, and the darker, yellower roots show between them.
    if (shell) c.mulAssign(mix(vec3(1), mix(vec3(0.72, 0.66, 0.56), vec3(1.08, 1.07, 1.05), smoothstep(0.3, 0.8, tuft)), wet.mul(tufted).mul(fine.oneMinus()).mul(some.mul(0.35).add(long.mul(0.65)))));
    // Snow stays where the back is level, in patches at first, and between the hairs of legs that wade through it.
    const level = smoothstep(0.35, 0.8, normalWorldGeometry.y), patch = wide.r.mul(0.5).add(locks.mul(0.2)).add(a.r.mul(0.3)).toVar(), lies = smoothstep(state.z.oneMinus().sub(0.18), state.z.oneMinus().add(0.22), patch.mul(level)).mul(state.z.mul(3).clamp(0, 1)), legs = state.w.mul(smoothstep(0.17, 0.03, rest.y)).mul(smoothstep(0.35, 0.6, patch)).mul(0.8);
    seen.snow.assign(max(lies, legs).mul(wet.oneMinus()).mul(hair).mul(smoothstep(0.35, 0.75, seen.tip)).clamp(0, 0.95)); seen.gap.assign(mix(seen.gap, 1, seen.snow.mul(0.6)));
    c.assign(mix(c, vec3(0.9, 0.94, 0.98), seen.snow)); return vec4(c, alpha);
  })();
  m.roughnessNode = mix(materialRoughness, mix(mix(0.92, 0.42, wet), 0.95, seen.snow), seen.hair);
  m.normalNode = Fn(() => { const n = (lock || shell ? normalize(normalViewGeometry) : materialNormal) as unknown as V3; return m.along ? normalize(n.add((m.along as V3).mul(relief.mul(0.95).add(0.08)))) : n; })();
  return m;
}

/** The same skin with fewer triangles, on the same corners, for where they are all smaller than a point of the picture. */
function thinned(skin: BufferGeometry, triangles: number): BufferGeometry {
  const { position: p, normal: n } = skin.attributes, at = new Float32Array(p!.count * 3), way = new Float32Array(p!.count * 3), g = new BufferGeometry();
  for (let i = 0; i < p!.count; i++) { at.set([p!.getX(i), p!.getY(i), p!.getZ(i)], i * 3); way.set([n!.getX(i), n!.getY(i), n!.getZ(i)], i * 3); }
  const [index] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(skin.index!.array), at, 3, way, 3, [0.4, 0.4, 0.4], null, triangles * 3, 1);
  for (const [name, a] of Object.entries(skin.attributes)) g.setAttribute(name, a); return g.setIndex(new BufferAttribute(Uint16Array.from(index), 1));
}

interface Kit { skin: CoatMaterial; shell: CoatMaterial; lock: CoatMaterial; bare: BufferGeometry; plain: BufferGeometry; layer: BufferGeometry; cards: BufferGeometry }
/** All bears of a model share the materials and shapes of their coat; they are made once. */
const kits = new WeakMap<BufferGeometry, Kit>();
function kitOf(skin: SkinnedMesh, cards: SkinnedMesh): Kit {
  let kit = kits.get(skin.geometry); if (kit) return kit;
  const field = hairField(), bare = new BufferGeometry(), own = openness(skin.geometry), whole = skin.material as MeshStandardMaterial;
  for (const name of ['position', 'normal', 'uv', 'tangent', 'skinIndex', 'skinWeight']) bare.setAttribute(name, skin.geometry.attributes[name]!); bare.setIndex(skin.geometry.index).setAttribute('coat', own);
  // A shape may read eight attributes at most, so the layers get a list of their own.
  const lie = groomed(skin.geometry), from = new BufferGeometry(), layer = new BufferGeometry().setIndex(furBases(skin.geometry, [5200], true)[0]!.index);
  for (const name of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight', 'coat']) layer.setAttribute(name, bare.attributes[name]!); layer.setAttribute('tangent', lie);
  for (const name of ['position', 'normal', 'tangent', 'coat']) from.setAttribute(name, layer.attributes[name]!);
  kit = { skin: coatMaterial(whole, 'skin', field), shell: coatMaterial(whole, 'shell', field), lock: coatMaterial(cards.material as MeshStandardMaterial, 'lock', field), bare, plain: thinned(bare, 9000), layer, cards: rooted(cards.geometry, from) };
  kits.set(skin.geometry, kit); return kit;
}

/** Coats of simulated locks at once, for the bears that are watched, and how near they are drawn, in metres. From further away locks are speckled, and the layers look better. */
export const SIMULATED = { most: 1, reach: 5 };
let simulated = 0;
const DRY = 20, GATHER = 40, eye = new Vector3(), here = new Vector3();
/** The coat of one bear, which remembers water and snow. Layers of hair that could not be told apart from afar are left out. */
export class Coat {
  /** Wetness, up to which height, snow on the back, snow on the legs. */ readonly state = new Vector4(0, 0, 0, 0);
  private readonly body: Group; private readonly shell: SkinnedMesh; private readonly plain: SkinnedMesh; private from = 'ground';
  /** `closely` is for the bear that is watched all the time. */ closely: boolean;
  /** Locks that swing, for close by; null without WebGPU or when there are enough. */ readonly locks: Fur | null = null;
  /** `root` is what the body stands in, when it may have simulated locks. */
  constructor(body: Group, size: number, closely: boolean, root: Object3D | null = null, /** The one that gets the most locks; there may be one. */ mine = true) {
    this.closely = closely; this.body = body; let skin!: SkinnedMesh, cards!: SkinnedMesh;
    body.traverse((o: Object3D) => { if (!(o instanceof SkinnedMesh)) return; const { name } = o.material as MeshStandardMaterial; if (name === 'bear-coat') skin = o; else if (name === 'bear-fur') cards = o; });
    const locks = root && closely && FUR.on && simulated < SIMULATED.most ? new Fur(root, skin, size, mine, true) : null;
    if (locks) { this.locks = locks; locks.reach = SIMULATED.reach; simulated++; }
    const kit = kitOf(skin, cards), far = (camera: Camera) => eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(here.setFromMatrixPosition(body.matrixWorld)) / size;
    const shell = this.shell = new SkinnedMesh(kit.layer, kit.shell); shell.name = 'coat'; shell.bind(skin.skeleton, skin.bindMatrix); skin.parent!.add(shell); shell.layers.set(FINE); cards.layers.set(FINE); skin.layers.set(FINE);
    // The mirror, the shadow and the view from afar get the simpler skin, and no eyes and claws of their own.
    const plain = this.plain = new SkinnedMesh(kit.plain, kit.skin); plain.name = 'plain'; plain.bind(skin.skeleton, skin.bindMatrix); skin.parent!.add(plain); plain.layers.enable(FINE);
    body.traverse((o) => { if (o instanceof SkinnedMesh && o !== plain) { o.castShadow = false; o.layers.set(FINE); } });
    skin.geometry = kit.bare; skin.material = kit.skin; cards.geometry = kit.cards; cards.material = kit.lock; cards.visible = true;
    for (const o of [skin, cards, shell, plain]) { o.userData.coat = this.state; o.receiveShadow = true; o.castShadow = o === plain; }
    // One ball around the bear in any pose, so that it is not drawn behind the camera. Left alone, three.js measures the pose it happens to have.
    skin.geometry.computeBoundingSphere(); const { center, radius } = skin.geometry.boundingSphere!; for (const o of [skin, cards, shell, plain]) { o.boundingSphere = new Sphere(center.clone(), radius * 1.6); o.frustumCulled = true; }
    // After the marks in the snow, so those never lie over its paws.
    body.traverse((o) => { o.renderOrder = 0.7; });
    if (locks) for (const o of [locks.mesh, locks.below!]) { o.visible = false; o.castShadow = false; o.layers.set(FINE); o.renderOrder = 0.7; }
    // How many layers there are is settled just before the bear is drawn: about one for each half pixel of the depth of its coat.
    const count = (o: Object3D, n: number) => { (o as Object3D & { count: number }).count = n; }; count(shell, 24); count(cards, 1); count(plain, 1);
    shell.onBeforeRender = (_r, _s, camera) => { const d = far(camera); count(shell, d > 42 || locks?.mesh.visible ? 0 : Math.round(clamp((this.closely ? 135 : 110) / d, 3, 28))); };
    // The sun looks from farther away than that.
    const AFAR = 14; skin.onBeforeRender = (_r, _s, camera) => count(skin, far(camera) > AFAR || locks?.mesh.visible ? 0 : 1);
    plain.onBeforeRender = (_r, _s, camera) => count(plain, camera.layers.isEnabled(FINE) && far(camera) <= AFAR ? 0 : 1);
    // Claws and the inside of the mouth are smaller than a point of the screen from here on.
    body.traverse((o) => { if (o instanceof SkinnedMesh && ['bear-claw', 'bear-mouth'].includes((o.material as MeshStandardMaterial).name)) o.onBeforeRender = (_r, _s, camera) => count(o, far(camera) > 32 ? 0 : 1); });
    cards.onBeforeRender = (_r, _s, camera) => count(cards, far(camera) > 22 || locks?.mesh.visible ? 0 : 1);
  }
  /** What the picture before this one showed: layers of hair, or locks. */
  get drawn() { const near = this.locks?.mesh.visible; return { layers: near ? 0 : (this.shell as SkinnedMesh & { count: number }).count, locks: near ? this.locks!.count : 0 }; }
  /** `height` is that of the water along the bear, measured in the model from its paws. */
  update(w: Walker, height: number, seconds: number) {
    const s = this.state, speed = Math.hypot(w.vx, w.vz), swims = w.mode === 'swim' || w.mode === 'out', { storm } = weather;
    if (swims) { s.x = Math.min(1, s.x + seconds * 4); s.y = Math.max(s.y, this.from === 'air' ? 1 : Math.min(1, height)); s.z = Math.max(0, s.z - seconds * 0.5); s.w = Math.max(0, s.w - seconds * 3); }
    else {
      // It drains and dries from the back down.
      s.x = Math.max(0, s.x - seconds / DRY); s.y = s.x ? Math.max(0.3, s.y - (seconds * 0.7) / DRY) : 0;
      s.z = clamp(s.z + seconds * (storm > 0.15 ? (storm / GATHER) * (1 - s.x) * (1 - Math.min(0.8, speed / 8)) : -0.02) - (this.from === 'air' && w.mode === 'ground' ? 0.05 : 0), 0, 0.75); s.w = clamp(s.w + seconds * (w.mode === 'ground' ? speed * 0.02 - 0.01 : 0), 0, 1 - s.x);
    }
    this.from = w.mode; if (this.locks) { this.locks.feel(seconds); this.locks.setCoatWeather(s.x, s.y, s.z); }
  }
  /** The skeletons of this bear are all that belongs to it alone. */
  dispose() { if (this.locks) { this.locks.dispose(); this.locks.mesh.removeFromParent(); this.locks.below!.removeFromParent(); simulated--; } this.body.traverse((o) => { if (o instanceof SkinnedMesh) o.skeleton.dispose(); }); this.shell.removeFromParent(); this.plain.removeFromParent(); }
}
