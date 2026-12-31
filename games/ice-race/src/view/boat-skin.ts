/**
 * What the race boats are made of: lacquer with a clear coat, white gelcoat, black plastic, worn vinyl, foam on the floor, rope, steel, glass and cloth.
 * All boats share the shapes, so a place on a boat is known by its position, and the traces of weather and use are worked out from that: the wet lower
 * part, drops that run off, salt, scuffs, and frost where it is out of the wind. Two reads of the noise picture for each pixel.
 */
import { Color, DataTexture, DoubleSide, type Mesh, type Object3D, type Texture } from 'three';
import { MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { abs, attribute, cameraPosition, cos, float, Fn, fract, floor, frontFacing, max, min, mix, normalGeometry, normalize, normalLocal, normalWorldGeometry, positionGeometry, positionLocal, positionWorld, property, reflect, select, sin, smoothstep, step, texture, uniform, uv, varying, vec2, vec3 } from 'three/tsl';
import { NOISE as SHARED } from './noise.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;

/** The clouds, cracks and grain of the shared noise. The shared picture itself is turned into slopes when a world opens, so the boats keep one of their own. */
export const NOISE = (() => { const { data, width } = SHARED.image as { data: Uint8Array; width: number }, t = new DataTexture(data, width, width, SHARED.format as never); t.wrapS = SHARED.wrapS; t.wrapT = SHARED.wrapT; t.magFilter = SHARED.magFilter; t.minFilter = SHARED.minFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; })();

/** How a boat is doing. Its parts carry this along, so the materials need not be made for each boat. */
export interface State { /** Seconds of the world. */ time: number; /** 0 to 1. */ wet: number; /** Speed, 1 at 28 m/s. */ fast: number; /** How far drops have run. */ run: number; /** The colour of its player. */ paint: Color }
const REST: State = { time: 0, wet: 0.5, fast: 0, run: 0, paint: new Color(0x888888) };
const of = (name: 'time' | 'wet' | 'fast' | 'run') => uniform(0).onObjectUpdate(((f: { object: Object3D }) => ((f.object.userData.state as State | undefined) ?? REST)[name]) as never) as unknown as Float;
const paint = uniform(new Color()).onObjectUpdate(((f: { object: Object3D }) => ((f.object.userData.state as State | undefined) ?? REST).paint) as never) as unknown as Vec3;
/** Values that a colour works out and other parts of the material use as well. */
const handed = (name: string) => property('float', name) as unknown as Float & { assign(v: Node | number): void };
/** Where the zero of a part lies in the boat: the engine hangs lower down at the stern. */
const from = uniform(0).onObjectUpdate(((f: { object: Object3D }) => (f.object.userData.rise as number | undefined) ?? 0) as never) as unknown as Float;
const wet = of('wet'), fast = of('fast'), run = of('run'), time = of('time');
/** Marks everything in `root` as part of a boat that is doing like this. */
export function carry(root: Object3D, state: State, rise = 0) { root.traverse((o) => { if ((o as Mesh).isMesh) { o.userData.state = state; o.userData.rise = rise; } }); }

interface Place { p: Vec3; n: Vec3; /** 1 facing up. */ up: Float; q: Vec2; broad: Vec3; fine: Vec3; y: Float }
/** Where this pixel is on the boat, and the noise there, laid on from the side that it faces. */
const place = (): Place => {
  const p = positionGeometry.add(vec3(0, from, 0)).toVar() as unknown as Vec3, n = normalize(normalGeometry).toVar() as unknown as Vec3, a = abs(n).toVar();
  const q = select(a.y.greaterThan(max(a.x, a.z)), p.xz, select(a.x.greaterThan(a.z), p.zy, p.xy)).toVar() as unknown as Vec2;
  return { p, n, q, up: select(frontFacing, n.y, n.y.negate()) as unknown as Float, y: p.y as unknown as Float, broad: texture(NOISE, q.mul(0.31)).xyz.toVar() as unknown as Vec3, fine: texture(NOISE, q.mul(vec2(1.7, 1.9)).add(0.37)).xyz.toVar() as unknown as Vec3 };
};
/** Fine snow and frost, where the wind of the ride does not get at it: 1 where it lies. `shelter` says how well a place is covered. */
const frost = ({ up, broad, fine }: Place, shelter: Float) => smoothstep(0.62, 0.8, shelter.mul(0.62).add(broad.x.mul(0.5)).add(fine.x.mul(0.22)).add(fine.z.mul(0.03))).mul(smoothstep(0.4, 0.9, up)).toVar();
/** Half the width of the pit, as in hull.ts, to know where the deck meets its edge. */
const near = (v: Float, at: number, reach: number) => abs(v.sub(at)).div(reach).oneMinus().clamp(0, 1) as unknown as Float;
/** Water that runs down in thin lines and is blown to the stern. x: a drop or its trail, y: only the drop. */
const drops = (q: Vec2, much: Float) => {
  const a = q.x.add(q.y.mul(fast.mul(1.3))).mul(26).toVar(), column = floor(a), own = fract(sin(column.mul(91.7)).mul(437.5)).toVar(), across = abs(fract(a).sub(0.5)).toVar(), down = fract(q.y.mul(own.mul(1.3).add(0.9)).add(run.mul(own.mul(0.8).add(0.6))).add(own.mul(7))).toVar();
  const thin = smoothstep(0.34, 0.1, across.add(down.mul(0.22))), there = step(own, much);
  return vec2(thin.mul(smoothstep(0.9, 0, down)).mul(there), smoothstep(0.3, 0.12, across).mul(smoothstep(0.16, 0.07, down)).mul(there)).toVar();
};

const lacquered = (base: Vec3, white: boolean) => {
  const m = new MeshPhysicalNodeMaterial({ side: DoubleSide }), s = handed('b_sheen'), rough = handed('b_rough'), coat = handed('b_coat');
  m.colorNode = Fn(() => {
    const at = place(), { p, y, up, broad, fine } = at, c = vec3(base).toVar(), low = smoothstep(0.34, 0.02, y.add(broad.x.sub(0.5).mul(0.3))).mul(smoothstep(0.5, 0.2, up)).toVar(), side = smoothstep(0.6, 0.3, up).toVar();
    // Paint that has seen some summers: paler above, and never the same all over.
    c.mulAssign(broad.x.sub(0.5).mul(0.3).add(1)); c.assign(mix(c, vec3(c.dot(vec3(0.3, 0.6, 0.1))).add(0.02), smoothstep(0.5, 1, up).mul(0.06)));
    // Quays and ice have left long scratches where the hull is widest, down to the white below the paint, or grey on white.
    const scratch = texture(NOISE, vec2(p.z.mul(0.21), y.mul(3.1))).xyz.toVar(), rub = near(y, 0.42, 0.34).mul(side).mul(smoothstep(-2.5, 0.6, p.z)), scuff = smoothstep(0.7, 0.76, scratch.x.add(rub.mul(0.2)).add(fine.y.mul(0.05))).mul(rub).toVar();
    c.assign(mix(c, white ? vec3(0.3, 0.31, 0.31) : vec3(0.62, 0.63, 0.62), scuff.mul(0.55)));
    if (white) {
      // A brown line where it lies in the water, and a little green below that. Soot of the engine on the stern.
      c.assign(mix(c, vec3(0.34, 0.29, 0.19), near(y.add(broad.x.sub(0.5).mul(0.1)), 0.02, 0.09).mul(fine.x.mul(0.7).add(0.15)).mul(side))); c.assign(mix(c, vec3(0.2, 0.25, 0.2), smoothstep(-0.02, -0.3, y).mul(fine.x).mul(0.5)));
      c.assign(mix(c, vec3(0.1, 0.1, 0.105), smoothstep(-2.3, -2.36, p.z).mul(smoothstep(0.62, 0.05, vec2(p.x.mul(0.9), y.sub(0.28)).length().add(broad.x.sub(0.5).mul(0.5)))).mul(0.42)));
    }
    const damp = low.mul(wet).toVar(), wash = drops(vec2(select(abs(at.n.x).greaterThan(abs(at.n.z)), p.z, p.x), y), wet.mul(0.75) as unknown as Float).mul(side).toVar();
    // Salt dries where the spray no longer reaches.
    const salt = smoothstep(0.58, 0.86, broad.x.mul(0.65).add(fine.x.mul(0.5)).add(near(y, 0.36, 0.3).mul(0.16))).mul(damp.oneMinus()).mul(wash.x.oneMinus()).toVar();
    c.assign(mix(c, vec3(0.7, 0.72, 0.74), salt.mul(white ? 0.1 : 0.16))); c.mulAssign(damp.mul(0.28).add(wash.x.mul(0.16)).oneMinus());
    const corner = max(near(p.z, 1.02, 0.2).mul(0.75), max(near(p.z, -1.8, 0.14), near(p.z, 1.62, 0.23).mul(near(p.x, 0, 0.24)))).mul(step(0.5, y)), snow = frost(at, corner);
    c.assign(mix(c, vec3(0.86, 0.89, 0.93), snow.mul(0.95)));
    rough.assign(mix(mix(mix(0.42, 0.62, salt), 0.2, damp), 0.95, max(snow, scuff.mul(0.4)))); s.assign(max(wash.y, damp)); coat.assign(snow.oneMinus().mul(scuff.mul(0.7).oneMinus()).mul(salt.mul(0.55).oneMinus()));
    return c;
  })();
  m.roughnessNode = rough; m.clearcoatRoughnessNode = mix(float(white ? 0.16 : 0.09), 0.03, s);
  // Low sides mirror the dark sea and not the snow around it, in the broken lines of its waves.
  m.clearcoatNode = Fn(() => { const r = reflect(normalize(positionWorld.sub(cameraPosition)), normalWorldGeometry).toVar(), sea = smoothstep(0.02, -0.12, r.y.add(sin(positionWorld.y.mul(38).add(positionWorld.x.add(positionWorld.z).mul(5)).add(time.mul(3))).mul(0.05))); return coat.mul(sea.mul(0.72).oneMinus()); })();
  return m;
};
/** Glossy lacquer in the colour of the player. */
export const lacquer = () => { const m = lacquered(paint, false); m.name = 'lacquer'; return m; };
export const gelcoat = () => { const m = lacquered(vec3(0.76, 0.81, 0.83) as unknown as Vec3, true); m.name = 'gelcoat'; return m; };

/** Any other solid thing on deck: `wear` makes its edges and high places paler, `shelter` is where frost may lie. */
function solid(color: Vec3 | ((at: Place) => Vec3), { rough = 0.6, metal = 0, wear = 0.3, shine = 0.35, frosty = 0.55 }: { rough?: number; metal?: number; wear?: number; shine?: number; frosty?: number } = {}) {
  const m = new MeshStandardNodeMaterial({ side: DoubleSide }), r = handed('b_rough'), dull = handed('b_dull');
  m.colorNode = Fn(() => {
    const at = place(), { p, broad, fine } = at, c = vec3(typeof color === 'function' ? color(at) : color).toVar(), used = smoothstep(0.5, 0.75, broad.x.mul(0.6).add(fine.x.mul(0.45))).toVar();
    c.assign(mix(c, vec3(c.dot(vec3(0.3, 0.6, 0.1))).mul(1.6).add(0.03), used.mul(wear))); c.mulAssign(fine.x.mul(0.3).add(0.85));
    const damp = smoothstep(0.5, 0.35, broad.y.add(broad.x)).mul(wet).toVar(), cold = frost(at, float(frosty).add(near(p.z as unknown as Float, -1.55, 0.5).mul(0.2)) as unknown as Float);
    c.mulAssign(damp.mul(0.25).oneMinus()); c.assign(mix(c, vec3(0.84, 0.88, 0.92), cold.mul(0.85)));
    r.assign(mix(mix(mix(float(rough), min(float(rough).add(0.25), 1), used), shine, damp), 0.95, cold)); dull.assign(cold.oneMinus()); return c;
  })();
  m.roughnessNode = r; m.metalnessNode = dull.mul(metal); return m;
}
const named = <T extends { name: string }>(name: string, m: T) => { m.name = name; return m; };
export const plastic = () => named('plastic', solid(vec3(0.0125, 0.0165, 0.02) as unknown as Vec3, { rough: 0.5, wear: 0.35, frosty: 0.3 }));
export const steel = () => named('rails', solid(vec3(0.62, 0.66, 0.68) as unknown as Vec3, { rough: 0.2, metal: 0.92, wear: 0.1, frosty: 0.42 }));
/** Vinyl with creases that the weather has opened, and a pale top where bears have leaned on it for years. */
export const vinyl = () => named('vinyl', solid(({ p, fine, broad }) => {
  const crack = smoothstep(0.55, 0.95, texture(NOISE, vec2(p.x.add(p.z).mul(2.6), p.y.mul(3.4).add(p.z))).y).toVar(), seam = smoothstep(0.012, 0.004, abs(abs(p.x).sub(0.115))).mul(step(p.z, -1)), rubbed = smoothstep(0.7, 0.8, p.y.add(broad.x.sub(0.5).mul(0.12))).mul(step(p.z, -1));
  return mix(mix(vec3(0.03, 0.037, 0.043), vec3(0.1, 0.105, 0.105), rubbed.mul(0.7)), vec3(0.012), max(crack.mul(0.65), seam.mul(0.8))).mul(fine.z.mul(0.2).add(0.9)) as unknown as Vec3;
}, { rough: 0.55, wear: 0.12, frosty: 0.36 }));
/** Red things: the fire extinguisher with its label, and the petrol tank with ribs. */
export const tins = () => named('tins', solid(({ p }) => {
  const bottle = smoothstep(0.1, 0.09, vec2(p.x.add(0.62), p.z.add(1.5)).length()), label = near(p.y, 0.42, 0.075).greaterThan(0).select(1, 0).mul(bottle), print = step(0.5, fract(p.y.mul(62))).mul(step(abs(p.y.sub(0.41)), 0.035)).mul(step(p.x.add(0.62), 0.01));
  const rib = smoothstep(0.35, 0.1, abs(fract(p.z.mul(13)).sub(0.5))).mul(bottle.oneMinus());
  return mix(vec3(0.5, 0.025, 0.012).mul(rib.mul(0.35).oneMinus()), mix(vec3(0.72, 0.7, 0.64), vec3(0.08), print.mul(0.8)), label) as unknown as Vec3;
}, { rough: 0.32, wear: 0.12, frosty: 0.36 }));
/** Laid rope: strands that wind around it, with a blue thread. */
export const line = () => named('rope', solid(({ fine }) => {
  const turn = fract(uv().x.mul(34).add(uv().y)).toVar(), strand = fract(turn.mul(3)).sub(0.5).abs().mul(2);
  return mix(vec3(0.62, 0.23, 0.045), vec3(0.06, 0.14, 0.3), step(0.86, turn)).mul(strand.oneMinus().mul(0.7).add(0.4)).mul(fine.x.mul(0.6).add(0.65)) as unknown as Vec3;
}, { rough: 0.95, wear: 0.2, frosty: 0.42 }));
/** Foam with grooves on the floor: water stands towards the stern, snow in the corners, and claws have been at it where the bear stands. */
export const matting = (map: Texture) => {
  const m = named('matting', new MeshStandardNodeMaterial({ side: DoubleSide })), rough = handed('b_rough');
  m.colorNode = Fn(() => {
    const at = place(), { p, broad, fine } = at, c = texture(map, uv()).rgb.mul(fine.x.mul(0.5).add(0.72)).toVar(), knob = sin(p.x.mul(190)).mul(sin(p.z.mul(190))).mul(0.14).add(1);
    c.mulAssign(knob); const claw = abs(fract(p.x.mul(16).add(p.z.mul(2.2)).add(broad.x.mul(1.5))).sub(0.5)), feet = smoothstep(0.34, 0.12, vec2(abs(p.x).sub(0.25), p.z.add(0.55)).length()).mul(smoothstep(0.42, 0.6, broad.x.mul(0.5).add(fine.x.mul(0.5))));
    c.assign(mix(c, vec3(0.2, 0.22, 0.225), smoothstep(0.1, 0.03, claw).mul(feet).mul(0.8)));
    const pool = smoothstep(0.52, 0.6, broad.x.mul(0.7).add(p.z.mul(-0.16)).add(fine.x.mul(0.12))).mul(wet).toVar(), cold = frost(at, max(max(near(p.z, -1.72, 0.32), near(p.z, 0.93, 0.35)), smoothstep(0.6, 0.86, abs(p.x)))).toVar();
    c.mulAssign(pool.mul(0.5).oneMinus()); c.assign(mix(c, vec3(0.8, 0.85, 0.9), cold)); rough.assign(mix(mix(0.92, 0.07, pool), 0.95, cold)); return c;
  })();
  m.roughnessNode = rough; return m;
};
/** The windscreen: spray stands on it in drops that the wind drives up and aside, and frost has crept in along its lower edge. */
export const screen = () => {
  const m = named('windscreen', new MeshStandardNodeMaterial({ transparent: true, side: DoubleSide, depthWrite: false })), alpha = handed('b_alpha'), rough = handed('b_rough');
  m.colorNode = Fn(() => {
    const q = uv().mul(vec2(2.2, 0.62)).toVar(), blown = vec2(q.x, q.y.sub(run.mul(0.06))), cell = blown.mul(24).toVar(), id = floor(cell).toVar(), one = fract(sin(id.dot(vec2(127.1, 311.7))).mul(43758.5)).toVar(), two = fract(one.mul(57.3)), away = fract(cell).sub(vec2(one.mul(0.5).add(0.25), two.mul(0.5).add(0.25))).length().toVar(), size = one.mul(one).mul(0.3).add(0.04);
    const drop = smoothstep(size, size.mul(0.72), away).mul(step(two, wet.mul(0.6))).toVar(), noise = texture(NOISE, q.mul(1.3)).xyz.toVar(), film = smoothstep(0.45, 0.8, texture(NOISE, vec2(q.x.mul(2.4), q.y.mul(0.35).sub(run.mul(0.05)))).x).mul(wet), ice = smoothstep(0.42, 0.2, uv().y.add(noise.x.sub(0.5).mul(0.7)).add(noise.y.mul(-0.12))).toVar();
    alpha.assign(max(max(float(0.2).add(film.mul(0.16)), drop.mul(0.62)), ice.mul(0.55))); rough.assign(mix(0.04, 0.8, ice));
    return mix(mix(vec3(0.24, 0.42, 0.5), vec3(0.5, 0.62, 0.68), drop.mul(away.div(size))), vec3(0.82, 0.88, 0.93), ice);
  })();
  m.opacityNode = alpha; m.roughnessNode = rough; return m;
};
/** Cloth that the wind of the ride pulls out straight and beats; at rest it hangs down. `uv.x` runs from the staff to the free end. */
export const cloth = () => {
  const m = named('cloth', new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.85 })), c = paint, t = attribute<'vec2'>('uv', 'vec2').x, u = varying(t), v = uv().y, beat = varying(float(0), 'v_beat') as unknown as Float;
  m.positionNode = Fn(() => {
    const pull = fast.mul(1.5).clamp(0, 1).toVar(), wave = t.mul(mix(4, 8.5, pull)).sub(time.mul(mix(3, 24, pull))).toVar(), big = t.mul(mix(0.05, 0.075, pull)).toVar(), a = sin(wave).add(sin(wave.mul(1.83).add(1)).mul(0.4)), hang = pull.oneMinus().mul(1.15).toVar(), slope = cos(wave).mul(big).mul(5).toVar();
    beat.assign(a.mul(0.5)); normalLocal.assign(normalize(vec3(1, 0, slope)));
    // The staff stands at the zero of this shape; the cloth lies along -z.
    return vec3(positionLocal.x.add(a.mul(big)), positionLocal.y.add(positionLocal.z.mul(sin(hang))).add(sin(wave.mul(0.7)).mul(big).mul(0.35)), positionLocal.z.mul(cos(hang)));
  })();
  m.colorNode = Fn(() => { const weave = sin(u.mul(260)).mul(sin(v.mul(130))).mul(0.06).add(1), hem = smoothstep(0.06, 0.02, u), band = smoothstep(0.015, 0, abs(u.sub(0.3)).sub(0.045)); return mix(mix(c, vec3(0.75, 0.78, 0.79), band), vec3(0.6), hem.mul(0.7)).mul(weave).mul(beat.mul(0.24).add(0.95)); })();
  // The low sun shines through thin cloth.
  m.emissiveNode = c.mul(0.06); return m;
};
