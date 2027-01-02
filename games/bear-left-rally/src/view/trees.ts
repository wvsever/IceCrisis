/**
 * The woods of a stage, drawn from the trees of the rules: each stands where its body stands. Which tree it is, how old, how straight and how much snow it bears is of the picture alone, and follows from its place.
 * Close by a tree has all its branches, farther off the light shape, and from about 115 m it is a picture of itself. One fades into the next, so nothing jumps. They move a little in the wind, and more in a gust.
 */
import { BufferAttribute, CustomBlending, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, Sphere, SrcColorFactor, Vector3, ZeroFactor, type BufferGeometry, type DataTexture } from 'three';
import { abs, atan, attribute, cameraPosition, cos, cross, dFdx, dFdy, dot, float, Fn, fract, frontFacing, fwidth, length, max, mix, normalize, positionGeometry, positionView, positionWorld, pow, screenCoordinate, select, sign, sin, smoothstep, step, texture, transformNormalToView, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, type Node } from 'three/webgpu';
import { rolling, smooth } from '../../../../arctic-engine/core/rolling.ts';
import { NOW } from '../../../../arctic-engine/sky/light.ts';
import type { Rgb } from '../../../../arctic-engine/sky/state.ts';
import type { CourseId } from '../sim/courses.ts';
import type { Body } from '../sim/solid.ts';
import { EDGE, leaves, smaller, textureOf, whole, WHOLE } from './tree-pictures.ts';
import { chance, OF, reachOf, SHAPES } from './tree-shapes.ts';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>; type V4 = Node<'vec4'>;

/** Of a wood: which share are pines and birches, the rest being spruces; and between which heights on the stage birches take over from all others, as they do below the line where trees end. */
interface Wood { pine: number; birch: number; up?: readonly [from: number, to: number] }
const WOODS: Partial<Record<CourseId, Wood>> = {
  finnskogen: { pine: 0.2, birch: 0.07 }, gudbrandsdalen: { pine: 0.22, birch: 0.16, up: [52, 90] }, mjosa: { pine: 0.2, birch: 0.2 }, trollstigen: { pine: 0.12, birch: 0.35, up: [16, 38] },
  // In the west birch and pine grow by themselves; spruces are mostly planted.
  vallavik: { pine: 0.34, birch: 0.3 }, 'vallavik-rv13': { pine: 0.34, birch: 0.42, up: [380, 520] }, 'trollstigen-rv63': { pine: 0.04, birch: 0.66, up: [50, 130] },
  // Above the Geirangerfjord birch covers the slopes, with pine on the dry ledges, and higher up birch alone.
  ornevegen: { pine: 0.3, birch: 0.6, up: [350, 520] },
  // By the open sea in Lofoten there is hardly anything but low birch.
  hamnoy: { pine: 0.03, birch: 0.9, up: [-20, 30] },
  // Nor here; a few low pines were planted for shelter.
  'atlantic-road': { pine: 0.05, birch: 0.92 },
  // On Senja birch grows from the shore up the slopes, lower the higher it stands, with a few planted spruces by the farms.
  bergsbotn: { pine: 0.02, birch: 0.95, up: [40, 220] },
};
/** One tree of the picture: its foot, its height, how wide for that height, and the number of its shape. */
export interface Tree { x: number; y: number; z: number; tall: number; wide: number; turn: number; lean: number; seed: number; shape: number }
/** What stands for a body of the rules. */
export function treeOf(id: CourseId, b: Body, ground: number): Tree {
  const wood = WOODS[id] ?? { pine: 0.15, birch: 0.15 }, rnd = (salt: number) => chance(b.id, salt), up = wood.up ? smooth(...wood.up, ground + 14 * (rnd(1) - 0.5)) : 0, birch = wood.birch + (1 - wood.birch) * up;
  // Birches stand together, and so do pines, on the drier places.
  const clump = (salt: number) => Math.min(1, Math.max(0, (rolling(b.x * 0.021, b.z * 0.021, salt) - 0.5) * 2.2 + 0.5)) * 0.65 + rnd(salt) * 0.35, sort = clump(83) < birch || up > 0.97 ? 'birch' : clump(84) < wood.pine / Math.max(0.01, 1 - wood.birch) ? 'pine' : 'spruce', { first, many } = OF[sort];
  const old = b.top - ground; let n = Math.floor(rnd(3) * many), tall = old * (0.78 + 0.44 * rnd(4)), wide = 0.86 + 0.34 * rnd(5), lean = 0.05 * rnd(6) ** 2;
  // A young spruce is dense down to the ground. A pine that is young is low and wide; a birch gets no higher than it does up there.
  if (sort === 'spruce' && old < 7) { n = rnd(3) < 0.7 ? 2 : 0; wide *= 1.08; } if (sort === 'spruce' && old > 12 && rnd(7) < 0.5) n = 1;
  if (sort === 'birch') { tall = Math.min(tall, 3 + (1 - 0.45 * up) * 6.5 * (0.55 + 0.45 * rnd(8))); wide = 0.9 + 0.35 * rnd(5); lean = 0.03 + 0.13 * rnd(6); } if (sort === 'pine') { n = old < 7.5 ? 2 : rnd(3) < 0.85 ? Math.floor(rnd(3) / 0.425) : 2; tall = Math.max(4.2, tall); wide = 0.9 + 0.35 * rnd(5); lean = 0.07 * rnd(6); }
  return { x: b.x, y: ground - 0.06, z: b.z, tall, wide, turn: rnd(9) * 6.2832, lean, seed: rnd(10), shape: first + n };
}

