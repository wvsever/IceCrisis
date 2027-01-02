import { AlwaysDepth, Box3, Color, DepthTexture, Frustum, type HemisphereLight, LessEqualCompare, LinearFilter, Matrix4, NearestFilter, NoBlending, OrthographicCamera, PerspectiveCamera, RedFormat, RenderTarget, Scene, SkinnedMesh, Sphere, UnsignedIntType, Vector2, Vector3, Vector4, type Camera, type Material, type Mesh, type Object3D } from 'three';
import { LightsNode, NodeMaterial, QuadMesh, type WebGPURenderer } from 'three/webgpu';
import { diffuseBounceVisibility } from '../../../../arctic-engine/tsl/indirect.ts';
import { TURN, without } from './light-cull';
import { inDepth, plainSolid, SOLID, type Joint } from './light-joint';
import { place, toPicture } from './light-screen';
import { abs, bool, cameraViewMatrix, clamp, cos, cross, dFdx, dFdy, diffuseColor, dot, float, floor, Fn, fract, If, int, ivec2, length, Loop, max, mix, normalize, normalView, normalWorldGeometry, positionView, positionViewDirection, positionWorld, property, screenCoordinate, select, sign, sin, smoothstep, sqrt, step, texture, uniform, uniformArray, uv, vec2, vec3, vec4, type N } from './tsl';

/** The layer of what only throws shadows, such as the simple shapes of a landscape. Only the cameras of the shadows see it. */
export const SHADE = 5;
/** How many lamps shine at a time, and how many of them, the first ones, throw shadows. */
export const LAMPS = 8, THROWING = 2;
/** Half the width in metres of each part of the sun's shadow. The first is the only one with low graphics. */
const WIDE = [30, 7.5, 115] as const, /** In how many pictures each part is drawn once: what is far away hardly changes. */ EVERY = [2, 1, 6] as const, /** And in which of them first. */ FIRST = [0, 0, 3] as const, TILE = 2048, DEEP = 300;
/** Points along each side of the six pictures around a lamp; how near and how far it throws shadows. */
const FACE = 768, NEAR = 0.12, FAR = 17;

/** Pictures of the shadows. There is only ever one of each, whatever level is drawn. Only the depth counts; the colour is there because the renderer wants one. */
const sheet = (w: number, h: number) => { const depthTexture = new DepthTexture(w, h, UnsignedIntType); depthTexture.minFilter = depthTexture.magFilter = NearestFilter; return new RenderTarget(w, h, { format: RedFormat, depthTexture, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false }); };
const sunSheet = sheet(TILE * 2, TILE * 2), lampSheet = sheet(FACE * 3, FACE * 2 * THROWING);
/** The same with only what stands still, for the parts of the sun's shadow around her and for the lamps. A picture begins as a copy of these, and only what moves is added. */
const sunStill = sheet(TILE * 2, TILE), lampStill = sheet(FACE * 3, FACE * 2 * THROWING);
/** How far she goes before the sun's shadow follows her, as a part of its width: all that stands still is then drawn again. */
const STEP = 0.08;
/** A list of things out of the real scene that can be drawn by itself. They keep their real parents, so nothing in it may be moved. */
const shadowScene = () => Object.assign(new Scene(), { matrixWorldAutoUpdate: false });
const ONLY_DEPTH = { depthFunc: AlwaysDepth, depthWrite: true, blending: NoBlending, fog: false, lights: false, fragmentNode: vec4(0, 0, 0, 1) } as const;
/** What throws no shadow worth drawing: signs lie on what throws one already, light goes through glass and comes from bulbs, and the small parts of a bear lie within the shadow of its coat. */
const SLIGHT = /^(bulbs|(ship|room|station) signs|station clear|bear-(eye|mouth|claw))$/;
/** Whether something is still in its place. */
const same = ({ elements: a }: Matrix4, { elements: b }: Matrix4) => { for (let k = 0; k < 15; k++) if (Math.abs(a[k]! - b[k]!) > 0.004) return false; return true; };

/** What the light of the whole picture shares: every solid material and all particles read it. These are nodes; change their `value`. */
export const SHARE = {
  /** R: how open to the sky's light each point of the picture is; G: its distance in metres along the line of sight. */
  ao: place(), /** What reaches each point of the picture, worked out once for all materials. R: of the sun, G and B: of the two lamps that throw shadows. */ shade: place(), size: uniform(new Vector2(1, 1)),
  /** 1 with low graphics. */
  lite: uniform(0),
  /** 1 while a mirror's picture is drawn, where nobody sees how soft a shadow is. */
  quick: uniform(0),
  /** From the world to each part of the sun's shadow: x and y from 0 to 1 from its top left corner, z the depth. */
  cascade: WIDE.map(() => uniform(new Matrix4())),
  sunMap: texture(sunSheet.depthTexture!), lampMap: texture(lampSheet.depthTexture!),
  /** 0 where no sun gets to anything in sight, as deep in the ship. */
  sunIn: uniform(1),
  toSun: uniform(new Vector3(0, 1, 0)), sunColor: uniform(new Color(0, 0, 0)),
  /** Light from all around: from above and from below. */
  above: uniform(new Color(0, 0, 0)), below: uniform(new Color(0, 0, 0)),
  /** The lamps near her. W: 1 while the lamp shines; the colour includes the power. */
  lampAt: uniformArray(Array.from({ length: LAMPS }, () => new Vector4()), 'vec4'), lampColor: uniformArray(Array.from({ length: LAMPS }, () => new Color(0, 0, 0)), 'color'),
  /** How strong the shadows of the first lamps are. */
  lampShade: uniform(new Vector2()),
  prints: place(),
  /** Middle x and z, width of the map of prints in metres. */
  printAt: uniform(new Vector3(0, 0, 1)),
};

