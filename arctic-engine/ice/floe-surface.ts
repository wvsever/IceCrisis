/** What sea ice looks like: snow packed by the wind, bare ice between it, layers in the sides, and cracks when it is about to break. */
import { type BufferGeometry, DirectionalLight, Vector3, Vector4, type Object3D, type Texture } from 'three';
import { dFdy, dFdx, cross, abs, attribute, cameraPosition, cameraViewMatrix, exp, float, Fn, fract, fwidth, If, length, max, min, mix, normalize, normalViewGeometry, normalWorldGeometry, positionGeometry, positionView, positionWorld, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { MeshSSSNodeMaterial, type MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { iceScattering } from './ice-scattering.ts';
import { readWhere } from '../tsl/read-where.ts';
import { snowFacets, snowResponse } from '../tsl/snow.ts';
import { BREAK_REACH, breakPicture, ICE_STEEP, icePicture, SNOW_HIGH, SNOW_STEEP, snowPicture } from './floe-pictures.ts';

type F = Node<'float'>; type V2 = Node<'vec2'>; type V3 = Node<'vec3'>; type V4 = Node<'vec4'>;
/** What `userData.look` of a floe holds: its place, where its part of the snow begins and how the wind lies on it, and how its cracks are turned and how wide the picture of them is. */
export interface Look { x: number; z: number; place: Vector4; breaks: Vector4 }
const PLAIN: Look = { x: 0, z: 0, place: new Vector4(0, 0, 0.83, 0.56), breaks: new Vector4(1, 0, 20, 0) };
/** Ice without slope, air or cracks, for where none shows. */
const PLAIN_ICE = [0.5, 0.5, 0.5, 0] as const;
/** Metres that one picture covers. Sizes that do not fit into each other never repeat together. */
const NEAR = 5.3, FAR = 17.9, FINE = 1.31, ICE = 2.6, CRUSHED = 1.1;
/** The pictures on a side fit this many metres a whole number of times. */
export const ROUND = ICE * 4;

let made: { snow: Texture; ice: Texture; breaks: Texture } | null = null;
const pictures = () => made ??= { snow: snowPicture(), ice: icePicture(), breaks: breakPicture() };
const own = <T extends number | Vector4>(start: T, of: (o: Object3D) => T | undefined) => uniform(start as number).onObjectUpdate(({ object }) => ((object && of(object)) ?? start) as number) as unknown as Node<T extends number ? 'float' : 'vec4'>;
/** Towards the sun of the scene that is being drawn. */
const sunward = () => {
  const way = new Vector3(0.55, 0.36, -0.7).normalize();
  return uniform(way).onRenderUpdate(({ scene }) => { const sun = scene?.children.find((o): o is DirectionalLight => o instanceof DirectionalLight); return sun ? way.subVectors(sun.position, sun.target.position).normalize() : way; }) as unknown as V3;
};

/**
 * Snow on top and blue ice on the sides. The cracks open as `userData.warn` of a mesh goes from 0 to 1.
 * A floe has the attribute `face`: metres along and across (or down) its surface, then 1 for the top, 0 for the sides and 0.5 for loose pieces, then how thin the ice is.
 */
export function floeMaterial(noise: Texture): MeshStandardNodeMaterial {
  const m = new MeshSSSNodeMaterial({ name: 'ice floe', metalness: 0, ior: 1.31 }), { snow, ice, breaks } = pictures(), sun = sunward();
  const read = (t: Texture, p: V2) => texture(t, p) as unknown as V4, tilt = (t: V4, steep: number) => t.xy.mul(2).sub(1.004).mul(steep) as unknown as V2;
  const warn = own(0, (o) => o.userData.warn as number | undefined), place = own(PLAIN.place, (o) => (o.userData.look as Look | undefined)?.place), turn = own(PLAIN.breaks, (o) => (o.userData.look as Look | undefined)?.breaks);
  const at = positionGeometry.xz as unknown as V2, face = (Fn(({ geometry }: { geometry: BufferGeometry }) => geometry.hasAttribute('face') ? attribute('face', 'vec4') : vec4(positionGeometry.x.add(positionGeometry.z), positionGeometry.y, 0.5, 0.2)) as unknown as () => V4)().toVarying('iceFace') as unknown as V4;
  const wn = normalWorldGeometry, top = smoothstep(0.6, 0.95, face.z).toVar() as unknown as F, side = smoothstep(0.4, 0.1, face.z).toVar() as unknown as F, piece = top.add(side).oneMinus().max(0).toVar() as unknown as F, away = length(positionView).toVar() as unknown as F;
  const ray = normalize(positionWorld.sub(cameraPosition)).toVar() as unknown as V3;

  // Snow. `along` runs with the wind, which is nearly the same on all floes.
  const windy = (p: V2) => vec2(p.x.mul(place.z).add(p.y.mul(place.w)), p.y.mul(place.z).sub(p.x.mul(place.w))) as unknown as V2, back = (g: V2) => vec2(g.x.mul(place.z).sub(g.y.mul(place.w)), g.x.mul(place.w).add(g.y.mul(place.z))) as unknown as V2;
  const spot = at.add(place.xy).toVar() as unknown as V2, p = windy(spot).toVar() as unknown as V2;
  const wide = read(noise, spot.mul(1 / 83)).r.toVar(), mid = read(noise, spot.yx.mul(1 / 23).add(0.37)).r.toVar();
  const one = read(snow, p.mul(1 / NEAR)).toVar() as unknown as V4, two = read(snow, vec2(p.x.mul(0.985).add(p.y.mul(0.17)), p.y.mul(0.985).sub(p.x.mul(0.17))).mul(1 / FAR).add(0.29)).toVar() as unknown as V4, three = read(snow, mix(face.xy.mul(FINE * 3 / ICE), vec2(p.x.mul(0.97).sub(p.y.mul(0.24)), p.y.mul(0.97).add(p.x.mul(0.24))), top).mul(1 / FINE) as unknown as V2).toVar() as unknown as V4;
  // Here the wind has cut deep, there new snow has filled everything up.
  const cut = smoothstep(0.36, 0.62, wide.mul(0.5).add(mid.mul(0.5))).mul(0.95).add(0.35).toVar() as unknown as F, close = exp(away.mul(-0.07)).toVar() as unknown as F;
  const drift = back(tilt(one, SNOW_STEEP).mul(cut).add(tilt(two, SNOW_STEEP).mul(0.34)).add(tilt(three, SNOW_STEEP).mul(close.mul(0.3).add(0.08))) as unknown as V2).toVar() as unknown as V2;
  // Ridges throw shadows of their own under a low sun: is the snow a hand's breadth towards the sun higher than the light passes?
  const REACH = 0.17, toSun = windy(sun.xz.div(max(length(sun.xz), 1e-3)) as unknown as V2), ahead = read(snow, p.add(toSun.mul(REACH)).mul(1 / NEAR)).b, low = float(REACH).mul(sun.y).div(max(length(sun.xz), 0.05));
  const lit = smoothstep(0.03, -0.012, ahead.sub(one.b).mul(SNOW_HIGH * NEAR * 1.7).mul(cut).sub(low)).toVar() as unknown as F;

  // Ice: the sides, and where the wind has swept the top clean.
  const swept = smoothstep(0.03, 0.1, float(0.475).sub(mid.mul(0.42)).sub(two.b.mul(0.3)).sub(one.b.mul(0.24)).add(wide.sub(0.5).mul(0.35)).sub(0.035)).mul(top).toVar() as unknown as F;
  // Nine tenths of the top is whole snow, far from the rim and without cracks: no ice shows there, and its two pictures are not read.
  const q = face.xy as unknown as V2, iceShows = swept.greaterThan(0).or(side.greaterThan(0)), rimShows = top.lessThan(1).or(face.w.greaterThan(0)).or(warn.greaterThan(0));
  // Ice grows in layers: inside a side the picture lies drawn out along the edge. Patches as high as they are wide look like ribs when you see along it.
  const broken = readWhere(iceShows.or(rimShows), ice, q.mul(mix(1 / ICE, 1 / CRUSHED, piece)) as unknown as V2, PLAIN_ICE), inside = readWhere(iceShows, ice, q.mul(vec2(mix(1, 1.35 / 4, side), mix(1, 1.35 * 0.8, side))).add(ray.xz.div(max(ray.y.negate(), 0.16)).mul(top.mul(0.11))).mul(1 / ICE / 1.35).add(0.43) as unknown as V2, PLAIN_ICE);
  const rubble = tilt(broken, ICE_STEEP).mul(0.8).add(tilt(three, SNOW_STEEP).mul(side.mul(0.75).add(piece.mul(0.9)))).toVar() as unknown as V2;
  // Most sides lie in shade, where only this shows their shape: what faces up gets the light of the sky, what faces down hardly any.
  const skylit = mix(vec3(0.33, 0.5, 0.6), vec3(1.06), smoothstep(0.35, 1.15, rubble.y.mul(-1.1).add(three.b.sub(0.55).mul(side.add(piece))).add(1)));
  const milk = broken.b.sub(0.5).toVar() as unknown as F, y = positionGeometry.y as unknown as F, level = y.add(milk.mul(0.13)).add(inside.b.sub(0.5).mul(0.22)).toVar() as unknown as F;

  /** Cracks: the distance to the nearest edge in metres, below zero in the gap, then what you see in it (0 its broken side, 1 black water), then the way uphill. */
  const crack = Fn(() => {
    const out = vec4(1, 0, 0, 0).toVar();
    // Only for ice that is about to go; sound ice pays nothing for it.
    If(warn.greaterThan(0.001), () => {
      const long = turn.z, reach = long.mul(BREAK_REACH), rough = one.b.sub(0.5).mul(0.09).add(broken.b.sub(0.5).mul(0.085)).add(three.b.sub(0.5).mul(0.05)).toVar(), grown = warn.mul(3.5).min(1).toVar();
      const gap = (p: V2) => {
        const t = read(breaks, vec2(p.x.mul(turn.x).add(p.y.mul(turn.y)), p.y.mul(turn.x).sub(p.x.mul(turn.y))).div(long).add(0.5) as unknown as V2), d = t.xyz.mul(reach), gape = t.w.mul(0.8).add(0.55), far = length(p).div(long).mul(2.3);
        // From the rim inwards: first the crack that will part it, then its branches, and hairs around them.
        const w = vec3(smoothstep(far.oneMinus().sub(0.25), far.oneMinus().add(0.2), grown).mul(warn.mul(0.14).add(0.09)), smoothstep(0.08, 0.4, warn).mul(warn.mul(0.07).add(0.04)), smoothstep(0.05, 0.3, warn).mul(0.03)).mul(gape);
        const s = d.sub(w).add(vec3(0.012)); return min(s.x, min(s.y, s.z)).add(rough) as unknown as F;
      };
      const here = gap(at).toVar(), E = 0.05, slope = vec2(gap(at.add(vec2(E, 0)) as unknown as V2).sub(here), gap(at.add(vec2(0, E)) as unknown as V2).sub(here)).div(E);
      // Where the eye's line ends in the gap: high on its side, low on its side, or in the water.
      const down = ray.xz.div(max(ray.y.negate(), 0.07)), shallow = gap(at.add(down.mul(0.07)) as unknown as V2), deep = gap(at.add(down.mul(0.24)) as unknown as V2);
      out.assign(vec4(here, smoothstep(0.02, -0.02, shallow).mul(smoothstep(0.03, -0.03, deep).mul(0.6).add(0.4)), slope));
    });
    return out;
  })().toVar() as unknown as V4;
  const sharp = max(fwidth(crack.x).mul(0.75), 0.006), open = smoothstep(sharp, sharp.negate(), crack.x).mul(max(top, side)).toVar() as unknown as F;
  // Water comes up and soaks the edge; behind it the snow is pushed up into a lip.
  const soaked = smoothstep(warn.mul(0.16).add(0.11), 0, crack.x.add(one.b.sub(0.5).mul(0.12))).mul(top).mul(smoothstep(0, 0.15, warn)).toVar() as unknown as F;
  const lipAt = warn.mul(0.12).add(0.16), lipWide = warn.mul(0.09).add(0.04), off = crack.x.sub(lipAt).div(lipWide).toVar(), hump = exp(off.mul(off).negate()).mul(smoothstep(0.02, 0.4, warn)).toVar() as unknown as F;
  const lip = crack.zw.mul(off.mul(hump).mul(-1.25)).mul(top) as unknown as V2;

  // Colours.
  const hollow = smoothstep(0.3, 0.72, one.b.mul(cut).add(two.b.mul(0.7)).div(cut.add(0.7)));
  const white = mix(vec3(0.5, 0.64, 0.77), vec3(0.83, 0.865, 0.885), hollow).mul(mix(vec3(1.03), vec3(0.83, 0.865, 0.905), one.a.mul(0.65).add(two.a.mul(0.35)).mul(smoothstep(0.4, 1, cut)))).mul(three.b.sub(0.5).mul(close).mul(0.35).add(1)).mul(mix(vec3(0.8, 0.88, 0.95), vec3(1.03), smoothstep(0.3, 0.6, wide.mul(0.6).add(mid.mul(0.4))))).toVar() as unknown as V3;
  // Sparse crystal facets change roughness, not base colour; the actual light
  // and existing surface normal determine whether a highlight is visible.
  const facets = snowFacets(spot, away).mul(top).toVar() as unknown as F, snowLook = snowResponse(one.a as F, soaked, facets);
  const snowy = white.mul(snowLook.dryAlbedoScale);
  const deepIce = vec3(0.045, 0.16, 0.22), blueIce = vec3(0.19, 0.42, 0.51), milkIce = vec3(0.6, 0.72, 0.765);
  const window = mix(mix(vec3(0.075, 0.2, 0.27), vec3(0.27, 0.45, 0.54), smoothstep(0.25, 0.7, inside.b)), milkIce, max(inside.a.mul(0.55), broken.a.mul(0.75))).mul(milk.mul(0.5).add(1));
  // The side, from the top down: snow, ice white with air, clear blue ice, and what the sea keeps wet.
  const bands = mix(mix(deepIce, blueIce, smoothstep(-0.12, 0.13, level)), milkIce, smoothstep(0.1, 0.31, level.add(broken.a.mul(0.05)))), wall = mix(bands, vec3(0.78, 0.84, 0.87), smoothstep(0.33, 0.39, level.add(milk.mul(0.1)))).mul(milk.mul(0.75).add(1)).add(vec3(0.1, 0.13, 0.14).mul(broken.a));
  // A loose piece is clouded with fine bubbles and crossed by white cracks. It is white where it is thin, at its crushed upper edges, and blue only deep down.
  const grain = three.b.sub(0.55).toVar() as unknown as F, thin = face.w.add(milk.mul(0.6)).add(grain.mul(1.2)).toVar() as unknown as F;
  const loose = mix(vec3(0.36, 0.55, 0.63), vec3(0.72, 0.8, 0.835), smoothstep(-0.15, 0.85, thin)).mul(grain.mul(0.9).add(1)).add(vec3(0.24, 0.25, 0.25).mul(broken.a));
  const dust = smoothstep(0.6, 1.1, thin.add(wn.y.mul(0.35))).mul(piece).toVar() as unknown as F;
  const foot = smoothstep(0.13, 0.05, y.add(milk.mul(0.07))).mul(side).toVar() as unknown as F;
  // Snow stays on every step of the side, and on top of loose pieces.
  const dusted = smoothstep(0.5, 0.72, wn.y.add(milk.mul(0.6))).mul(foot.oneMinus()).toVar() as unknown as F, bare = mix(max(max(dusted, dust), side.mul(smoothstep(0.335, 0.365, level))), swept.oneMinus(), top).toVar() as unknown as F;
  const icy = mix(mix(loose, wall, side), window, top).mul(mix(vec3(1), vec3(0.42, 0.6, 0.68), foot)).toVar() as unknown as V3;
  // From above the water in a crack is black. Seen from low and far away it mirrors the sky, and more of the blue side shows.
  const glancing = smoothstep(0.34, 0.08, ray.y.negate()).mul(top).toVar() as unknown as F;
  const inGap = mix(vec3(0.18, 0.4, 0.49), mix(vec3(0.01, 0.04, 0.06), vec3(0.13, 0.27, 0.35), glancing), max(crack.y.mul(side.mul(0.7).oneMinus()), side.mul(0.16))).mul(broken.b.add(0.5));
  m.colorNode = Fn(() => {
    const c = mix(icy, mix(vec3(0.82, 0.865, 0.89), snowy, top), bare).mul(mix(skylit, vec3(1), top)).toVar();
    c.assign(mix(c, vec3(0.9, 0.93, 0.945), hump.mul(top).mul(0.75)));
    // Wet snow darkens once; exposed ice retains its existing warning-rim tint.
    const wetIce = mix(vec3(1), vec3(0.2, 0.33, 0.42), soaked.mul(0.85));
    c.assign(c.mul(mix(wetIce, vec3(snowLook.wetAlbedoScale), bare)));
    return vec4(mix(c, inGap, open), 1);
  })();
  const matt = bare.mul(soaked.mul(0.45).oneMinus()).toVar() as unknown as F;
  m.roughnessNode = mix(mix(mix(0.24, 0.46, broken.b).add(top.mul(0.1)), 0.1, foot), snowLook.roughness, matt).add(open.mul(0.3)).min(1);
  // Neither the sun nor much of the sky gets down into a crack. Where it comes out at the side it is a blue notch with light in it, not a hole.
  // In shade the relief shows by the light of the sky and of the snow around: hollows see less of both, and a slope towards the sun looks at snow that it lights.
  const around = hollow.mul(0.34).add(0.66).sub(drift.dot(sun.xz.div(max(length(sun.xz), 1e-3))).mul(0.75)).clamp(0.4, 1);
  m.aoNode = mix(float(1), around, matt.mul(top)).mul(open.mul(side.mul(-0.45).add(0.8).sub(glancing.mul(0.4))).oneMinus());
  m.normalNode = Fn(() => {
    const slope = mix(mix(rubble, tilt(broken, ICE_STEEP).mul(0.07), top), drift, matt.mul(top)).add(lip).mul(open.oneMinus()).toVar();
    // A crystal lies as it fell, so some of them flash towards the eye.
    slope.addAssign(fract(spot.mul(180).floor().mul(vec2(0.7549, 0.5698))).sub(0.5).mul(facets).mul(1.6));
    // On the top along x and z; on a side along its foot and upwards.
    const g = mix(vec3(wn.z.negate().mul(slope.x), slope.y, wn.x.mul(slope.x)), vec3(slope.x, 0, slope.y), top);
    // Broken ice has flat faces. A sliver at the rim may have no slope of its own to measure: it then takes the smooth one, or the point has no colour at all.
    const facet = cross(dFdx(positionView), dFdy(positionView)).toVar();
    const n = normalize(mix(facet.div(max(length(facet), 1e-12)), normalViewGeometry, top.mul(0.999).add(0.001).max(side.mul(0.6)))).toVar(), v = cameraViewMatrix.mul(vec4(g, 0)).xyz.toVar();
    return n.sub(v.sub(n.mul(v.dot(n)))).normalize();
  })();
  // Light that has come through the ice: mostly at thin edges. Three.js supplies
  // the directional scattering lobe and the actual light color and intensity.
  const through = face.w.clamp(0, 1).mul(0.5).mul(max(side, 0.3)).mul(bare.mul(0.75).oneMinus()).mul(foot.mul(0.6).oneMinus());
  // face.w is relative thinness, not a measured thickness. Keep the crack warning
  // independent of the optical lobe and never brighten open water with ice scattering.
  const path = mix(2.4, 0.15, face.w.clamp(0, 1));
  const inclusions = broken.b.clamp(0, 1).mul(0.5);
  Object.assign(m, iceScattering(path as F, inclusions as F, vec3(0.28, 0.42, 0.52), through.mul(abs(milk).mul(0.8).add(0.7)).mul(open.oneMinus()) as F));
  // Light seeps through snow, so shade on it is blue, not grey.
  m.receivedShadowNode = Fn(([shade]: [V3]) => mix(vec3(0.015, 0.05, 0.1), vec3(1), shade.mul(mix(1, lit, matt.mul(top)))).mul(open.mul(side.mul(-0.4).add(0.85).sub(glancing.mul(0.35))).oneMinus()))  as unknown as typeof m.receivedShadowNode;
  return m;
}
