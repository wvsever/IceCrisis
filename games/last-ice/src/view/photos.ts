import { Color, DoubleSide, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector3, Vector4, type Texture } from 'three';
import { own as mine, Solid, type Skin, type Surface } from './solid';
import { abs, clamp, dFdx, dFdy, dot, float, If, int, mix, normalGeometry, normalize, normalWorldGeometry, positionGeometry, pow, select, smoothstep, vec2, vec3, type N } from './tsl';

/** Photographed surfaces, free of rights (CC0). See public/CREDITS.md. */
export const PHOTOS = ['snow', 'snow-crust', 'ice', 'sea-ice', 'paint', 'panel', 'plates', 'peeling', 'rust', 'tread', 'grate', 'container', 'corrugated', 'diamond'] as const;
export type Photo = (typeof PHOTOS)[number];
/** How bright each picture is on average, so that `paint` gives the tint's own brightness. */
const MEAN: Record<Photo, number> = { 'snow': 0.858, 'snow-crust': 0.383, 'ice': 0.099, 'sea-ice': 0.278, 'paint': 0.053, 'panel': 0.049, 'plates': 0.068, 'peeling': 0.079, 'rust': 0.063, 'tread': 0.032, 'grate': 0.117, 'container': 0.146, 'corrugated': 0.128, 'diamond': 0.157 };
export interface Maps { mean: number; color: Texture; normal: Texture; /** R shade in crevices, G roughness, B metal. */ arm: Texture }

const loader = new TextureLoader();
/** Fetches a picture like the models and shows it through <img>, which also works in a sandboxed frame; asks for it directly if that fails. */
export async function loadPicture(url: string): Promise<Texture> {
  try {
    const answer = await fetch(url); if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
    const local = URL.createObjectURL(new Blob([await answer.arrayBuffer()], { type: 'image/webp' }));
    try { return await loader.loadAsync(local); } finally { URL.revokeObjectURL(local); }
  } catch { return loader.loadAsync(url); }
}

export async function loadPhotos(step: () => void): Promise<Record<Photo, Maps>> {
  const one = async (name: string, color: boolean) => { const t = await loadPicture(`photos/${name}.webp`); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 4; if (color) t.colorSpace = SRGBColorSpace; step(); return t; };
  return Object.fromEntries(await Promise.all(PHOTOS.map(async (p) => { const [color, normal, arm] = await Promise.all([one(`${p}-color`, true), one(`${p}-normal`, false), one(`${p}-arm`, false)]); return [p, { mean: MEAN[p], color, normal, arm }] as const; }))) as Record<Photo, Maps>;
}

/** What an `extra` works with. */
export interface Print extends Surface {
  /** May be changed: the colour of the picture, shade in crevices. `rough`, `metal`, `lean` and `glow` are those of the picture too. */ albedo: N; shade: N;
  /** The picture's own shade, roughness and metal, untouched. */ arm: N;
  /** Position and normal in the space that the picture is fixed to; `W` and `N` are always in the world. `aN`: the size of each part of `Q`. */ P: N; Q: N; aN: N;
  /** 0 to 1, slow noise. */ grain: N;
  /** The scene's noise at a place, R, G, B and A. */ noise: (at: N) => N;
  /** The colour that was asked for. */ tint: N; /** How much the roughness and metal are multiplied, and 1 over the picture's brightness. */ mul: N;
}
/** `place`: reads the picture at another place than where the surface is, such as along a skin that bends: it gives `P` and `Q`. */
export type Extra = ((p: Print) => void) & { place?: () => [N, N] };

export interface Look {
  /** Metres that one picture covers. */
  size?: number;
  /** Multiplies the picture's colour. */
  tint?: number;
  /** 0 to 1: replaces the picture's own hue by the tint and keeps its light and dark, as if painted. */
  paint?: number;
  /** Multiplies the photographed roughness and metal. */
  rough?: number; metal?: number;
  /** Depth of the relief. */
  relief?: number;
  /** 0 to 1: snow on what faces up. Only for things in the open. */
  snow?: number;
  /** Things that move or are drawn many times keep the picture fixed to themselves. Default: fixed to the world. */
  own?: boolean;
  /** Mixes the three directions, for round and rough shapes. The default picks one, which is three times cheaper and right for flat faces. */
  round?: boolean;
  /** Runs in the shader after the picture is read. Keep it a constant of the module: materials with the same function share a shader. */
  extra?: Extra;
}

/** A slope along two directions of the picture, put in the space of the surface. */
const leanOf = (t: N, axis: number): N => (axis === 0 ? vec3(0, t.y, t.x) : axis === 1 ? vec3(t.x, 0, t.y) : vec3(t.x, t.y, 0));