/** For particles and beams: 0 where a surface touches them and 1 where it is `metres` behind. `away`: their distance along the line of sight (minus z in view space), as a varying. */
export const softly = (metres: N, away: N): N => select(SHARE.lite.greaterThan(0.5), 1, clamp(SHARE.ao.sample(screenCoordinate.xy.div(SHARE.size)).level(0).g.sub(away).div(metres), 0, 1));
/** Noise that is even over small parts of the picture. */
export const lightGrain = (p: N): N => fract(float(52.9829189).mul(fract(dot(p, vec2(0.06711056, 0.00583715)))));
/** Points spread evenly over a disk. Each lies a fixed angle further than the last, so only the first needs a sine and a cosine, which are dear. */
const GOLDEN = 2.3999632, spun = (v: N, by: number): N => vec2(v.x.mul(Math.cos(by)).sub(v.y.mul(Math.sin(by))), v.x.mul(Math.sin(by)).add(v.y.mul(Math.cos(by))));
/** Calls `look` for the points from `from` up to `to` of `count`. `first`: the way to the point `from`. */
const disk = (from: N | number, to: N | number, count: N | number, first: N, look: (at: N) => void) => { const way = first.toVar(), share = float(1).div(float(count)).toVar(); Loop({ start: int(from), end: int(to), type: 'int' }, ({ i }: N) => { look(way.mul(sqrt(float(i).add(0.5).mul(share)))); way.assign(spun(way, GOLDEN)); }); };