/** Metres from the eye over which the full shape gives way to the light one, and that to the picture. */
export const CHANGES = [[36, 48], [104, 128]] as const;
/** Each tree changes a little earlier or later than its neighbour. */ const APART = 8;
/** Metres beside each other that share one piece of pictures, and how far the eye goes before the lists are made anew. */ const SQUARE = 160, STEP = 3;

interface Shared { near: DataTexture; far: DataTexture; eye: { value: Vector3 }; time: { value: number }; blow: { value: number }; wind: { value: Vector3 }; sun: { value: Vector3 } }
/** `level`: 0 full, 1 light, 2 a picture. */
function skin({ near, far, eye, time, blow, wind, sun }: Shared, level: 0 | 1 | 2, load: number) {
  const m = new MeshPhysicalNodeMaterial({ side: DoubleSide, roughness: 0.92, metalness: 0 }); m.alphaToCoverage = true; /* Needles lie every way: seen towards the sun they do not shine like one flat leaf. */ m.specularIntensity = 0.15;
  const stand = attribute('stand', 'vec4') as unknown as V4, look = attribute('look', 'vec4') as unknown as V4, E = eye as unknown as V3, T = time as unknown as F, B = blow as unknown as F, W = wind as unknown as V3, seed = look.w, own = positionGeometry as unknown as V3, card = level === 2;
  const away = varying(length(stand.xz.sub(E.xz)).add(seed.sub(0.5).mul(APART))) as unknown as F, tall = stand.w, c = cos(look.y), s = sin(look.y), h = own.y;
  const flat = normalize(E.xz.sub(stand.xz)) as unknown as V2, right = vec2(flat.y, flat.x.negate()) as unknown as V2;
  const spread = (card ? right.mul(own.x.mul(WHOLE.wide)) : vec2(own.x.mul(c).add(own.z.mul(s)), own.z.mul(c).sub(own.x.mul(s)))) as unknown as V2, leans = vec2(cos(seed.mul(61)), sin(seed.mul(61))).mul(look.z).mul(h);
  const phase = seed.mul(40).add(stand.x.mul(0.05)), high = max(h, 0), sways = high.mul(high).mul(B.mul(0.035).add(sin(T.mul(1.25).add(phase)).mul(B.mul(0.014).add(0.0022))));
  const loose = card ? float(0) : (attribute('kind', 'vec4') as unknown as V4).w.mul(sin(T.mul(3.4).add(phase).add(own.x.mul(23)).add(h.mul(31)))).mul(B.mul(0.005).add(0.0007));
  const there = vec3(spread.x.mul(look.x).add(leans.x).add(W.x.mul(sways)), h.add(loose), spread.y.mul(look.x).add(leans.y).add(W.z.mul(sways))).mul(tall).add(stand.xyz);
  // Who is out of the reach of this level has no size, and costs no points.
  const [[a0, a1], [b0, b1]] = CHANGES, from = level === 0 ? -1 : level === 1 ? a0 : b0, to = level === 0 ? a1 : level === 1 ? b1 : 1e9, shown = step(from, away).mul(step(away, to)); m.positionNode = mix(stand.xyz, there, shown) as unknown as typeof m.positionNode;
  const side = attribute('normal', 'vec3') as unknown as V3, normal = (card ? normalize(vec3(flat.x.mul(0.6).add(right.x.mul(own.x).mul(1.7)), 0.5, flat.y.mul(0.6).add(right.y.mul(own.x).mul(1.7)))) : vec3(side.x.mul(c).add(side.z.mul(s)), side.y, side.z.mul(c).sub(side.x.mul(s)))) as unknown as V3; m.normalNode = normalize(varying(transformNormalToView(normal))) as unknown as typeof m.normalNode;

  const grain = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189)) as unknown as F;
  // The picture that shows the side turned to the eye, or from behind its mirror image; between two of them one gives way to the other point by point. What size of the picture to read does not follow from that, so it is said.
  const sided = () => { const to = varying(atan(flat.x.mul(c).sub(flat.y.mul(s)), flat.x.mul(s).add(flat.y.mul(c))).mul(WHOLE.sides / Math.PI).add(WHOLE.sides * 2)) as unknown as F, n = to.add(fract(grain.mul(5.17)).sub(0.5).mul(0.05)).add(0.5).floor().mod(WHOLE.sides * 2).toVar() as unknown as F, slot = varying(attribute('shape', 'float')).round().mul(WHOLE.sides).add(n.mod(WHOLE.sides)).toVar() as unknown as F, on = uv() as unknown as V2, u = select(n.lessThan(WHOLE.sides), on.x, on.x.oneMinus()) as unknown as F, size = vec2(1 / WHOLE.across, 1 / WHOLE.down); return (texture(far, vec2(slot.mod(WHOLE.across).add(u).div(WHOLE.across), slot.div(WHOLE.across).floor().add(on.y.oneMinus()).div(WHOLE.down)) as never) as unknown as { grad(x: unknown, y: unknown): V4 }).grad(dFdx(on).mul(size), dFdy(on).mul(size)); };
  /* The last bit of the picture shows the foot of the tree above it, so it is left out. */ const inTile = () => { const t = sided().toVar() as unknown as V4; return vec4(t.rgb, t.a.mul(step((uv() as unknown as V2).y, 0.985))); };
  const tex = (card ? inTile() : texture(near, uv() as never)) as unknown as V4, kind = (card ? vec4(1, attribute('sort', 'float'), 0, 0) : attribute('kind', 'vec4')) as unknown as V4;
  // First the next one comes and then this one goes, so there never is a hole. Each covers more or fewer of the four samples of a point, and where that is not fine enough, one point more than the next.
  const comes = (from: number, to: number) => smoothstep(from, (from + to) / 2, away) as unknown as F, goes = (from: number, to: number) => smoothstep((from + to) / 2, to, away).oneMinus() as unknown as F, here = (level === 0 ? goes(a0, a1) : level === 1 ? comes(a0, a1).mul(goes(b0, b1)) : comes(b0, b1)).mul(1.25).sub(0.25).add(grain.mul(0.25)).clamp(0, 1) as unknown as F;
  const lit = NOW.sun as unknown as V3;
  const paint = Fn(() => {
    const t = tex.toVar(), /* At the rim of a thin stem the card looks beside the tile: what is there wholly stays so. */ soft = fwidth(t.a).mul(0.6).clamp(0.2, 0.48), cover = smoothstep(float(EDGE / 255).sub(soft), float(EDGE / 255).add(soft), t.a).toVar(); /* Of twigs and long needles thinner than a point, as much as there is of them. */ cover.assign(mix(cover, t.a.mul(card ? 1.25 : level ? 2 : 1.5).add(fract(grain.mul(7.31)).sub(0.5).mul(0.25)).clamp(0, 1), card ? step(0.75, kind.y) : step(0.25, kind.y).mul(step(0.54, kind.w)))); cover.mulAssign(here); cover.lessThan(0.06).discard();
    const light = kind.x, sort = kind.y, pineish = smoothstep(0.25, 0.45, sort).mul(smoothstep(0.75, 0.55, sort)), birchish = smoothstep(0.75, 0.95, sort), tone = fract(seed.mul(13.7));
    // Needles: each tree its own green, some grey with age, lighter and yellower at the tips.
    const dark = mix(vec3(0.014, 0.027, 0.013), vec3(0.02, 0.034, 0.022), pineish), pale = mix(mix(vec3(0.064, 0.1, 0.036), vec3(0.07, 0.098, 0.05), tone), vec3(0.085, 0.122, 0.066), pineish), needles = mix(dark, pale, t.r.mul(t.r.mul(0.5).add(0.5))).mul(fract(seed.mul(29)).mul(0.5).add(card ? 0.66 : 0.78));
    // Bark: grey-brown; of a pine red from the middle up; of a birch white, and its twigs the colour of plums.
    const up = card ? (uv() as unknown as V2).y : varying(h) as unknown as F, scaly = mix(vec3(0.17, 0.135, 0.11), vec3(0.37, 0.18, 0.095), pineish.mul(smoothstep(0.25, 0.6, up))), stem = card ? smoothstep(0.48, 0.62, t.r) : (smoothstep(0.5, 0.15, kind.w) as unknown as F), twig = mix(vec3(0.034, 0.026, 0.024), card ? vec3(0.112, 0.095, 0.092) : vec3(0.118, 0.09, 0.08), t.r.mul(1.4).add(card ? 0.3 : 0)), wood = mix(scaly.mul(t.r.mul(1.3).add(0.2)), mix(twig, vec3(0.64, 0.62, 0.58).mul(t.r), stem as unknown as F), birchish);
    // Snow only where it can lie: on the upper side, and where the tree bears that much.
    const much = float(load).mul(fract(seed.mul(5.3)).mul(0.55).add(0.6)).add(card ? mix(float(-0.04), 0.02, step(0.75, kind.y)) : 0), top = card ? float(1) : mix(1, select(frontFacing as unknown as Node<'bool'>, 1, 0) as unknown as F, kind.z), /* Afar, fine snow and needles lie in one point. */ snow = smoothstep(much.oneMinus().sub(card ? 0.14 : 0), much.oneMinus().add(0.22), t.g).mul(top);
    const shade = card ? float(0.84) : light.mul(0.72).add(0.28), colour = mix(mix(mix(needles, vec3(0.24, 0.23, 0.24), birchish), wood, mix(smoothstep(0.4, 0.85, t.b), t.b, birchish)), vec3(0.79, 0.83, 0.88).mul(t.r.mul(0.5).add(0.56)), snow).mul(shade);
    return vec4(colour, cover);
  })();
  m.colorNode = paint as unknown as typeof m.colorNode;
  // Needles and the rims of the snow let some light of the sun through to whoever looks towards it.
  const view = normalize((positionWorld as unknown as V3).sub(cameraPosition as unknown as V3)), glow = pow(max(dot(view, lit), 0), 5).mul(0.03).mul(kind.x.mul(kind.x)); m.emissiveNode = (sun as unknown as V3).mul(vec3(0.5, 0.75, 0.25)).mul(glow).mul(tex.r).mul(tex.b.oneMinus()).mul(tex.g.oneMinus().max(0.1)) as unknown as typeof m.emissiveNode;
  m.maskShadowNode = tex.a.greaterThan(mix(float(EDGE / 255), 0.3, step(0.25, kind.y))).and(here.greaterThan(0.5)) as unknown as typeof m.maskShadowNode; 
  if (level === 0) {
    // Close by, snow is not smooth: its heights in the picture tilt the light on it.
    m.normalNode = Fn(() => { const n = normalize(varying(transformNormalToView(normal))).toVar() as unknown as V3, px = dFdx(positionView).toVar() as unknown as V3, py = dFdy(positionView).toVar() as unknown as V3, a = cross(py, n).toVar() as unknown as V3, b = cross(n, px).toVar() as unknown as V3, size = dot(px, a).toVar() as unknown as F, high = tex.r.mul(smoothstep(0.55, 0.85, tex.g)).mul(smoothstep(26, 9, away)).mul(0.07).toVar() as unknown as F; return normalize(n.mul(abs(size)).sub(a.mul(dFdx(high)).add(b.mul(dFdy(high))).mul(sign(size)))); })() as unknown as typeof m.normalNode;
  }
  return m;
}