const skins = new Map<unknown, Skin[]>(), nothing = {};
/** The skin of one kind of photographed surface; the same kind gives the same skin. */
function skinOf(fixed: boolean, round: boolean, extra?: Extra): Skin {
  const key = extra ?? nothing, at = +fixed * 2 + +round; let list = skins.get(key); if (!list) skins.set(key, list = []);
  return (list[at] ??= (s) => {
    const look = mine('look', 'vec4'), mul = mine('mul', 'vec3'), tint = mine('tint', 'color'), noise = (p: N) => mine('noise', 'texture').sample(p), { rough, metal, lean } = s;
    const [at0, out0] = extra?.place?.() ?? (fixed ? [positionGeometry, normalGeometry.toVarying()] : [s.W, normalWorldGeometry]), P = at0.toVar(), Q = normalize(out0).toVar(), aN = abs(Q).toVar(), q = P.mul(look.x).toVar(), qx = dFdx(q).toVar(), qy = dFdy(q).toVar(), albedo = vec3(0).toVar(), arm = vec3(0).toVar(), g = vec3(0).toVar();
    const slope = (p: N) => p.xy.mul(2).sub(1), read = (name: string, u: N) => mine(name, 'texture').sample(u);
    if (round) {
      const w = pow(aN, vec3(5)).toVar(); w.divAssign(w.x.add(w.y).add(w.z));
      const mixed = (name: string) => read(name, q.zy).rgb.mul(w.x).add(read(name, q.xz).rgb.mul(w.y)).add(read(name, q.xy).rgb.mul(w.z));
      albedo.assign(mixed('color')); arm.assign(mixed('arm'));
      g.assign(leanOf(slope(read('normal', q.zy)), 0).mul(w.x).add(leanOf(slope(read('normal', q.xz)), 1).mul(w.y)).add(leanOf(slope(read('normal', q.xy)), 2).mul(w.z)));
    } else {
      const axis = select(aN.y.greaterThan(0.6), int(1), select(aN.x.greaterThan(aN.z), int(0), int(2))).toVar(), pick = (v: N) => select(axis.equal(0), v.zy, select(axis.equal(1), v.xz, v.xy)), u = pick(q).toVar(), ux = pick(qx).toVar(), uy = pick(qy).toVar();
      albedo.assign(read('color', u).grad(ux, uy).rgb); arm.assign(read('arm', u).grad(ux, uy).rgb); const t = slope(read('normal', u).grad(ux, uy)).toVar();
      g.assign(select(axis.equal(0), leanOf(t, 0), select(axis.equal(1), leanOf(t, 1), leanOf(t, 2))));
    }
    albedo.assign(mix(albedo.mul(tint), tint.mul(dot(albedo, vec3(0.3333))).mul(mul.z), look.y));
    // The material's own numbers still count, after the picture's.
    const own = vec2(rough, metal).toVar(), shade = arm.r.toVar(); rough.assign(arm.g.mul(mul.x)); metal.assign(arm.b.mul(mul.y)); lean.assign(g);
    const grain = noise(select(aN.y.greaterThan(0.6), P.xz, select(aN.x.greaterThan(aN.z), P.zy, P.xy)).mul(0.07)).r.toVar();
    extra?.({ ...s, albedo, shade, arm, P, Q, aN, grain, noise, tint, mul });
    If(look.w.greaterThan(0), () => {
      const up = Q.y, lies = look.w.mul(smoothstep(0.55, 0.85, up)).mul(smoothstep(0.36, 0.56, grain.mul(0.75).add(noise(s.W.xz.mul(0.31)).r.mul(0.25)).add(up.mul(0.1)))).toVar();
      albedo.assign(mix(albedo, vec3(0.72, 0.78, 0.85), lies)); rough.assign(mix(rough, 0.95, lies)); metal.mulAssign(lies.oneMinus()); lean.mulAssign(lies.mul(0.7).oneMinus()); shade.assign(mix(shade, 1, lies));
    });
    rough.assign(clamp(rough, 0.05, 1).mul(own.x)); metal.assign(clamp(metal, 0, 1).mul(own.y)); lean.mulAssign(look.z); s.color.rgb.mulAssign(albedo.mul(mix(float(0.55), 1, shade)));
  });
}

/** A physically based material from photographs. It needs no texture coordinates: it is projected along the axes. */
/** The name of a photographed material: its picture and its colour. */
export const photographed = (name: Photo, look: Look) => `${name} #${(look.tint ?? 0xffffff).toString(16).padStart(6, '0')}`;
export function photo(maps: Maps, noise: Texture, look: Look = {}): Solid {
  const { own = false, round = false, extra } = look, m = new Solid({ roughness: 1, metalness: 1 });
  m.shadowSide = DoubleSide; m.fixed = own;
  return m.wear(skinOf(own, round, extra), {
    color: maps.color, normal: maps.normal, arm: maps.arm, noise, tint: new Color(look.tint ?? 0xffffff),
    /** 1 over the metres of the picture, paint, relief, snow. */ look: new Vector4(1 / (look.size ?? 2), look.paint ?? 0, look.relief ?? 1, look.snow ?? 0), mul: new Vector3(look.rough ?? 1, look.metal ?? 1, 1 / maps.mean),
  });
}