// ---- The sun's shadow ----
/** WebGPU compares four points with the depth at once and mixes them; the other backend cannot also read the depth itself from such a picture, so it does that by hand. */
let compares = false;
/** Has to be called before anything is drawn. */
export function prepare(renderer: WebGPURenderer) {
  compares = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  const map = sunSheet.depthTexture!; map.compareFunction = compares ? LessEqualCompare : null; map.minFilter = map.magFilter = compares ? LinearFilter : NearestFilter;
}
const corner = (k: N): N => vec2(select(k.equal(1), 1, 0), select(k.equal(2), 1, 0));
/** The depth that is kept for a place in part `k` of the shadow. */
export const sunDepth = (k: N, at: N): N => SHARE.sunMap.load(ivec2(clamp(at, 0.0005, 0.9995).add(corner(k)).mul(TILE)));
/** How much of four neighbouring points of the map the sun reaches, mixed smoothly. */
const near = (k: N, at: N, z: N): N => {
  const place = clamp(at, 0.002, 0.998).add(corner(k)).mul(TILE);
  if (compares) return SHARE.sunMap.sample(place.div(TILE * 2)).compare(z);
  const q = place.sub(0.5).toVar(), f = fract(q), i = ivec2(floor(q)).toVar(), lit = (x: number, y: number) => step(z, SHARE.sunMap.load(i.add(ivec2(x, y))));
  return mix(mix(lit(0, 0), lit(1, 0), f.x), mix(lit(0, 1), lit(1, 1), f.x), f.y);
};
const partOf = (k: N, list: readonly number[]): N => select(k.equal(0), list[0], select(k.equal(1), list[1], list[2]));
const into = (k: N, p: N): N => select(k.equal(0), SHARE.cascade[0].mul(p), select(k.equal(1), SHARE.cascade[1].mul(p), SHARE.cascade[2].mul(p))).xyz;
const sunPart = Fn(([k, at, out, turn]: N[]) => {
  const wide = partOf(k, WIDE.map((w) => w * 2)).toVar(), texel = wide.div(TILE).toVar(), lean = clamp(dot(out, SHARE.toSun).oneMinus(), 0, 1);
  const p = into(k, vec4(at.add(out.mul(texel).mul(lean.mul(2.2).add(0.8))), 1)).toVar(); p.z.subAssign(texel.mul(0.6).add(0.012).div(DEEP));
  const lit = float(0).toVar(), blur = texel.mul(1.3).toVar(), first = vec2(cos(turn), sin(turn)).toVar();
  If(SHARE.lite.add(SHARE.quick).greaterThan(0.5), () => { disk(0, 4, 4, first, (q) => { lit.addAssign(near(k, p.xy.add(q.mul(texel).mul(1.6).div(wide)), p.z)); }); lit.mulAssign(0.25); }).Else(() => {
    const dark = bool(true).toVar(), full = bool(false).toVar();
    If(k.lessThan(2), () => { // The further the thing that throws the shadow, the softer its edge.
      const far = float(0).toVar(), hits = float(0).toVar(), reach = float(0.24).div(wide).toVar(), real = bool(false).toVar(), walls = float(0).toVar();
      // How the depth changes along the surface itself: a slope finds itself in the map, but that throws no shadow.
      const n = into(k, vec4(out, 0)).toVar(), up = n.z.mul(-DEEP).toVar(), slope = select(up.greaterThan(0.05), n.xy.mul(wide.mul(wide)).div(max(up, 0.05).mul(DEEP)), vec2(0)).toVar();
      disk(0, 8, 8, first, (q) => { const o = q.mul(reach).toVar(), d = sunDepth(k, p.xy.add(o)).toVar(); If(d.lessThan(p.z), () => { far.addAssign(p.z.sub(d)); hits.addAssign(1); If(d.lessThan(p.z.add(dot(slope, o))), () => { real.assign(true); walls.addAssign(1); }); }); });
      // Eight looks may miss the shadow of something narrow, such as a claw: one more right here.
      dark.assign(real); If(real.not(), () => { dark.assign(near(k, p.xy, p.z).lessThan(0.999)); }); full.assign(walls.greaterThan(7.5)); blur.assign(clamp(far.div(max(hits, 1)).mul(DEEP * 0.02), texel.mul(1.3), 0.24));
    });
    // Deep in a shadow all looks met something, and they went as wide as the edge of it can be.
    If(full, () => {}).ElseIf(dark, () => { const count = select(k.lessThan(2), int(16), int(8)).toVar(), soft = blur.div(wide).toVar(), look = (q: N) => { lit.addAssign(near(k, p.xy.add(q.mul(soft)), p.z)); };
      // The other backend takes seconds longer to make the programs with the shortcut in them.
      if (!compares) { disk(0, count, count, first, look); lit.divAssign(float(count)); return; }
      // The points along the rim first: where these agree, those within would too.
      const some = select(k.lessThan(2), int(6), int(4)).toVar(), inner = count.sub(some).toVar(); disk(inner, count, count, select(k.lessThan(2), spun(first, 10 * GOLDEN), spun(first, 4 * GOLDEN)), look);
      If(lit.lessThan(0.001).or(lit.greaterThan(float(some).sub(0.001))), () => { lit.divAssign(float(some)); }).Else(() => { disk(0, inner, count, first, look); lit.divAssign(float(count)); }); })
      .Else(() => { lit.assign(1); });
  });
  return lit;
}).setLayout({ name: 'sunPart', type: 'float', inputs: [{ name: 'k', type: 'int' }, { name: 'at', type: 'vec3' }, { name: 'out_', type: 'vec3' }, { name: 'turn', type: 'float' }] });
/** How much of the sun reaches a place on a surface that faces `out`. */
export const sunShade = Fn(([at, out]: N[]) => {
  const turn = lightGrain(screenCoordinate.xy).mul(6.2832).toVar(), edge = (n: number) => { const q = abs(SHARE.cascade[n].mul(vec4(at, 1)).xy.mul(2).sub(1)); return max(q.x, q.y); };
  const a = edge(0).toVar(), b = edge(1).toVar(), c = edge(2).toVar(), k = int(0).toVar(), next = int(-1).toVar(), over = float(0).toVar(), lit = float(1).toVar(), seen = bool(true).toVar();
  // Which part is the sharpest here, and into which it changes; -1 is into plain sunlight.
  If(SHARE.lite.greaterThan(0.5), () => { seen.assign(a.lessThan(0.98)); over.assign(smoothstep(0.85, 0.98, a)); })
    .ElseIf(b.lessThan(0.96), () => { k.assign(1); next.assign(0); over.assign(smoothstep(0.84, 0.96, b)); })
    .ElseIf(a.lessThan(0.98), () => { next.assign(2); over.assign(smoothstep(0.88, 0.98, a)); })
    .Else(() => { k.assign(2); seen.assign(c.lessThan(0.98)); over.assign(smoothstep(0.85, 0.98, c)); });
  If(seen, () => { lit.assign(sunPart(k, at, out, turn)); If(over.greaterThan(0), () => { const other = float(1).toVar(); If(next.greaterThanEqual(0), () => { other.assign(sunPart(next, at, out, turn)); }); lit.assign(mix(lit, other, over)); }); });
  return lit;
});
/** The same with four looks, for what the picture of the shadows does not know: in a mirror, with low graphics, and on things of a few points. */
const sunGlance = Fn(([at, out, turn]: N[]) => {
  const way = clamp(dot(out, SHARE.toSun).oneMinus(), 0, 1).mul(2.2).add(0.8).toVar(), lit = float(1).toVar(), p = vec3(0).toVar(), k = int(1).toVar(), wide = float(0).toVar(), edge = () => { const q = abs(p.xy.mul(2).sub(1)); return max(q.x, q.y); };
  const to = (n: number) => { const texel = (WIDE[n]! * 2) / TILE; k.assign(int(n)); wide.assign(WIDE[n]! * 2); p.assign(SHARE.cascade[n].mul(vec4(at.add(out.mul(way.mul(texel))), 1)).xyz); p.z.subAssign((texel * 0.6 + 0.012) / DEEP); };
  const low = SHARE.lite.greaterThan(0.5); to(1);
  If(low.or(edge().greaterThan(0.9)), () => { to(0); If(low.not().and(edge().greaterThan(0.93)), () => { to(2); }); });
  const rim = edge().toVar();
  If(rim.lessThan(0.98), () => {
    lit.assign(0); disk(0, 4, 4, vec2(cos(turn), sin(turn)), (q) => { lit.addAssign(near(k, p.xy.add(q.mul(1.6 / TILE)), p.z)); });
    lit.assign(mix(lit.mul(0.25), 1, smoothstep(0.85, 0.98, rim)));
  });
  return lit;
}).setLayout({ name: 'sunGlance', type: 'float', inputs: [{ name: 'at', type: 'vec3' }, { name: 'out_', type: 'vec3' }, { name: 'turn', type: 'float' }] });
/** Whether the sun reaches a place in the air: one look, only at the parts around her. */
export const sunReaches = (at: N, slack: number): N => {
  const a = SHARE.cascade[0].mul(vec4(at, 1)).xyz.toVar(), b = SHARE.cascade[1].mul(vec4(at, 1)).xyz.toVar(), close = max(abs(b.x.sub(0.5)), abs(b.y.sub(0.5))).lessThan(0.48).toVar();
  const p = select(close, b, a).toVar();
  return select(max(abs(a.x.sub(0.5)), abs(a.y.sub(0.5))).greaterThan(0.49), 1, step(p.z.sub(slack), sunDepth(select(close, int(1), int(0)), p.xy)));
};