/** A list of trees on the graphics card that can be made anew. */
class Stand {
  readonly mesh: Mesh; private readonly geometry = new InstancedBufferGeometry(); private readonly stand: InstancedBufferAttribute; private readonly look: InstancedBufferAttribute; private readonly room: number;
  constructor(shape: BufferGeometry, room: number, m: MeshPhysicalNodeMaterial) {
    this.room = room; for (const [name, a] of Object.entries(shape.attributes)) this.geometry.setAttribute(name, a as BufferAttribute); if (shape.index) this.geometry.setIndex(shape.index);
    this.stand = new InstancedBufferAttribute(new Float32Array(room * 4), 4); this.look = new InstancedBufferAttribute(new Float32Array(room * 4), 4); this.geometry.setAttribute('stand', this.stand); this.geometry.setAttribute('look', this.look); this.geometry.instanceCount = 0;
    this.mesh = new Mesh(this.geometry, m); this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  moves() { this.stand.setUsage(DynamicDrawUsage); this.look.setUsage(DynamicDrawUsage); return this; }
  fill(list: readonly Tree[]) { const n = Math.min(this.room, list.length), a = this.stand.array, b = this.look.array; for (let k = 0; k < n; k++) { const t = list[k]!; a[k * 4] = t.x; a[k * 4 + 1] = t.y; a[k * 4 + 2] = t.z; a[k * 4 + 3] = t.tall; b[k * 4] = t.wide; b[k * 4 + 1] = t.turn; b[k * 4 + 2] = t.lean; b[k * 4 + 3] = t.seed; } this.geometry.instanceCount = n; this.mesh.visible = n > 0; this.stand.needsUpdate = this.look.needsUpdate = true; }
  also(name: string, data: Float32Array) { this.geometry.setAttribute(name, new InstancedBufferAttribute(data, 1)); return this; }
  within(s: Sphere) { this.geometry.boundingSphere = s; this.mesh.frustumCulled = true; }
  dispose() { this.geometry.dispose(); }
}

/** Where the real shadows end: to where the sun stands, half the width across that of the land around the car that has them, and half along it. `sky`: the light of the sky, which is all that falls into a shadow. `height`: of the ground. */
export interface Shades { readonly sky: Rgb; readonly sun: Vector3; readonly across: number; readonly along: number; height(x: number, z: number): number }
/** Metres from the eye over which the shadows in pictures fade, and how long one is at most. */ const DIM = [170, 320] as const, LONGEST = 34;
/** Beyond the land around the car that has real shadows, the shadow of each tree is its picture as the sun sees it, laid on the snow. All of them in one go: they cost two triangles each. */
export function shades(trees: readonly Tree[], reach: (shape: number) => number, far: DataTexture, eye: Shared['eye'], focus: Shared['eye'], { sun, sky, across, along, height }: Shades, dark: number): Mesh {
  const flat = Math.hypot(sun.x, sun.z), fx = sun.x / flat, fz = sun.z / flat, n = trees.length, foot = new Float32Array(n * 4), ends = new Float32Array(n * 4), what = new Float32Array(n * 4), { sides } = WHOLE;
  trees.forEach((t, k) => {
    const long = t.tall * WHOLE.high * flat / sun.y, shown = Math.min(1, LONGEST / long), part = Math.min(1, ((reach(t.shape) + 0.04) * 2) / WHOLE.wide), half = (t.tall * t.wide * WHOLE.wide * part) / 2, c = Math.cos(t.turn), s = Math.sin(t.turn), side = Math.floor((Math.atan2(fx * c - fz * s, fx * s + fz * c) * sides) / Math.PI + sides * 2 + 0.5) % (sides * 2);
    foot.set([t.x, t.z, half, long * shown], k * 4); what.set([t.shape * sides + (side % sides), side < sides ? part : -part, shown, 0], k * 4); [[-1, 0], [1, 0], [-1, 1], [1, 1]].forEach(([u, v], m) => { ends[k * 4 + m] = height(t.x + fz * u! * half - fx * v! * long * shown, t.z - fx * u! * half - fz * v! * long * shown); });
  });
  const g = new InstancedBufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setAttribute('foot', new InstancedBufferAttribute(foot, 4)); g.setAttribute('ends', new InstancedBufferAttribute(ends, 4)); g.setAttribute('what', new InstancedBufferAttribute(what, 4)); g.instanceCount = n;
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false, /* It takes a share of the light that is there, so dark asphalt gets darker and not blue. */ blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor }), F = attribute('foot', 'vec4') as unknown as V4, H = attribute('ends', 'vec4') as unknown as V4, K = attribute('what', 'vec4') as unknown as V4, own = positionGeometry as unknown as V3, E = eye as unknown as V3, C = focus as unknown as V3, u = own.x.mul(0.5).add(0.5), x = F.x.add(own.x.mul(F.z).mul(fz)).sub(own.y.mul(F.w).mul(fx)), z = F.y.sub(own.x.mul(F.z).mul(fx)).sub(own.y.mul(F.w).mul(fz)), away = length(F.xy.sub(E.xz)) as unknown as F;
  m.positionNode = mix(vec3(F.x, 0, F.y), vec3(x, mix(mix(H.x, H.y, u), mix(H.z, H.w, u), own.y).add(0.06).add(away.mul(0.0025)), z), step(away, DIM[1])) as unknown as typeof m.positionNode;
  const slot = varying(K.x).round() as unknown as F, at = varying(vec2(own.x.mul(K.y).mul(0.5).add(0.5), own.y.mul(K.z))) as unknown as V2, t = texture(far, vec2(slot.mod(WHOLE.across).add(at.x).div(WHOLE.across), slot.div(WHOLE.across).floor().add(at.y.oneMinus()).div(WHOLE.down)) as never).grad(dFdx(at).div(vec2(WHOLE.across, WHOLE.down)), dFdy(at).div(vec2(WHOLE.across, WHOLE.down))) as unknown as V4;
  // Only outside of the real ones, and not for ever.
  const from = varying(vec2(x.sub(C.x), z.sub(C.z))) as unknown as V2, over = max(abs(from.x.mul(fz).sub(from.y.mul(fx))).div(across), abs(from.x.mul(fx).add(from.y.mul(fz))).div(along)), cut = varying(own.y.mul(step(K.z, 0.999))) as unknown as F;
  const much = smoothstep(0.25, 0.75, t.a).mul(smoothstep(0.96, 1, over)).mul(smoothstep(DIM[1], DIM[0], varying(away))).mul(smoothstep(1, 0.6, cut)).mul(dark) as unknown as F; m.colorNode = mix(vec3(1, 1, 1), vec3(sky[0] * 0.5, sky[1] * 0.75, sky[2] * 0.85), much) as unknown as typeof m.colorNode;
  const mesh = new Mesh(g, m); mesh.name = 'shades'; mesh.frustumCulled = false; mesh.renderOrder = -1; return mesh;
}

