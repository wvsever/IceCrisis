/** How the ground looks: the groomed trail, loose snow and walls beside it, tracks, the ice of the lake, and the sea. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, RGBAFormat } from 'three';
import { MeshStandardNodeMaterial, PhysicalLightingModel, type Node } from 'three/webgpu';
import { abs, cameraPosition, cameraViewMatrix, dFdx, dFdy, Discard, dot, exp, float, floor, Fn, fract, If, int, ivec2, length, log2, max, mix, normalize, normalView, positionWorld, property, select, smoothstep, sqrt, texture, textureLoad, vec2, vec3, vec4 } from 'three/tsl';
import { clouds } from '../tsl/clouds.ts';
import { gravel } from '../tsl/gravel.ts';
import type { SnowLand, SnowSun } from './snow-land.ts';
import type { Lay } from './snow-lay.ts';
import { DEEPEST, type Tracks } from './tracks.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;
/** The slopes in the picture of the clouds, as the slope of its heights when one repeat is a metre long. */
const STEEP = 13;
/** Metres between two ridges of the groomer, how high they are. */
const RIDGE = 0.045, RISE = 0.006;

const wrapped = (data: Uint8Array, size: number, soft: boolean) => { const t = new DataTexture(data as Uint8Array<ArrayBuffer>, size, size, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = soft ? LinearFilter : NearestFilter; t.minFilter = soft ? LinearMipmapLinearFilter : NearestFilter; t.generateMipmaps = soft; t.anisotropy = soft ? 4 : 1; t.needsUpdate = true; return t; };
/** Four random numbers a point: for the crystals that glint. */
let dice: DataTexture | null = null;
const random = () => { let s = 4711; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
const glints = () => { if (!dice) { const r = random(); dice = wrapped(new Uint8Array(128 * 128 * 4).map(() => r() * 256), 128, false); } return dice; };
/** What is frozen into the ice: red small bubbles in clusters, green large flat ones, blue thin scratches on top. */
let frozenIn: DataTexture | null = null;
function bubbles() {
  if (frozenIn) return frozenIn;
  const size = 512, r = random(), data = new Uint8Array(size * size * 4), wrap = (v: number) => ((v % size) + size) % size;
  const disc = (c: number, x: number, y: number, wide: number, much: number, ring: number) => { const n = Math.ceil(wide + 1); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const d = Math.hypot(i, j), v = Math.max(0, Math.min(1, wide + 0.5 - d)) * (1 - ring + ring * Math.min(1, d / wide) ** 2) * much * 255, k = (wrap(Math.round(y) + j) * size + wrap(Math.round(x) + i)) * 4 + c; data[k] = Math.max(data[k]!, v); } };
  for (let n = 0; n < 26; n++) { const x = r() * size, y = r() * size, wide = 14 + r() * 50; for (let k = 0; k < 14 + r() * 60; k++) { const a = r() * 6.283, d = Math.sqrt(r()) * r() * wide * 1.6; disc(0, x + Math.cos(a) * d, y + Math.sin(a) * d, 0.7 + r() ** 3 * 4.5, 0.4 + r() * 0.6, 0.3); } }
  for (let n = 0; n < 34; n++) disc(1, r() * size, r() * size, 4 + r() ** 2 * 17, 0.35 + r() * 0.65, 0.75);
  for (let n = 0; n < 90; n++) { let x = r() * size, y = r() * size, a = r() * 6.283; const long = 30 + r() * 240, bend = (r() - 0.5) * 0.012, much = 60 + r() * 160; for (let k = 0; k < long; k++) { a += bend; x += Math.cos(a); y += Math.sin(a); const i = (wrap(Math.round(y)) * size + wrap(Math.round(x))) * 4 + 2; data[i] = Math.max(data[i]!, much * Math.sin((k / long) * Math.PI)); } }
  return frozenIn = wrapped(data, size, true);
}

/** Set by the colour, which is worked out first, and used by all that follows. */
const ROUGH = property('float', 'groundRough') as unknown as Float, NORMAL = property('vec3', 'groundNormal') as unknown as Vec3, SPARK = property('float', 'groundSpark') as unknown as Float, SNOWY = property('float', 'groundSnowy') as unknown as Float, GLOW = property('vec3', 'groundGlow') as unknown as Vec3, PEAKS = property('float', 'groundPeaks') as unknown as Float, OPEN = property('float', 'groundOpen') as unknown as Float;

/** Light goes some way through snow before it comes out again, blue the farthest: the edge between light and shade is soft and turns blue. Single crystals flash in the sun. */
class Lit extends PhysicalLightingModel {
  override direct(data: Parameters<PhysicalLightingModel['direct']>[0], builder: Parameters<PhysicalLightingModel['direct']>[1]) {
    super.direct(data, builder);
    const { lightDirection, lightColor, reflectedLight } = data as unknown as { lightDirection: Vec3; lightColor: Vec3; reflectedLight: { directDiffuse: Vec3; directSpecular: Vec3 } }, plain = dot(normalView, lightDirection).toVar(), far = vec3(0.07, 0.13, 0.22);
    const more = max(plain.add(far).div(far.add(1)), 0).sub(max(plain, 0)).mul(SNOWY).toVar();
    reflectedLight.directDiffuse.addAssign(lightColor.mul(more).mul(vec3(0.85, 0.9, 0.95)).mul(1 / Math.PI));
    reflectedLight.directSpecular.addAssign(lightColor.mul(SPARK));
  }
  /** The light of the surroundings knows only the sky. Low over the horizon the ice mirrors the mountains instead. */
  override indirectRadiance(at: Parameters<PhysicalLightingModel['indirectRadiance']>[0], builder: Parameters<PhysicalLightingModel['indirectRadiance']>[1]) {
    super.indirectRadiance(at, builder); const { radiance } = (builder as unknown as { context: { radiance: Vec3 } }).context; radiance.mulAssign(mix(vec3(1), vec3(0.4, 0.42, 0.47), PEAKS));
  }
}
class SnowSurface extends MeshStandardNodeMaterial { override setupLightingModel() { return new Lit(); } }

type Wind = SnowLand['wind'];
const across = (p: Vec2, WIND: Wind) => vec2(p.x.mul(WIND.x).add(p.y.mul(WIND.z)), p.y.mul(WIND.x).sub(p.x.mul(WIND.z))) as unknown as Vec2;
/** From a slope along and across the wind back to one along x and z. */
const back = (s: Vec2, WIND: Wind) => vec2(s.x.mul(WIND.x).sub(s.y.mul(WIND.z)), s.x.mul(WIND.z).add(s.y.mul(WIND.x))) as unknown as Vec2;
/** Lumps in the walls of the plough and beyond: metres of height for a full step of the clouds, and repeats a metre. */
export const CLODS = [[0.34, 0.23], [0.13, 0.71]] as const;
/** How much of a wall is here, by the metres beyond the bank. */
export const wallAt = (beyond: Float) => smoothstep(-0.7, 1.3, beyond).mul(smoothstep(2.5, 9, beyond).mul(0.93).oneMinus()) as unknown as Float;
/** What shows through the rim of snow that ends on paving: dry asphalt, and the same dark with melt water. */
const ASPHALT = [[0.075, 0.074, 0.076], [0.026, 0.027, 0.031]] as const;
export const onLay = (p: Vec2, { area, cell }: SnowLand['ground']) => p.sub(vec2(area.x, area.z)).div(cell).add(0.5) as unknown as Vec2;
/** How high a track makes the ground, from what the picture holds. Where something drove over an edge that was thrown up, that edge is gone. */
export const risen = (t: Vec4) => t.y.mul(smoothstep(0.03, 0.22, t.x).oneMinus()).sub(t.x).mul(DEEPEST) as unknown as Float;

/** `shape`: the normal of the ground without its finest relief. `thick`: metres of snow on something hard, below zero where the wind has left none. */
export function snowSurface({ lane: LANE, pass: PASS, wind: WIND, ground, washed, crags, driven, thawed, heath = 1e5, coast, cleared, afar, paving = ASPHALT }: SnowLand, { still: SUN, now }: SnowSun, lay: Lay, tracks: Tracks, shape: Vec3, name: string, thick: Float | null = null) {
  const { area: LAND } = ground, FAR_POINT = tracks.farPoint;
  const m = new SnowSurface({ metalness: 0 }); m.name = name;
  const size = vec2(lay.width, lay.height), map = clouds(), wide = vec2(LAND.w, LAND.h), sunny = vec2(SUN.x, SUN.z).div(Math.hypot(SUN.x, SUN.z)), climbs = SUN.y / Math.hypot(SUN.x, SUN.z);

  m.colorNode = Fn(() => {
    const world = positionWorld, p = world.xz.toVar() as unknown as Vec2, dx = dFdx(p).toVar(), dy = dFdy(p).toVar(), eye = cameraPosition.sub(world).toVar(), away = length(eye).toVar(), V = eye.div(away).toVar(), N = normalize(shape).toVar();
    // The ground that one point of the picture covers: its long way and how wide it is the other way.
    const lx = dot(dx, dx), ly = dot(dy, dy), long = select(lx.greaterThan(ly), dx, dy).toVar(), span = length(long).toVar(), thin = abs(dx.x.mul(dy.y).sub(dx.y.mul(dy.x))).div(max(span, 1e-5)).toVar();
    const at = onLay(p, ground).div(size).toVar(), trail = texture(lay.trail, at).level(float(0)).toVar(), facts = texture(lay.facts, at).level(float(0)).toVar(), side = trail.x, beyond = trail.y, way = normalize(trail.zw).toVar(), right = vec2(way.y.negate(), way.x).toVar(), off = abs(side).toVar();
    const land = p.sub(vec2(LAND.x, LAND.z)).div(wide).sub(0.5).abs(), inside = smoothstep(0.49, 0.5, max(land.x, land.y)).oneMinus();

    // ---- The clouds at four sizes ----
    const w = across(p, WIND).toVar(), big = texture(map, p.mul(0.013)).toVar(), dunes = texture(map, w.mul(vec2(0.035, 0.13)).add(big.xy.mul(0.45))).toVar(), ripples = texture(map, w.mul(vec2(0.22, 0.83)).add(dunes.xy.mul(0.1))).toVar(), lumps = texture(map, p.mul(CLODS[0]![1])).toVar(), crumbs = texture(map, p.mul(CLODS[1]![1]).add(big.xy.mul(0.8))).toVar(), fine = texture(map, p.mul(2.9)).toVar();
    const slope = (t: Vec4) => t.xy.mul(2).sub(1.004) as unknown as Vec2;

    // ---- Where it ends ----
    // Snow melts from its rim: tongues along the wind get thin and grey, then only single grains stand in a film of water, and the film dries up.
    // `held`: how much of the paving the snow hides; `wet`: how wet it is beside it. Both change over some thickness and never at once, so no grid of points shows.
    const cover = float(1).toVar(), held = float(1).toVar(), wet = float(0).toVar();
    if (thick) {
      const rest = thick.add(0.012).add(dunes.z.sub(0.5).mul(0.04)).add(ripples.z.sub(0.5).mul(0.085)).add(lumps.z.sub(0.5).mul(0.03)).add(crumbs.z.sub(0.5).mul(0.05)).add(fine.z.sub(0.5).mul(0.035)).toVar();
      Discard(rest.lessThan(-0.011));
      // Grains show near by, where the snow is thin. Farther away their share is what counts, and the rim gets as much softer.
      const rough = smoothstep(0.004, 0.05, span).toVar(), grain = float(0).toVar(), g = vec2(7, 9);
      If(rough.lessThan(1).and(rest.lessThan(0.05)), () => { grain.assign(texture(map, w.mul(g)).grad(across(dx as unknown as Vec2, WIND).mul(g), across(dy as unknown as Vec2, WIND).mul(g)).z.sub(0.5).mul(rough.oneMinus())); });
      const lies = rest.add(grain.mul(0.075)).toVar(), loss = rough.mul(0.012).toVar();
      held.assign(smoothstep(loss.negate().sub(0.002), loss.add(0.007), lies)); cover.assign(smoothstep(-0.002, 0.03, lies)); wet.assign(smoothstep(-0.011, -0.002, rest));
    }

    // ---- What lies where ----
    const low = washed !== undefined || crags !== undefined ? float(0).toVar() : smoothstep(0.55, 0.1, world.y).mul(smoothstep(6, 26, beyond)).toVar(), old = smoothstep(0.55, 0.66, big.z.add(dunes.z.sub(0.5).mul(0.25))).mul(low).toVar(), icy = max(facts.x.mul(inside), old).toVar();
    // Wind has blown snow over the ice: a rim all around, long tongues, and what the trail groomer pushed aside.
    const blown = dunes.z.mul(0.6).add(ripples.z.mul(0.22)).add(lumps.z.mul(0.1)).add(crumbs.z.mul(0.05)).add(fine.z.mul(0.03)).add(icy.oneMinus().mul(0.8)).add(smoothstep(LANE - 1.6, LANE + 1.4, off).mul(0.13)).sub(0.03).toVar(), snow = smoothstep(0.515, 0.59, blown).toVar(); snow.assign(mix(float(1), snow, smoothstep(0.02, 0.3, icy)));
    const edge = off.add(lumps.z.sub(0.5).mul(1.5)).add(crumbs.z.sub(0.5).mul(0.5)).toVar(), packed = smoothstep(LANE - 0.35, LANE + 0.35, edge).oneMinus().mul(smoothstep(-0.2, 1.2, beyond).oneMinus()).toVar(), wall = wallAt(beyond as unknown as Float).mul(facts.x.oneMinus()).mul(smoothstep(0.1, 0.9, span).mul(0.7).oneMinus()).mul(big.z.mul(1.5).add(0.25)).toVar();

    // ---- Tracks ----
    const spot = p.sub(vec2(LAND.x, LAND.z)).toVar(), t = vec4(0).toVar(), lean = vec2(0).toVar(), dim = float(1).toVar();
    If(beyond.lessThan(2.4), () => {
      const afar = smoothstep(0.1, 0.24, span).toVar();
      If(afar.lessThan(1), () => {
        const { metres, u, v } = tracks.point, e = 0.8, look = (from: Vec2) => {
          const f = tracks.find(from).toVar(), a = tracks.read(f.xy.add(vec2(-e * u, -e * v)) as unknown as Vec2).toVar(), b = tracks.read(f.xy.add(vec2(e * u, -e * v)) as unknown as Vec2).toVar(), c = tracks.read(f.xy.add(vec2(-e * u, e * v)) as unknown as Vec2).toVar(), d = tracks.read(f.xy.add(vec2(e * u, e * v)) as unknown as Vec2).toVar();
          const ha = risen(a as unknown as Vec4).toVar(), hb = risen(b as unknown as Vec4).toVar(), hc = risen(c as unknown as Vec4).toVar(), hd = risen(d as unknown as Vec4).toVar();
          return vec4(a.xy.add(b.xy).add(c.xy).add(d.xy).mul(0.25), vec2(hb.add(hd).sub(ha).sub(hc), hc.add(hd).sub(ha).sub(hb)).div(4 * e * metres)).mul(f.z) as unknown as Vec4;
        };
        const sum = vec4(0).toVar();
        // Where a point of the picture covers more than one of the tracks, two looks along its long way.
        If(span.greaterThan(0.05), () => { const j = long.mul(0.27); sum.assign(look(spot.sub(j) as unknown as Vec2).add(look(spot.add(j) as unknown as Vec2)).mul(0.5)); }).Else(() => {
          sum.assign(look(spot as unknown as Vec2));
          // The low sun: something higher a little way towards it throws a shadow here.
          If(sum.x.add(sum.y).greaterThan(0.01), () => {
            const here = risen(sum).toVar(), rise = (d: number) => { const f = tracks.find(spot.add(sunny.mul(d)) as unknown as Vec2); return risen(tracks.read(f.xy as unknown as Vec2)).mul(f.z).sub(here).sub(d * climbs); };
            dim.assign(smoothstep(-0.012, 0.022, max(rise(0.06), max(rise(0.12), rise(0.2)))).mul(0.62).oneMinus());
          });
        });
        t.assign(vec4(sum.xy, 0, 0)); lean.assign(sum.zw);
      });
      If(afar.greaterThan(0), () => {
        const uv = spot.div(wide).toVar(), gx = dx.div(wide), gy = dy.div(wide), get = (x: number, z: number) => texture(tracks.wide, uv.add(vec2(x, z))).grad(gx, gy).toVar() as unknown as Vec4, c = get(0, 0), h = risen(c), a = get(FAR_POINT / LAND.w, 0), b = get(0, FAR_POINT / LAND.h);
        t.assign(mix(t, vec4(c.xy, 0, 0), afar)); lean.assign(mix(lean, vec2(risen(a).sub(h), risen(b).sub(h)).div(FAR_POINT), afar)); dim.assign(mix(dim, float(1).sub(c.x.mul(0.3)), afar));
      });
    });
    // Over the lake red says how much steel and studs have scratched; that is not deep, and it sweeps the snow off the ice.
    const firm = facts.x.oneMinus().toVar(), scratched = t.x.mul(facts.x).toVar(); t.mulAssign(firm); lean.mulAssign(firm); dim.assign(mix(float(1), dim, firm)); snow.mulAssign(scratched.mul(1.6).min(0.85).oneMinus());
    const pressed = smoothstep(0.02, 0.2, t.x).toVar(), thrown = t.y.mul(pressed.oneMinus()).toVar();

    // ---- Where many cars have gone ----
    // All from the clouds that are read anyway. The two lines of the wheels wander over the road; in them the groomer's ridges are gone, and the snow is hard, grey and here and there ice.
    const worn = float(0).toVar(), polished = float(0).toVar(), dirt = float(0).toVar(), drift = float(0).toVar();
    if (driven) {
      If(packed.add(wall).greaterThan(0), () => {
        const line = (at: Float, wide: number) => exp(side.sub(at).div(wide).pow(2).negate()) as unknown as Float, sway = big.z.sub(0.5).mul(3.2).add(lumps.z.sub(0.5).mul(0.35)).toVar(), many = packed.mul(pressed.oneMinus()).toVar();
        worn.assign(line(sway.sub(0.78) as unknown as Float, 0.3).add(line(sway.add(0.78) as unknown as Float, 0.3)).add(line(sway.mul(-0.6).sub(0.3) as unknown as Float, 0.24).add(line(sway.mul(-0.6).add(1.26) as unknown as Float, 0.24)).mul(0.6)).min(1).mul(smoothstep(0.34, 0.56, dunes.z.mul(0.5).add(ripples.z.mul(0.3)).add(crumbs.z.mul(0.2)))).mul(many));
        // Loose snow lies over it in long tongues along the wind, and along the foot of the banks.
        drift.assign(smoothstep(0.55, 0.63, dunes.z.mul(0.55).add(ripples.z.mul(0.33)).add(crumbs.z.mul(0.12)).add(smoothstep(LANE - 1.5, LANE, edge).mul(0.07))).mul(many));
        worn.mulAssign(drift.oneMinus());
        polished.assign(smoothstep(0.5, 0.6, dunes.z.mul(0.25).add(ripples.z.mul(0.35)).add(lumps.z.mul(0.25)).add(crumbs.z.mul(0.15)).add(worn.mul(0.09)).sub(0.02)).mul(worn.mul(0.75).add(0.25)).mul(many).mul(drift.oneMinus()));
        // Dirt from under the cars: a brown film in their lines and grit in the banks, in patches.
        dirt.assign(worn.mul(0.55).add(wall.mul(smoothstep(0.42, 0.62, lumps.z.mul(0.5).add(crumbs.z.mul(0.3)).add(big.z.mul(0.2)))).mul(0.75)).add(many.mul(0.12)).mul(fine.z.mul(0.9).add(crumbs.z.mul(0.5)).add(0.3)).min(1));
      });
    }

    // ---- Snow ----
    // The ridges of the groomer. They fade before they are finer than the picture can show; the bands of its passes stay.
    const inLane = side.add(PASS / 2 + 50 * PASS).add(lumps.z.sub(0.5).mul(0.05)).toVar(), pass = floor(inLane.div(PASS)).toVar(), over = fract(inLane.div(PASS)).sub(0.5).mul(PASS).toVar(), turn = inLane.div(RIDGE).mul(Math.PI * 2).toVar(), finer = length(vec2(dot(dx, right), dot(dy, right))).div(RIDGE).toVar();
    const kept = packed.mul(pressed.oneMinus()).mul(smoothstep(0.1, 0.5, thrown).oneMinus()).mul(smoothstep(0.25, 0.42, ripples.z).mul(0.65).add(0.35)).mul(smoothstep(0.05, 0.4, facts.x).oneMinus()).mul(worn.mul(0.85).max(drift.mul(0.9)).max(polished.mul(0.9)).oneMinus()).toVar(), ridges = kept.mul(smoothstep(0.6, 0.22, finer)).toVar(), atSeam = over.abs().sub(PASS / 2).toVar();
    const groomed = turn.sin().add(turn.mul(2).sin().mul(0.28)).mul(ridges).mul((RISE / 2) * (Math.PI * 2 / RIDGE)).toVar();
    // Between two passes the end of the blade has left a small bank.
    const bank = exp(atSeam.div(0.1).pow(2).negate()).mul(kept).mul(smoothstep(0.35, 0.1, finer.mul(RIDGE))).toVar(); groomed.addAssign(bank.mul(atSeam.mul(over.sign())).mul(-5));
    const soft = packed.oneMinus().toVar(), wild = soft.mul(wall.mul(0.6).oneMinus()).toVar(), closeBy = exp(away.mul(-0.03)).toVar();
    const dune = slope(dunes), ripple = slope(ripples), relief = back(vec2(dune.x.mul(0.035), dune.y.mul(0.13)).mul(STEEP * 0.13).mul(wild.mul(0.85).add(0.15)).add(vec2(ripple.x.mul(0.22), ripple.y.mul(0.83)).mul(STEEP * 0.036).mul(wild.mul(0.9).add(0.1))) as unknown as Vec2, WIND).toVar();
    relief.addAssign(slope(lumps).mul(STEEP * CLODS[0]![0] * CLODS[0]![1]).mul(wall.mul(0.8).add(0.03))); relief.addAssign(slope(crumbs).mul(STEEP * CLODS[1]![0] * CLODS[1]![1]).mul(wall.mul(0.62).add(thrown.mul(1.1)).add(soft.mul(0.05))));
    relief.addAssign(slope(fine).mul(STEEP * 2.9 * 0.004).mul(wall.mul(1.2).add(thrown.mul(3)).add(soft.mul(0.45)).add(pressed.mul(0.8)).add(0.25)));
    if (thick) relief.addAssign(slope(crumbs).add(slope(fine)).mul(cover.oneMinus()).mul(0.55)); // its rim is a row of small lumps
    if (driven) relief.addAssign(back(vec2(ripple.x.mul(0.22), ripple.y.mul(0.83)).mul(STEEP * 0.03).mul(drift) as unknown as Vec2, WIND).add(slope(crumbs).mul(worn.mul(0.10))));
    relief.addAssign(right.mul(groomed)); relief.addAssign(lean.mul(1.15));
    // Hollows hold less light, and what is left of it is blue.
    const hollow = facts.y.sub(0.498).mul(2).mul(inside).toVar(), shade = hollow.mul(1.1).add(dunes.z.sub(0.5).mul(-0.9).mul(wild)).add(ripples.z.sub(0.5).mul(-0.55).mul(wild)).add(lumps.z.sub(0.5).mul(-1.1).mul(wall)).add(crumbs.z.sub(0.5).mul(-0.9).mul(wall.add(thrown).min(1))).add(t.x.mul(0.85)).add(0.1).clamp(-0.15, 1).toVar();
    const white = mix(vec3(0.835, 0.855, 0.88), vec3(0.635, 0.71, 0.795), packed.mul(0.8).add(pressed.mul(0.2)).min(1)).mul(mix(1, select(pass.mod(2).lessThan(1), 0.93, 1.05), packed.mul(pressed.oneMinus()))).toVar();
    white.mulAssign(mix(vec3(1), vec3(0.64, 0.78, 0.93), shade.mul(0.85))); white.mulAssign(turn.cos().mul(ridges).mul(0.055).add(1).add(fine.z.sub(0.5).mul(0.12).mul(closeBy))); white.mulAssign(mix(vec3(0.5, 0.66, 0.86), vec3(1), dim));
    white.assign(mix(white, vec3(0.9, 0.915, 0.93), thrown.mul(1.4).min(0.8)));
    if (driven) {
      white.assign(mix(white, vec3(0.86, 0.875, 0.895), drift.mul(0.75))); white.assign(mix(white, vec3(0.40, 0.50, 0.58), polished.mul(0.7)));
      white.mulAssign(mix(vec3(1), vec3(0.66, 0.60, 0.53), dirt)); white.mulAssign(mix(vec3(1), vec3(0.85, 0.87, 0.9), worn));
    }
    white.mulAssign(mix(vec3(0.46, 0.52, 0.57), vec3(1), cover)); // slush: water between the grains lets light through
    const colour = vec3(white).toVar(), rough = mix(float(0.9), float(0.6), packed.mul(0.75).add(pressed.mul(0.35)).min(1)).sub(polished.mul(0.28)).add(drift.mul(0.2)).toVar(), glow = vec3(0).toVar(), tilt = vec2(relief).toVar();

    // ---- Ice ----
    If(snow.lessThan(0.995), () => {
      // The way of a look into the ice, for each metre down.
      const flat = V.xz.negate().div(1.31).toVar(), q = flat.div(sqrt(dot(flat, flat).oneMinus())).toVar(), gx = dx.toVar(), gy = dy.toVar(), sample = (from: DataTexture, k: number, deep: number, turned = 0) => (texture(from, p.add(q.mul(deep)).mul(k).add(turned)).grad(gx.mul(k), gy.mul(k)) as unknown as Vec4).toVar(), near = exp(away.mul(-0.035)).toVar();
      // Cracks are white sheets that go down: seen at several depths, weaker the deeper.
      const large = float(0).toVar(), small = float(0).toVar(); for (let n = 0; n < 5; n++) { large.addAssign(sample(map, 0.043, 0.02 + n * 0.11).w.mul(n ? 0.42 - n * 0.075 : 0.85)); if (n < 4) small.addAssign(sample(map, 0.137, 0.01 + n * 0.05, 0.31).w.mul(n ? 0.34 - n * 0.08 : 0.6)); }
      const murk = sample(map, 0.021, 1.2, 0.6).z, veil = sample(map, 0.11, 0.6, 0.2).z.toVar(), b1 = sample(bubbles(), 0.42, 0.06), b2 = sample(bubbles(), 0.3, 0.24, 0.4), b3 = sample(bubbles(), 0.23, 0.55, 0.7), top = sample(bubbles(), 0.19, 0);
      const clear = mix(vec3(0.003, 0.02, 0.034), vec3(0.01, 0.075, 0.092), smoothstep(0.34, 0.68, murk.mul(0.6).add(veil.mul(0.4)))).toVar(), body = mix(clear, vec3(0.06, 0.2, 0.24), smoothstep(0.55, 0.8, veil).mul(0.5)).toVar();
      const air = b3.x.mul(0.2).add(b3.y.mul(0.13)).add(b2.x.mul(0.36)).add(b2.y.mul(0.26)).add(b1.x.mul(0.42)).mul(smoothstep(0.38, 0.6, dunes.z)).toVar();
      body.assign(mix(body, vec3(0.42, 0.62, 0.67), air.min(0.8))); body.assign(mix(body, vec3(0.6, 0.74, 0.78), large.mul(0.85).sub(0.12).max(0).add(small.mul(0.55)).min(0.92)));
      const hair = top.z.mul(0.5).mul(near).toVar(), cut = scratched.mul(1.7).min(1).toVar(), dust = smoothstep(0.42, 0.52, blown).mul(0.3).add(hair.mul(0.35)).add(cut.mul(0.9)).toVar();
      body.assign(mix(body, vec3(0.74, 0.81, 0.86), dust.min(0.9)));
      const glassy = mix(float(0.07), float(0.55), dust.mul(1.2).min(1)).add(crumbs.z.sub(0.5).mul(0.05)).max(0.045);
      // The ice has swelled and settled in very flat waves, and that bends what it mirrors.
      const uneven = slope(lumps).mul(0.012).add(back(slope(dunes), WIND).mul(0.012)).add(slope(crumbs).mul(0.006).mul(near)).add(slope(fine).mul(0.02).mul(cut));
      // Snow that lies on it ends in a small step.
      colour.assign(mix(body, colour, snow)); rough.assign(mix(glassy, rough, snow)); tilt.assign(mix(uneven, tilt, snow)); glow.assign(clear.mul(0.16).add(vec3(0.02, 0.05, 0.055).mul(large.add(small).min(1))).mul(snow.oneMinus()));
    });

    // ---- Crystals ----
    const spark = float(0).toVar(); PEAKS.assign(0);
    If(snow.lessThan(0.995), () => { const bounce = V.negate().reflect(N).toVar(), peak = texture(map, vec2(bounce.x.atan(bounce.z).mul(0.95), 0.37)).level(float(2)).z; PEAKS.assign(snow.oneMinus().mul(smoothstep(-0.015, 0.015, peak.sub(0.5).mul(0.5).add(0.15).sub(bounce.y)))); });
    If(away.lessThan(70).and(snow.greaterThan(0.1)), () => {
      const H = normalize(now.add(V)).toVar(), level = log2(max(thin.mul(2.2).add(span.mul(0.25)), 0.007).div(0.007)).toVar(), k = floor(level).toVar();
      for (const n of [0, 1]) {
        const cell = float(0.007).mul(k.add(n).exp2()).toVar(), g = p.div(cell).toVar(), i = floor(g).toVar(), r = textureLoad(glints(), ivec2(int(i.x.add(k.add(n).mul(37)).mod(128)), int(i.y.add(k.add(n).mul(71)).mod(128)))).toVar();
        // Each crystal has a face of its own and flashes for the few directions that fit it.
        const fits = fract(r.z.add(dot(H.xz, r.xy.sub(0.5)).mul(26))).sub(0.5).abs(), d = length(fract(g).sub(r.xy.mul(0.5).add(0.25)));
        spark.addAssign(smoothstep(0.02, 0.007, fits).mul(smoothstep(0.24, 0.08, d)).mul(r.w.mul(r.w).mul(r.w)).mul(n ? fract(level) : fract(level).oneMinus()));
      }
      spark.mulAssign(snow.mul(soft.mul(0.75).add(thrown).add(0.25)).mul(dim).mul(smoothstep(70, 25, away)).mul(2.4));
    });

    if (thick) { colour.assign(mix(mix(vec3(...paving[0]), vec3(...paving[1]), wet), colour, held)); rough.assign(mix(mix(float(0.9), float(0.3), wet), rough.sub(cover.oneMinus().mul(0.35)), held)); tilt.mulAssign(held); spark.mulAssign(held); snow.mulAssign(held); glow.mulAssign(held); }
    const wash = () => {
      if (washed === undefined) return;
      // The waves keep a band at the shore bare: dark wet rock, brown with weed at its foot, and snow that ends unevenly above it.
      const up = world.y.add(big.z.sub(0.5).mul(1.6)).add(lumps.z.sub(0.5).mul(1.1)).add(crumbs.z.sub(0.5).mul(0.5)).toVar(), bare = smoothstep(washed * 0.8, washed * 1.15, up).oneMinus().mul(smoothstep(-1, 1.5, beyond)).toVar(), soaked = smoothstep(washed * 0.25, washed * 0.9, up).oneMinus().toVar();
      const grain = crumbs.z.mul(0.6).add(fine.z.mul(0.5)).add(0.45).toVar(), rock = mix(vec3(0.2, 0.19, 0.18), vec3(0.1, 0.092, 0.085), lumps.z).mul(grain).toVar(); rock.assign(mix(rock, vec3(0.032, 0.026, 0.014).mul(grain.add(0.3)), smoothstep(0.1, 0.75, world.y.add(ripples.z.sub(0.5))).oneMinus().mul(0.85)));
      colour.assign(mix(colour, rock.mul(mix(float(1), float(0.5), soaked)), bare)); rough.assign(mix(rough, mix(float(0.85), float(0.32), soaked), bare)); tilt.assign(mix(tilt, slope(lumps).mul(0.32).add(slope(crumbs).mul(0.3)).add(slope(fine).mul(0.14)), bare)); spark.mulAssign(bare.oneMinus()); snow.mulAssign(bare.oneMinus()); glow.mulAssign(bare.oneMinus());
    };
    if (washed !== undefined && !thawed) wash();
    if (thawed) {
      // Heath: brown heather, rusty dwarf birch in low cushions, straw of last year and pale lichen, each where the clouds say, and grey stones of all sizes between them. Old snow ends on it in a torn grey rim.
      const torn = facts.z.add(lumps.z.sub(0.5).mul(0.34)).add(crumbs.z.sub(0.5).mul(0.26)).add(fine.z.sub(0.5).mul(0.12)).toVar(), lies = smoothstep(0.42, 0.5, torn).toVar(), bare = lies.oneMinus().toVar();
      const even = (t: Vec4, from: number) => mix(t, vec4(0.502, 0.502, 0.5, 0), smoothstep(from, from * 4, span)) as unknown as Vec4, turned = vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6))).toVar(), wide2 = texture(map, turned.mul(0.0047).add(0.3)).toVar();
      const tufts = even(mix(texture(map, turned.mul(0.47).add(big.xy)), texture(map, p.mul(0.29).add(wide2.xy)), 0.5) as unknown as Vec4, 0.04).toVar(), twigs = even(texture(map, turned.mul(1.9)) as unknown as Vec4, 0.07).toVar(), blades = even(texture(map, turned.mul(6.1)) as unknown as Vec4, 0.02).toVar();
      const plants = mix(vec3(0.075, 0.066, 0.03), vec3(0.155, 0.125, 0.052), smoothstep(0.4, 0.62, lumps.z.mul(0.45).add(tufts.z.mul(0.35)).add(big.z.mul(0.2)))).toVar();
      plants.assign(mix(plants, vec3(0.135, 0.056, 0.026), smoothstep(0.5, 0.62, tufts.z.mul(0.4).add(crumbs.z.mul(0.25)).add(wide2.z.mul(0.35))).mul(0.72)));
      plants.assign(mix(plants, vec3(0.062, 0.085, 0.027), smoothstep(0.52, 0.64, big.z.mul(0.5).add(tufts.z.mul(0.3)).add(facts.y.mul(0.2))).mul(0.65)));
      if (coast) {
        // Grass of last year, pale and lying down, olive green where it is wet or sheep have been, and brown heather on the dry humps, in fields of some metres with soft edges.
        const fields = wide2.z.mul(0.35).add(big.z.mul(0.4)).add(tufts.z.mul(0.25)).add(smoothstep(8, 1, beyond).mul(0.06)).toVar(), damp = facts.y.sub(0.498).mul(1.6).toVar();
        plants.assign(mix(vec3(0.088, 0.06, 0.033), mix(vec3(0.2, 0.152, 0.066), vec3(0.262, 0.204, 0.1), lumps.z), smoothstep(0.4, 0.56, fields.add(damp.mul(0.3)))));
        plants.assign(mix(plants, vec3(0.088, 0.106, 0.034), smoothstep(0.5, 0.64, big.w.mul(0.1).add(dunes.z.mul(0.2)).add(wide2.z.mul(0.45)).add(tufts.z.mul(0.25)).add(damp.mul(0.4))).mul(0.78)));
      }
      plants.mulAssign(twigs.z.mul(1.15).add(blades.z.mul(0.9)).add(0.02)); plants.mulAssign(tufts.z.mul(0.9).add(0.55));
      const pale = texture(gravel(), turned.mul(0.31)).toVar(), small = texture(gravel(), p.mul(1.3)).toVar(), stony = smoothstep(0.56, 0.68, wide2.z.mul(0.3).add(big.z.mul(0.35)).add(crumbs.z.mul(0.35)).add(smoothstep(6, 0.5, beyond).mul(0.07)).add(smoothstep(heath - 130, heath + 60, world.y).mul(0.3))).toVar(), stone = smoothstep(0.1, 0.24, pale.w.mul(stony).add(small.w.mul(0.16).mul(stony))).toVar();
      const grit = vec3(0.235, 0.232, 0.222).mul(mix(small.z, pale.z, smoothstep(0.2, 0.3, pale.w)).mul(0.85).add(0.45)).mul(crumbs.z.mul(0.6).add(0.7)), ground2 = mix(plants, grit, coast ? stone.mul(0.5) : max(stone, stony.mul(0.35))).toVar(), slab = float(0).toVar(), cracks = vec2(0).toVar();
      if (coast) {
        // Gneiss that the ice has ground smooth looks out on the humps and wherever the spray comes, with long cracks in which grass grows, darker bands and pale lichen.
        const seam = texture(map, vec2(p.x.mul(0.83).add(p.y.mul(0.56)).mul(0.021), p.y.mul(0.83).sub(p.x.mul(0.56)).mul(0.083)).add(big.xy.mul(0.08))).toVar();
        slab.assign(smoothstep(0.5, 0.56, wide2.z.mul(0.3).add(big.z.mul(0.3)).add(lumps.z.mul(0.25)).add(crumbs.z.mul(0.15)).add(facts.y.sub(0.498).mul(-0.9)).add(smoothstep(9, 1.5, world.y).mul(0.17)).sub(smoothstep(15, 3, beyond).mul(0.3)).sub(0.072)).mul(seam.w.mul(0.75).oneMinus())); cracks.assign(slope(seam as unknown as Vec4).mul(0.35));
        const gneiss = mix(vec3(0.125, 0.12, 0.113), vec3(0.3, 0.292, 0.275), smoothstep(0.34, 0.66, seam.z.mul(0.5).add(crumbs.z.mul(0.25)).add(lumps.z.mul(0.25)))).mul(fine.z.mul(0.45).add(0.78)).mul(seam.w.mul(0.5).oneMinus()); ground2.assign(mix(ground2, mix(gneiss, vec3(0.34, 0.33, 0.27), smoothstep(0.58, 0.66, tufts.z.mul(0.6).add(fine.z.mul(0.4))).mul(0.35)), slab));
      }
      // Around the snow the ground is still soaked with its water, and the snow itself is old: grey with dust, and a little melted into cups.
      ground2.mulAssign(smoothstep(0.1, 0.42, torn).mul(0.38).oneMinus());
      colour.assign(mix(colour.mul(vec3(0.93, 0.915, 0.885)).mul(smoothstep(0.42, 0.66, torn).mul(0.22).add(0.78)), ground2, bare)); rough.assign(mix(float(0.72), float(0.95), bare));
      tilt.assign(mix(tilt.add(slope(crumbs).mul(0.16)), slope(tufts as unknown as Vec4).mul(0.55).add(slope(twigs as unknown as Vec4).mul(0.5)).add(slope(blades as unknown as Vec4).mul(0.28)).add(vec2(pale.x.sub(0.5), pale.y.sub(0.5)).mul(stone).mul(smoothstep(0.02, 0.12, span).oneMinus()).mul(0.9)).mul(slab.mul(0.8).oneMinus()).add(cracks.mul(slab)).add(slope(crumbs).mul(slab).mul(0.16)), bare)); spark.mulAssign(bare.oneMinus().mul(0.4)); snow.mulAssign(bare.oneMinus()); glow.mulAssign(bare.oneMinus());
      // The band at the shore lies over the heath.
      wash();
    }
    if (crags !== undefined) {
      // Dark gneiss in beds, with streaks where water runs down. Snow lies on every ledge, and is caught in the breaks.
      const faces = smoothstep(0.35, 0.65, abs(N.x).div(abs(N.x).add(abs(N.z)).add(1e-4))).toVar(), up = world.y.add(big.z.mul(3.5)).toVar(), wall = (along: number, high: number) => mix(texture(map, vec2(p.x.mul(along), up.mul(high))), texture(map, vec2(p.y.mul(along).add(0.37), up.mul(high))), faces) as unknown as Vec4;
      // A picture that repeats every few metres shows as a weave from afar; before that it goes over into its mean.
      const even = (t: Vec4, from: number) => mix(t, vec4(0.502, 0.502, 0.5, 0), smoothstep(from, from * 3.5, span)) as unknown as Vec4, mass = wall(0.0031, 0.0073).toVar();
      const beds = even(wall(0.017, 0.06), 1.3).toVar(), breaks = even(wall(0.16, 0.23), 0.2).toVar(), chips = even(wall(0.9, 1.3), 0.045).toVar(), runs = wall(0.19, 0.012).toVar();
      const steep = sqrt(max(N.y.mul(N.y).oneMinus(), 0)).div(max(N.y, 0.05)).add(breaks.z.sub(0.5).mul(1.5)).add(beds.z.sub(0.5).mul(0.9)).add(chips.z.sub(0.5).mul(0.5)), bare = smoothstep(crags, crags * 1.22, steep).mul(cleared ? smoothstep(9, 14, beyond) : smoothstep(-0.9, -0.4, beyond)).toVar(); // where snow lies metres deep beside the road, no rock shows in its banks
      const rock = mix(vec3(0.045, 0.048, 0.053), vec3(0.15, 0.147, 0.142), smoothstep(0.3, 0.72, beds.z.mul(0.4).add(breaks.z.mul(0.35)).add(mass.z.mul(0.25)))).mul(chips.z.mul(0.8).add(0.6)).mul(smoothstep(0.5, 0.75, runs.z).mul(smoothstep(0.35, 0.65, big.z)).mul(0.5).oneMinus()).mul(breaks.w.mul(0.4).oneMinus()).toVar(), lean = slope(breaks).mul(0.5).add(slope(chips).mul(0.3)).add(slope(beds).mul(0.3)).toVar();
      colour.assign(mix(colour, rock, bare)); rough.assign(mix(rough, float(0.82), bare)); tilt.assign(mix(tilt, lean, bare)); spark.mulAssign(bare.oneMinus()); snow.mulAssign(bare.oneMinus()); glow.mulAssign(bare.oneMinus());
    }
    if (cleared) {
      // Last year's grass and heather, flat and brown, with lichen on the stones that stand out of it. The snow around it ends in a torn, thin rim.
      // What repeats every few metres goes over into its mean before it shows as a weave.
      const soft2 = (t: Vec4, from: number) => mix(t, vec4(0.502, 0.502, 0.5, 0), smoothstep(from, from * 3.5, span)) as unknown as Vec4, l = soft2(lumps as unknown as Vec4, 0.12).toVar(), c = soft2(crumbs as unknown as Vec4, 0.05).toVar(), f = soft2(fine as unknown as Vec4, 0.015).toVar(), tone = texture(map, p.mul(0.0057)).z.mul(0.5).add(big.z.mul(0.5)).toVar();
      // Snow stays in the hollows between the tufts and the stones, so a patch is torn into pieces of some metres, also seen from afar.
      const torn = soft2(texture(map, p.mul(0.027)) as unknown as Vec4, 0.9).toVar(), bits = soft2(texture(map, p.yx.mul(0.071)) as unknown as Vec4, 0.35).toVar(), gaps = torn.z.sub(0.5).mul(1.1).add(bits.z.sub(0.5).mul(0.8)).toVar();
      const open = smoothstep(0.42, 0.56, facts.z.mul(0.64).add(gaps.mul(1.3).mul(smoothstep(0.1, 0.4, facts.z))).add(l.z.sub(0.5).mul(0.42)).add(c.z.sub(0.5).mul(0.3)).add(f.z.sub(0.5).mul(0.16))).mul(inside).toVar(), stone = smoothstep(0.52, 0.6, l.z.mul(0.25).add(c.z.mul(0.2)).add(bits.z.mul(0.35)).add(tone.mul(0.2))).toVar();
      const turf = mix(vec3(0.05, 0.034, 0.022), vec3(0.115, 0.085, 0.046), smoothstep(0.35, 0.65, c.z.mul(0.3).add(torn.w.mul(0.15)).add(bits.z.mul(0.3)).add(tone.mul(0.3)))), plain = mix(turf, mix(vec3(0.085, 0.085, 0.083), vec3(0.17, 0.165, 0.155), c.z), stone).mul(f.z.mul(0.9).add(0.5));
      colour.assign(mix(colour, plain, open)); rough.assign(mix(rough, float(0.93), open)); tilt.assign(mix(tilt, slope(l).mul(0.5).add(slope(c).mul(0.6)).add(slope(f).mul(0.3)), open)); spark.mulAssign(open.oneMinus()); snow.mulAssign(open.oneMinus()); glow.mulAssign(open.oneMinus());
    }
    const turned = normalize(N.sub(vec3(tilt.x, 0, tilt.y))).toVar();
    if (afar) {
      const look = afar(N as unknown as Vec3, away as unknown as Float, beyond as unknown as Float), much = look.much.toVar(), near = much.oneMinus();
      colour.assign(mix(colour, look.colour, much)); rough.assign(mix(rough, float(0.92), much)); turned.assign(normalize(mix(turned, look.normal, much))); spark.mulAssign(near); snow.mulAssign(near); glow.mulAssign(near); OPEN.assign(mix(float(1), look.ao, much));
    }
    ROUGH.assign(rough); SPARK.assign(spark); SNOWY.assign(snow); GLOW.assign(glow);
    NORMAL.assign(normalize(cameraViewMatrix.mul(vec4(turned, 0)).xyz));
    return vec4(colour, 1);
  })();
  m.roughnessNode = ROUGH; m.normalNode = NORMAL; m.emissiveNode = GLOW; if (afar) m.aoNode = OPEN;
  return m;
}