// ---- The shadows of lamps ----
/** How far the light of lamp `n` gets in direction `q`: the six pictures around it lie in rows of three. */
const lampReach = (n: N, q: N): N => {
  const a = abs(q).toVar(), s = sign(q), face = int(0).toVar(), at = vec2(0).toVar(), most = float(1).toVar();
  If(a.x.greaterThanEqual(max(a.y, a.z)), () => { most.assign(a.x); face.assign(select(q.x.greaterThan(0), int(0), int(1))); at.assign(vec2(q.z.mul(s.x), q.y)); })
    .ElseIf(a.y.greaterThanEqual(a.z), () => { most.assign(a.y); face.assign(select(q.y.greaterThan(0), int(2), int(3))); at.assign(vec2(q.x.mul(s.y), q.z)); })
    .Else(() => { most.assign(a.z); face.assign(select(q.z.greaterThan(0), int(4), int(5))); at.assign(vec2(q.x.mul(s.z).negate(), q.y)); });
  const cell = vec2(float(face.mod(int(3))), float(face.div(int(3)).add(n.mul(int(2))))), spot = clamp(at.div(most).mul(vec2(0.5, -0.5)).add(0.5), 0.0005, 0.9995).add(cell).mul(FACE);
  return float(NEAR * FAR).div(float(FAR).sub(SHARE.lampMap.load(ivec2(spot)).mul(FAR - NEAR))).div(most);
};
/** A lamp has a size, so its shadows are sharp at the feet of things and wide far from them. `way`: from the lamp to the surface. */
const lampShade = Fn(([n, way, turn]: N[]) => {
  const l = length(way).toVar(), lit = float(1).toVar();
  If(l.lessThan(FAR).and(l.greaterThan(NEAR)), () => {
    const d = way.div(l).toVar(), t = normalize(cross(d, select(abs(d.x).greaterThan(0.7), vec3(0, 1, 0), vec3(1, 0, 0)))).toVar(), b = cross(d, t).toVar(), slack = l.mul(0.012).add(0.02).toVar(), blocked = float(0).toVar(), hits = float(0).toVar(), first = vec2(cos(turn), sin(turn)).toVar();
    const reach = (q: N, blur: N) => { const o = q.mul(blur).toVar(); return lampReach(n, normalize(d.add(t.mul(o.x)).add(b.mul(o.y))).toVar()).toVar(); };
    disk(0, 6, 6, first, (q) => { const r = reach(q, float(0.035)); If(r.lessThan(l.sub(slack)), () => { blocked.addAssign(r); hits.addAssign(1); }); });
    If(hits.greaterThan(0.5), () => {
      blocked.divAssign(hits); const blur = clamp(float(0.11).mul(l.sub(blocked)).div(max(blocked, 0.2)).div(l), 0.004, 0.06).toVar(); lit.assign(0);
      const look = (q: N) => { lit.addAssign(step(l.sub(slack), reach(q, blur))); };
      if (!compares) { disk(0, 10, 10, first, look); lit.divAssign(10); return; }
      disk(5, 10, 10, spun(first, 5 * GOLDEN), look); If(lit.lessThan(0.5).or(lit.greaterThan(4.5)), () => { lit.divAssign(5); }).Else(() => { disk(0, 5, 10, first, look); lit.divAssign(10); });
    });
  });
  return lit;
}).setLayout({ name: 'lampShade', type: 'float', inputs: [{ name: 'n', type: 'int' }, { name: 'way', type: 'vec3' }, { name: 'turn', type: 'float' }] });

/** For the picture of the shadows: how much of the sun and of each lamp that throws reaches a place on a surface that faces `out`. Where only its relief could face the light, it is worked out too. */
export const shadowsAt = (at: N, out: N): N => {
  const q = ivec2(screenCoordinate.xy).toVar(), all = vec3(1).toVar(), /* A quarter further from point to point, in squares of two: those four are mixed when this is brought up to the whole picture, so that no dots are left in a soft edge. */ turn = float(q.x.bitAnd(int(1)).add(q.y.bitAnd(int(1)).mul(2))).mul(Math.PI / 2).add(0.4).toVar();
  If(SHARE.sunColor.r.greaterThan(0), () => { all.x.assign(0); If(SHARE.sunIn.greaterThan(0.5).and(dot(out, SHARE.toSun).greaterThan(-0.7)), () => { all.x.assign(sunShade(at, out)); }); });
  for (let n = 0; n < THROWING; n++) {
    const lamp = SHARE.lampAt.element(int(n)).toVar(), way = at.sub(lamp.xyz).toVar(), far = length(way).toVar(), c = SHARE.lampColor.element(int(n));
    If(lamp.w.greaterThan(0).and((n ? SHARE.lampShade.y : SHARE.lampShade.x).greaterThan(0.01)).and(far.lessThan(FAR)).and(max(c.r, max(c.g, c.b)).mul(1.75).greaterThan(far.mul(far).add(0.75).mul(0.0008))).and(dot(out, way).lessThan(far.mul(0.7))), () => { (n ? all.z : all.y).assign(lampShade(int(n), way.add(out.mul(0.02)), turn)); });
  }
  return all;
};