/** Which trees are drawn full and light for an eye at a place: those of both where one gives way to the other. Pure. */
export function around(trees: readonly Tree[], x: number, z: number): readonly [Tree[][], Tree[][]] {
  const more = STEP + APART / 2, full: Tree[][] = SHAPES.map(() => []), light: Tree[][] = SHAPES.map(() => []); for (const t of trees) { const far = Math.hypot(t.x - x, t.z - z); if (far > CHANGES[1][1] + more) continue; if (far < CHANGES[0][1] + more) full[t.shape]!.push(t); if (far > CHANGES[0][0] - more) light[t.shape]!.push(t); } return [full, light];
}

export class Woods {
  readonly root = new Group(); readonly trees: readonly Tree[]; private readonly levels: readonly (readonly (Stand | null)[])[]; private readonly all: Stand[] = []; private readonly skins: MeshPhysicalNodeMaterial[]; private readonly shapes: BufferGeometry[] = []; private was: { x: number; z: number } | null = null;
  private readonly shared: Shared; private readonly focus = uniform(new Vector3()) as unknown as Shared['eye']; private readonly shades: Mesh | null = null;
  /** `wind`: where it blows to. `sun`: its light. */
  constructor(trees: readonly Tree[], wind: { readonly x: number; readonly z: number }, sun: Rgb, far: Shades | null = null, load = 0.8) {
    this.trees = trees; this.root.name = 'woods'; const used = new Set(trees.map((t) => t.shape)), full = SHAPES.map((s, n) => (used.has(n) ? s.make(true) : null)), light = SHAPES.map((s, n) => (used.has(n) ? s.make(false) : null)), first = leaves();
    const shared = this.shared = { near: textureOf(smaller(first, 8, 4, (n) => n > 15)), far: textureOf(smaller(whole(full, first), WHOLE.across, WHOLE.down, (n) => n >= OF.birch.first * WHOLE.sides)), eye: uniform(new Vector3()), time: uniform(0), blow: uniform(0), wind: uniform(new Vector3(wind.x, 0, wind.z)), sun: uniform(new Vector3(...sun)) } as unknown as Shared;
    this.skins = ([0, 1, 2] as const).map((l) => skin(shared, l, load)); const keep = (s: Stand, shade: boolean) => { s.mesh.castShadow = shade; s.mesh.receiveShadow = true; this.root.add(s.mesh); this.all.push(s); return s; };
    // No more of them can stand around the eye than stand in the densest place.
    const room = (n: number, l: number) => { let most = 0; const r = l ? CHANGES[1][1] + 12 : CHANGES[0][1] + 12, own = trees.filter((t) => t.shape === n); const cells = new Map<string, number>(); for (const t of own) { const k = `${Math.floor(t.x / r)},${Math.floor(t.z / r)}`; cells.set(k, (cells.get(k) ?? 0) + 1); } for (const k of cells.keys()) { const [i, j] = k.split(',').map(Number) as [number, number]; let sum = 0; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) sum += cells.get(`${i + a},${j + b}`) ?? 0; most = Math.max(most, sum); } return Math.max(1, most); };
    this.levels = [full, light].map((list, l) => list.map((g, n) => (g ? keep(new Stand(g, room(n, l), this.skins[l]!).moves(), true) : null))); this.shapes.push(...[...full, ...light].filter((g): g is BufferGeometry => !!g));
    // The pictures never change, so they stay where they are, in large squares.
    const plane = new InstancedBufferGeometry(), at: number[] = [], on: number[] = []; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const) { at.push(u - 0.5, WHOLE.low + v * (WHOLE.high - WHOLE.low), 0); on.push(u, v); } plane.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); plane.setAttribute('normal', new BufferAttribute(new Float32Array(18).fill(1), 3)); plane.setAttribute('uv', new BufferAttribute(new Float32Array(on), 2)); this.shapes.push(plane);
    const squares = new Map<string, Tree[]>(); for (const t of trees) { const k = `${Math.floor(t.x / SQUARE)},${Math.floor(t.z / SQUARE)}`, had = squares.get(k); if (had) had.push(t); else squares.set(k, [t]); }
    for (const list of squares.values()) { const s = keep(new Stand(plane, list.length, this.skins[2]!), false), ball = new Sphere().setFromPoints(list.map((t) => new Vector3(t.x, t.y, t.z))); ball.radius += 18; s.also('shape', Float32Array.from(list, (t) => t.shape)).also('sort', Float32Array.from(list, (t) => (t.shape >= OF.birch.first ? 1 : t.shape >= OF.pine.first ? 0.5 : 0))); s.fill(list); s.within(ball); }
    // A sun that is nearly down throws none that one can tell.
    if (far && far.sun.y > 0.1) { const reach = full.map((g) => (g ? reachOf(g) : 0)); this.root.add(this.shades = shades(trees, (n) => reach[n]!, shared.far, shared.eye, this.focus, far, 0.56)); }
  }
  /** `blow`: how hard it blows, 0 to 1. `focus`: what the real shadows lie around. */
  update(time: number, eye: Vector3, blow: number, focus = eye) {
    const { shared } = this; this.focus.value.copy(focus); shared.eye.value.copy(eye); shared.time.value = time; shared.blow.value = blow; if (this.was && Math.hypot(this.was.x - eye.x, this.was.z - eye.z) < STEP * 0.9) return; this.was = { x: eye.x, z: eye.z };
    around(this.trees, eye.x, eye.z).forEach((lists, l) => lists.forEach((list, n) => this.levels[l]![n]?.fill(list)));
  }
  dispose() { for (const s of this.all) s.dispose(); if (this.shades) { this.shades.geometry.dispose(); (this.shades.material as MeshBasicNodeMaterial).dispose(); } for (const g of this.shapes) g.dispose(); for (const m of this.skins) m.dispose(); this.shared.near.dispose(); this.shared.far.dispose(); this.root.clear(); }
}