// ---- Light on solid things ----
/** Whether a material finds its shadows in the picture of them: what lets light through or has holes is not in there. */
export const looksUp = (m: N): boolean => plainSolid(m);
/** What `SHARE.shade` holds for this point; below 0 where it knows nothing. */
const shadows: N = property('vec3', 'lightShadows');
/** Set by the solid material before the light is worked out: what is left of the sun between the rims of a print. */
export const printSun: N = property('float', 'printSun');
/** How open the point is; worked out with the lights, and used once more for the light from all around. */
export const lightOpen: N = property('float', 'lightOpen');
/** How open this point is, taken only from places in the picture that belong to the same surface. */
const openness = Fn((builder: N) => {
  const open = float(1).toVar(), looks = looksUp(builder.material), best = float(0.01).toVar(), where = ivec2(0).toVar(); shadows.assign(vec3(-1));
  If(SHARE.lite.lessThan(0.5), () => {
    const sum = float(0.0001).toVar(), all = float(0.0001).toVar(), z = positionView.z.negate().toVar(), slack = z.mul(0.012).add(0.07).toVar(), px = ivec2(screenCoordinate.xy).toVar(), most = ivec2(SHARE.size).sub(1).toVar();
    for (const [x, y] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const s = SHARE.ao.load(clamp(px.add(ivec2(x, y)), ivec2(0), most)).rg.toVar(), w = max(0, abs(s.g.sub(z)).div(slack).oneMinus()).mul(x || y ? 0.25 : 1).toVar(); sum.addAssign(s.r.mul(w)); all.addAssign(w); if (looks) If(w.greaterThan(best), () => { best.assign(w); where.assign(ivec2(x, y)); }); }
    open.assign(sum.div(all)); if (looks) If(best.greaterThan(0.01), () => { shadows.assign(SHARE.shade.load(clamp(px.add(where), ivec2(0), most)).rgb); });
  });
  return open;
});
export interface Reflected { directDiffuse: N; directSpecular: N }
/** What a light of its own, such as that of a room, gets to work with. */
export interface Shining { /** Adds a light: `to` it in the world, and its colour. */ light(to: N, color: N, into?: Reflected): void; /** Light from all around, times pi, that falls on the surface. */ irradiance: N; /** Light from all around that is mirrored: how much comes from a way in the world, blurred by a roughness. */ mirrored(at: (way: N, rough: N) => N): void; reflected: Reflected; /** Normal in the world. */ normal: N; open: N; fur: boolean; /** The shadows are in the picture of them. */ looks: boolean }

/** All light of the game. One node for every solid material, so that a lamp that goes on never needs a new shader. */
export class GameLights extends LightsNode {
  override get hasLights() { return true; }
  /** The lamps near her and the light from all around. A room has its own. */
  protected lamps({ light, irradiance, mirrored, normal, open, fur, looks }: Shining) {
    const own: Reflected = { directDiffuse: vec3(0).toVar(), directSpecular: vec3(0).toVar() }, turn = lightGrain(screenCoordinate.xy).mul(6.2832).toVar();
    const one = (n: N, shade: N | null, throwing = 0) => {
      const lamp = SHARE.lampAt.element(n).toVar();
      If(lamp.w.greaterThan(0), () => {
        const way = lamp.xyz.sub(positionWorld).toVar(), far = length(way).toVar();
        If(far.lessThan(FAR), () => {
          const cut = clamp(far.div(FAR).pow4().oneMinus(), 0, 1).toVar(), to = way.div(far).toVar(), lit = float(1).toVar();
          // Light falls with the square of the distance, but a lamp is not a point: nothing burns out right beside it.
          const color = SHARE.lampColor.element(n).mul(float(1.75).div(far.mul(far).add(0.75))).mul(cut.mul(cut)).toVar();
          // What faces away, or is too far for anyone to see it, gets nothing of it. Working that out is as dear as the light itself.
          If(dot(normalView, cameraViewMatrix.mul(vec4(to, 0)).xyz).greaterThan(0).and(max(color.r, max(color.g, color.b)).greaterThan(0.0008)), () => {
            if (shade) { if (looks) lit.assign(mix(1, abs(throwing ? shadows.z : shadows.y), shade)); else If(shade.greaterThan(0.01).and(SHARE.quick.lessThan(0.5)), () => { lit.assign(mix(1, lampShade(n, way.negate().add(normal.mul(0.02)), turn), shade)); }); }
            If(lit.greaterThan(0), () => { light(to, color.mul(lit), own); });
          });
        });
      });
    };
    for (let n = 0; n < THROWING; n++) one(int(n), n ? SHARE.lampShade.y : SHARE.lampShade.x, n);
    Loop({ start: int(THROWING), end: int(LAMPS), type: 'int' }, ({ i }: N) => one(i, null));
    this.corners(own, open, fur);
    irradiance.addAssign(mix(SHARE.below, SHARE.above, normalWorldOf(normalView).y.mul(0.5).add(0.5)));
    // Smooth things mirror it too, as three.js does for a HemisphereLight: its horizon is as sharp as they are smooth.
    mirrored((way, rough) => {
      const a = rough.mul(rough).toVar(), t = a.mul(2).div(a.add(1)).toVar(), y = way.y.toVar(), pixel = length(vec2(dFdx(y), dFdy(y))).mul(0.5).toVar(), wide = t.mul(t).mul(y.mul(y).oneMinus()).toVar(), edge = (d: N) => { const v = d.toVar(); return sqrt(v.mul(v).add(wide)); };
      return mix(SHARE.below, SHARE.above, clamp(y.div(max(edge(y.add(pixel)).add(edge(y.sub(pixel))), 2e-4)).add(0.5), 0, 1)).div(Math.PI);
    });
    return own;
  }
  /** Lamps that throw no shadow of their own still do not reach into corners. On fur they never drown its shading. */
  protected corners({ directDiffuse, directSpecular }: Reflected, open: N, fur: boolean) {
    directDiffuse.mulAssign(mix(0.45, 1, open)); directSpecular.mulAssign(mix(0.3, 1, open));
    if (!fur) return;
    const most = max(directDiffuse.r, max(directDiffuse.g, directDiffuse.b)).toVar();
    directDiffuse.mulAssign(mix(0.78, 1, smoothstep(0, 0.85, dot(normalView, positionViewDirection))).mul(0.82).div(most.mul(1.5).add(1)));
    directDiffuse.assign(mix(vec3(dot(directDiffuse, vec3(0.333))), directDiffuse, 0.75)); directSpecular.mulAssign(float(0.25).div(most.mul(2).add(1)));
  }
  // The types of three.js leave out what the renderer calls.
  setupLights(builder: N, lightNodes: N[]) {
    const { lightingModel, reflectedLight, irradiance } = builder.context, fur = builder.material.fur === true, looks = looksUp(builder.material), open = lightOpen, normal = normalWorldGeometry.toVar();
    lightOpen.assign(openness());
    const light = (to: N, color: N, into: Reflected = reflectedLight) => lightingModel.direct({ lightDirection: normalize(cameraViewMatrix.mul(vec4(to, 0)).xyz).toVar(), lightColor: color, lightNode: this, reflectedLight: into }, builder);
    const lamps = this.lamps({ light, irradiance, mirrored: (at) => lightingModel.indirectRadiance(at, builder), normal, open, fur, looks, reflected: reflectedLight });
    reflectedLight.directDiffuse.addAssign(lamps.directDiffuse); reflectedLight.directSpecular.addAssign(lamps.directSpecular);
    const sun = float(1).toVar(), facing = dot(normalView, cameraViewMatrix.mul(vec4(SHARE.toSun, 0)).xyz);
    if (builder.object.receiveShadow) If(facing.greaterThan(0).and(SHARE.sunColor.r.greaterThan(0)), () => { if (looks) { sun.assign(shadows.x); If(sun.lessThan(0), () => { sun.assign(sunGlance(positionWorld, normal, lightGrain(screenCoordinate.xy).mul(6.2832))); }); } else sun.assign(sunShade(positionWorld, normal)); });
    light(SHARE.toSun, SHARE.sunColor.mul(sun).mul(printSun).mul(mix(0.75, 1, open)));
    for (const n of lightNodes) n.build(builder); // The light of the sky.
  }
}
/** From view space to the world. */
export const normalWorldOf = (n: N): N => normalize(vec4(n, 0).mul(cameraViewMatrix).xyz);
export const LIGHTS = new GameLights();

/** What fur and hollows do to the light from all around, after it has been added up. */
export function shadeAround(builder: N) {
  const { reflectedLight } = builder.context, open = lightOpen, tone = max(diffuseColor.rgb, vec3(0)).toVar(), facing = dot(normalView, positionViewDirection);
  // Light bounces between bright walls, so hollows in snow stay lighter than hollows in rust.
  reflectedLight.indirectDiffuse.mulAssign(diffuseBounceVisibility(open, tone));
  return { open, facing };
}

// ---- Drawing the shadows ----
/** Something that shines like a lamp of the scene. */
export interface Bulb { position: Vector3; color: Color; intensity: number; /** 0 to 1: how strong its shadow is. Only for the first ones. */ shade: number }

/** The ball that something lies in now, for what is drawn without asking whether it is in view, such as a bear whose bones move her: null when there is nothing of it. As `userData.whereabouts`. */
export type Whereabouts = () => Sphere | null;
/** Of something with bones: they are at most `thick` metres inside it. */
export function aroundBones(o: SkinnedMesh, thick = 0.5): Whereabouts {
  const ball = new Sphere(), box = new Box3(), at = new Vector3(); return () => { box.makeEmpty(); for (const b of o.skeleton.bones) box.expandByPoint(at.setFromMatrixPosition(b.matrixWorld)); box.getBoundingSphere(ball); ball.radius += thick; return ball; };
}

/** Draws the pictures of the shadows: the sun's in three parts that share one picture, sharp around her and still there on the horizon, and six around each lamp that throws. */
export class Shadows {
  private readonly parts = WIDE.map((w) => new OrthographicCamera(-w, w, w, -w, 1, 1 + DEEP));
  private readonly faces = ([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const).map(([x, y, z]) => { const c = new PerspectiveCamera(90, 1, NEAR, FAR); c.up.set(0, y ? 0 : 1, y ? 1 : 0); c.lookAt(x, y, z); return c; });
  /** Empties one part of a sheet: starting a picture anew would empty all of it. */
  private readonly wipe = new QuadMesh(Object.assign(new NodeMaterial(), { ...ONLY_DEPTH, depthNode: float(1) }));
  /** Puts what stands still into one part of a sheet. */
  private readonly cell = uniform(new Vector2()); private readonly copies = [[sunStill, TILE], [lampStill, FACE]].map(([from, size]) => new QuadMesh(Object.assign(new NodeMaterial(), { ...ONLY_DEPTH, depthNode: texture((from as RenderTarget).depthTexture!).load(ivec2(uv().add(this.cell).mul(size as number))) })));
  /** Where each part of the sun's shadow and each lamp was when what stands still was drawn, and which state of the world that shows. */
  private readonly drawnAt = WIDE.map(() => ({ at: new Vector3(Infinity), era: -1 })); private readonly lampAt = Array.from({ length: THROWING }, () => ({ at: new Vector3(Infinity), era: -1 })); private readonly sunAt = new Vector3();
  /** Everything that throws a shadow, where it was, and whether it was there. What moved once counts as moving from then on. */
  private readonly casters = new Map<Object3D, { at: Matrix4; shown: boolean; moves: boolean }>(); private era = 0; private seen = 0;
  private readonly still = shadowScene(); private readonly moving = shadowScene(); private readonly view = new Frustum(); private readonly both = new Matrix4(); /** Whether something moving was in each picture around the lamps. */ private readonly busy: boolean[] = [];
  /** Moving things that were drawn into the shadow of each lamp and into the middle part of the sun's, and where they were. */
  private readonly big = new Map<Object3D, Matrix4>(); private readonly nearLamp = Array.from({ length: THROWING }, () => new Map<Object3D, Matrix4>());
  /** What stands still and is drawn together. */ joints: readonly Joint[] = [];
  /** Around whom the shadow is sharp, and which way the camera looks. */
  readonly focus = new Vector3(); readonly ahead = new Vector3();
  private readonly plain = Object.assign(new NodeMaterial(), { isShadowPassMaterial: true, blending: NoBlending, fog: false, lights: false, colorNode: vec4(0, 0, 0, 1) });
  constructor(private readonly renderer: WebGPURenderer, private readonly scene: Scene) { for (const c of [...this.parts, ...this.faces]) { c.layers.enable(SOLID); c.layers.enable(SHADE); } SHARE.lampShade.value.set(0, 0); }

  /** There are new things that throw shadows. */
  look() { this.seen = 0; }
  /** Finds what moved, came or went since the last picture. Only then is what stands still drawn again. */
  private watch(all: boolean) {
    const { casters } = this; if (all || this.seen++ % 15 === 0) this.scene.traverse((o) => { if (o.castShadow && !casters.has(o) && !SLIGHT.test(((o as Mesh).material as Material | undefined)?.name ?? '')) { casters.set(o, { at: o.matrixWorld.clone(), shown: false, moves: o instanceof SkinnedMesh || o.userData.alive === true }); } });
    for (const [o, c] of casters) {
      let shown = o.castShadow; for (let p: Object3D | null = o; shown && p; p = p.parent) if (!p.visible) shown = false;
      const moved = !c.moves && !same(o.matrixWorld, c.at); if (moved) { c.moves = c.shown; c.at.copy(o.matrixWorld); } if ((moved || shown !== c.shown) && !(c.moves && !moved)) this.era++; c.shown = shown;
    }
    if (all) this.era++; // While a level is prepared everything is drawn into everything.
  }
  /** Puts what throws a shadow now into two lists, so that not every picture has to go through the whole scene. */
  private sort(all: boolean) {
    const still: Object3D[] = this.still.children = [], moving: Object3D[] = this.moving.children = [];
    for (const [o, { shown }] of this.casters) if (shown && !inDepth(o)) { if (all || !this.lively(o)) still.push(o); if (all || this.lively(o)) moving.push(o); }
    for (const { mesh } of this.joints) still.push(mesh);
  }
  /** Whether something that moves may be in the picture of a camera. */
  private touches(camera: Camera): boolean { const view = this.view.setFromProjectionMatrix(this.both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem); return this.moving.children.some((o) => (o.frustumCulled ? view.intersectsObject(o) : this.within(o))); }
  /** The same for what three.js always draws, if that says where it is. For the camera that was asked about last. */
  private within(o: Object3D): boolean { if (o.frustumCulled) return true; const ball = (o.userData.whereabouts as Whereabouts | undefined)?.(); return ball === undefined || ball !== null && this.view.intersectsSphere(ball); }
  /** What has to be drawn again for every picture: it moves, or its shape does. */
  private lively(o: Object3D): boolean { return !o.frustumCulled || o.userData.alive || o instanceof SkinnedMesh || (this.casters.get(o)?.moves ?? true); }

  /** `sun`: how the light of the sun and the lamps is now. `all`: also for lamps that throw no shadow now, so that the programs are there when one does. `dark`: no sun gets to where she is seen. */
  draw(sun: { toSun: Vector3; color: Color; intensity: number }, around: HemisphereLight, lamps: readonly Bulb[], all = false, dark = false) {
    SHARE.toSun.value.copy(sun.toSun); SHARE.sunColor.value.copy(sun.color).multiplyScalar(sun.intensity);
    SHARE.sunIn.value = dark ? 0 : 1; SHARE.above.value.copy(around.color).multiplyScalar(around.intensity); SHARE.below.value.copy(around.groundColor).multiplyScalar(around.intensity);
    lamps.forEach((l, n) => { SHARE.lampAt.array[n].set(l.position.x, l.position.y, l.position.z, l.intensity > 0 ? 1 : 0); SHARE.lampColor.array[n].copy(l.color).multiplyScalar(l.intensity); });
    const lite = SHARE.lite.value > 0.5, { renderer } = this, half = toPicture(renderer), right = new Vector3(), up = new Vector3(), back = new Vector3(), at = new Vector3();
    SHARE.lampShade.value.set(lite ? 0 : lamps[0]!.shade, lite ? 0 : lamps[1]!.shade);
    const clear = renderer.autoClear, target = renderer.getRenderTarget(), { still, moving } = this; still.overrideMaterial = moving.overrideMaterial = this.plain;
    renderer.autoClear = false; this.watch(all); this.sort(all); if (this.sunAt.distanceToSquared(sun.toSun) > 1e-9) { this.sunAt.copy(sun.toSun); for (const d of this.drawnAt) d.era = -1; }
    const thrown = (o: Object3D) => this.casters.get(o)?.shown === true;
    /** Draws into one square of a sheet, over a copy of what stands still, or over nothing. */
    const into = (sheet: RenderTarget, camera: Camera, x: number, y: number, size: number, scenes: Scene[], copy?: QuadMesh, note?: (o: Object3D) => boolean) => {
      sheet.viewport.set(x * size, y * size, size, size); sheet.scissor.copy(sheet.viewport); sheet.scissorTest = true; renderer.setRenderTarget(sheet); this.cell.value.set(x, y); (copy ?? this.wipe).render(renderer);
      for (const s of scenes) if (s.children.length) without(renderer, size === TILE ? 0.0015 : 0.012, () => renderer.render(s, camera), s === still ? thrown : note);
    };
    /** Keeps where the moving things are that are drawn. */
    const note = (drawn: Map<Object3D, Matrix4>, which: (o: Object3D) => boolean = () => true) => { drawn.clear(); return (o: Object3D) => { if (!drawn.has(o) && which(o)) drawn.set(o, o.matrixWorld.clone()); return true; }; };
    /** Whether what stands still is due: something came, went or began to move, or the light is somewhere else. */
    const due = (d: { at: Vector3; era: number }, now: Vector3, far: number) => { if (d.era === this.era && d.at.distanceTo(now) < far) return false; d.at.copy(now); d.era = this.era; return true; }, turn = TURN.n++;
    this.parts.slice(0, lite ? 1 : 3).forEach((camera, n) => {
      if (camera.coordinateSystem !== renderer.coordinateSystem) { camera.coordinateSystem = renderer.coordinateSystem; camera.updateProjectionMatrix(); }
      const texel = (WIDE[n]! * 2) / TILE, kept = n < 2, mine = turn % EVERY[n]! === FIRST[n]!; at.copy(this.focus).addScaledVector(this.ahead, [12, 2.6, 60][n]!);
      const fresh = kept ? due(this.drawnAt[n]!, at, WIDE[n]! * STEP) : all || mine && !dark || this.drawnAt[n]!.at.distanceTo(at) > WIDE[n]! * 0.15; if (!fresh && (!kept || dark || !mine && !this.stirred(this.big))) return;
      if (fresh) {
        this.drawnAt[n]!.at.copy(at); camera.position.copy(sun.toSun); camera.up.set(0, 1, 0); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); camera.matrixWorld.extractBasis(right, up, back);
        // Whole steps of the map, so that edges stand still while she walks.
        const x = Math.round(at.dot(right) / texel) * texel, y = Math.round(at.dot(up) / texel) * texel, z = Math.round(at.dot(back)) + 150;
        camera.position.set(0, 0, 0).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(back, z); camera.updateMatrixWorld();
        SHARE.cascade[n]!.value.copy(half).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
        if (kept) into(sunStill, camera, n, 0, TILE, [still]);
      }
      if (kept) into(sunSheet, camera, n, 0, TILE, [moving], this.copies[0], n ? undefined : note(this.big, (o) => { const own = (o as Mesh).geometry?.boundingSphere; return !(o instanceof SkinnedMesh) && !!own && own.radius * o.matrixWorld.getMaxScaleOnAxis() > 1.5; }));
      else into(sunSheet, camera, 0, 1, TILE, all ? [still] : [still, moving]);
    });
    if (!lite) for (let n = 0; n < THROWING; n++) {
      const l = lamps[n]!; if (l.shade <= 0 && !all) continue; const fresh = due(this.lampAt[n]!, l.position, 0.01); if (!fresh && turn % 2 && !this.stirred(this.nearLamp[n]!)) continue;
      const near = note(this.nearLamp[n]!); this.faces.forEach((c, f) => {
        c.position.copy(l.position); if (c.coordinateSystem !== renderer.coordinateSystem) { c.coordinateSystem = renderer.coordinateSystem; c.updateProjectionMatrix(); } c.updateMatrixWorld();
        // A side that nothing moves in, and in which nothing moved before, stays as it is.
        const x = f % 3, y = Math.floor(f / 3) + n * 2, was = this.busy[n * 6 + f], busy = this.busy[n * 6 + f] = this.touches(c) || all; if (fresh) into(lampStill, c, x, y, FACE, [still]); if (fresh || busy || was) into(lampSheet, c, x, y, FACE, [moving], this.copies[1], all ? near : (o) => this.within(o) && near(o));
      });
    }
    renderer.setRenderTarget(target); renderer.autoClear = clear;
  }
  /** Whether something that throws a shadow has moved since it was drawn: with the old shadow it would lie in its own shade. */
  private stirred(drawn: Map<Object3D, Matrix4>): boolean {
    for (const [o, was] of drawn) if (!same(o.matrixWorld, was)) return true;
    return false;
  }
  dispose() { this.plain.dispose(); for (const q of [this.wipe, ...this.copies]) (q.material as NodeMaterial).dispose(); }
}
