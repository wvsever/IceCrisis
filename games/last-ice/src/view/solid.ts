import { DoubleSide, Material, type MeshStandardMaterial, type Object3D } from 'three';
import { MeshStandardNodeMaterial, PhysicalLightingModel } from 'three/webgpu';
import { looksUp, printSun, SHARE, shadeAround, LIGHTS } from './light-shade';
import { abs, cameraViewMatrix, clamp, diffuseColor, diffuseContribution, dot, exp2, faceDirection, Fn, If, length, materialMetalness, materialReference, materialRoughness, max, metalness, min, mix, modelNormalMatrix, normalize, normalWorldGeometry, pow, positionWorld, property, roughness, smoothstep, vec2, vec3, vec4, type N } from './tsl';

/** What a skin may read and change, before any light falls on it. All are variables of the shader: change them with `assign`, `mulAssign` and so on. */
export interface Surface {
  /** The colour, with opacity in `a`; it starts as the material's own colour and `map`. */ color: N;
  /** Start as the material's own `roughness` and `metalness`. */ rough: N; metal: N;
  /** How far the surface leans, as a slope: it is taken off the normal. In the world, or in the space of the mesh for a skin that is fixed to it (`own`). */ lean: N;
  /** Light it gives by itself, besides `emissive`. */ glow: N;
  /** Place and normal (of the shape itself, without relief) in the world. */ W: N; N: N;
}
/** One layer of looks. It is called once for every kind of shader that is built, inside the shader. Keep skins as constants of the module (or make each only once): materials whose skins are the same functions share their shader. What differs from one material to the next goes into `material.own`, read with `own(name, type)`. */
export type Skin = (s: Surface) => void;

const color = diffuseColor, rough = property('float', 'sRough'), metal = property('float', 'sMetal'), lean = property('vec3', 'sLean'), glow = property('vec3', 'sGlow'), press = property('vec3', 'sPress');
const ids = new WeakMap<object, number>(); let last = 0;
const idOf = (o: object) => { let n = ids.get(o); if (!n) ids.set(o, n = ++last); return n; };

/** One node for each name: every new node of a texture would take one of the 16 places for textures. */
const owned = new Map<string, N>();
/** A number, vector, colour or texture of the material that is being drawn, from its `own`. It is not part of the shader, so materials can share one. For a picture: `own('map', 'texture').sample(at)`, then `.level(0)`, `.grad(x, y)` as needed. */
export const own = (name: string, type: string): N => { const key = `${type} ${name}`; let n = owned.get(key); if (!n) owned.set(key, n = materialReference(`own.${name}`, type)); return n; };

class Shading extends PhysicalLightingModel {
  /** Fur and hollows change the light from all around after it has been worked out. */
  override indirect(builder: N) {
    this.indirectDiffuse(builder); this.indirectSpecular(builder);
    const { reflectedLight } = builder.context, { open, facing } = shadeAround(builder);
    reflectedLight.indirectSpecular.mulAssign(clamp(pow(clamp(facing, 0, 1).add(open), exp2(roughness.mul(-16).sub(1))).sub(1).add(open), 0, 1));
    if (builder.material.fur) reflectedLight.indirectDiffuse.mulAssign(mix(0.88, 1, smoothstep(0, 0.8, facing)).mul(1.3)); // Between the hairs at its edge fur is darker.
  }
}

/** Prints in the snow, and wet ones on steel. */
function printed() {
  printSun.assign(1); press.assign(vec3(0));
  const up = normalWorldGeometry.y;
  If(up.greaterThan(0.6), () => {
    const wide = SHARE.printAt.z, q = positionWorld.xz.sub(SHARE.printAt.xy).div(wide).add(0.5).toVar(), edge = abs(q.mul(2).sub(1)), at = (p: N) => SHARE.prints.sample(p).level(0);
    If(max(edge.x, edge.y).lessThan(0.99), () => {
      const s = at(q).toVar();
      If(s.a.greaterThan(0.01).and(abs(s.b.div(s.a).sub(positionWorld.y)).lessThan(0.3)), () => {
        const bright = dot(diffuseColor.rgb, vec3(0.333)), snowy = smoothstep(0.24, 0.42, bright).mul(smoothstep(0.5, 0.75, roughness)).mul(clamp(metalness.mul(2), 0, 1).oneMinus()).toVar(), e = 1 / 2048;
        const g = vec2(at(q.add(vec2(e, 0))).r.sub(at(q.sub(vec2(e, 0))).r), at(q.add(vec2(0, e))).r.sub(at(q.sub(vec2(0, e))).r)).div(wide.mul(2 * e));
        press.assign(vec3(g.x, 0, g.y).mul(1.1).mul(snowy));
        // The rim throws its own small shadow into the hollow.
        const flat = max(length(SHARE.toSun.xz), 0.05).toVar(), way = SHARE.toSun.xz.div(flat), rise = SHARE.toSun.y.div(flat);
        for (let n = 1; n < 7; n++) { const r = n * 0.016; printSun.assign(min(printSun, smoothstep(0, 0.012, at(q.add(way.mul(r).div(wide))).r.sub(s.r).sub(rise.mul(r))).oneMinus())); }
        printSun.assign(mix(1, printSun, snowy));
        const deep = clamp(s.r.mul(-16), 0, 1).mul(snowy), film = s.g.mul(snowy.oneMinus()).toVar(), tone = mix(vec3(1), vec3(0.74, 0.81, 0.89), deep).mul(film.mul(0.5).oneMinus()).toVar();
        diffuseColor.rgb.mulAssign(tone); diffuseContribution.mulAssign(tone); roughness.assign(mix(roughness, 0.14, film.mul(0.85)));
      });
    });
  });
}

/**
 * Every lit surface of the game. It takes the usual settings of a standard material and any number of skins, and stands in the light of the game: soft shadows, hollows and prints.
 * Do not set `colorNode`, `roughnessNode`, `normalNode` and the like on it; write a skin.
 */
export class Solid extends MeshStandardNodeMaterial {
  /** Changed as a whole, never in place. */
  skins: readonly Skin[] = [];
  /** What the skins read with `own`. */
  own: Record<string, N> = {};
  /** Is fur: its light is softer. */
  fur = false;
  /** The skins' `lean` is in the space of the mesh. */
  fixed = false;
  /** Stands in a room that has its own `lightsNode`, which also brings the light from all around: the sky's is left out. */
  indoors = false;
  constructor(settings: ConstructorParameters<typeof MeshStandardNodeMaterial>[0] = {}) { super(settings); this.lightsNode = LIGHTS as N; }
  /** Adds a layer on top. */
  wear(skin: Skin, values: Record<string, N> = {}): this { this.skins = [...this.skins, skin]; Object.assign(this.own, values); this.needsUpdate = true; return this; }
  override customProgramCacheKey() { return `solid ${this.skins.map(idOf).join()} ${this.fur} ${this.fixed} ${this.indoors} ${looksUp(this)} ${idOf(this.lightsNode as object)} ${super.customProgramCacheKey()}`; }
  override copy(from: Material): this {
    super.copy(from as MeshStandardNodeMaterial); if (!(from instanceof Solid)) return this;
    this.own = Object.fromEntries(Object.entries(from.own).map(([k, v]) => [k, v && !v.isTexture && typeof v.clone === 'function' ? v.clone() : v])); return this;
  }

  // What follows is called by three.js while it builds the shader; its types leave some of it out.
  setupDiffuseColor(builder: N) {
    (MeshStandardNodeMaterial.prototype as N).setupDiffuseColor.call(this, builder);
    rough.assign(materialRoughness); metal.assign(materialMetalness); lean.assign(vec3(0)); glow.assign(vec3(0));
    for (const skin of this.skins) skin({ color, rough, metal, lean, glow, W: positionWorld, N: normalWorldGeometry });
  }
  setupVariants(builder: N) {
    const me = this as N; me.roughnessNode = rough; me.metalnessNode = clamp(metal, 0, 1);
    (MeshStandardNodeMaterial.prototype as N).setupVariants.call(this, builder);
    me.roughnessNode = me.metalnessNode = null; // Left in place they would count as a change of the material.
    printed();
  }
  override setupNormal(builder?: N): N {
    const plain = (MeshStandardNodeMaterial.prototype as N).setupNormal.call(this, builder), { fixed } = this;
    return Fn(() => {
      const n = plain.toVar(), g = lean.mul(faceDirection), v = cameraViewMatrix.mul(vec4(fixed ? modelNormalMatrix.mul(g) : g, 0)).xyz.toVar();
      n.assign(normalize(n.add(v).sub(dot(v, n).mul(n)))); return normalize(n.sub(cameraViewMatrix.mul(vec4(press, 0)).xyz));
    })();
  }
  setupLighting(builder: N): N { return (MeshStandardNodeMaterial.prototype as N).setupLighting.call(this, builder).add(glow); }
  setupEnvironment(builder: N): N { return this.indoors ? null : (MeshStandardNodeMaterial.prototype as N).setupEnvironment.call(this, builder); }
  setupLightingModel(): N { return new Shading(); }
}

/** Gives the materials among some things the name that each has there, such as `ship red`, so that a list of what a picture costs can be read. The first name stays; that of a photograph alone (`paint #93281b`) says less and does not. */
export function named<T extends object>(of: string, things: T): T { for (const [k, m] of Object.entries(things)) if (m instanceof Material && (!m.name || m.name.includes('#'))) m.name = `${of} ${k}`; return things; }

/** The same material in the light of the game. A material is turned only once. */
const turned = new WeakMap<Material, Solid>();
export function solid(from: MeshStandardMaterial): Solid {
  if (from instanceof Solid) return from; let m = turned.get(from); if (m) return m;
  turned.set(from, m = new Solid()); const to = m as N, old = from as N;
  for (const k of Object.keys(from)) if (k in to && !/^(uuid|id|version|type|userData|defines|_listeners)$|^is[A-Z]/.test(k)) to[k] = old[k];
  m.name = from.name; if (m.shadowSide === null && m.side === DoubleSide) m.shadowSide = DoubleSide; return m;
}
/** Turns everything of a loaded model. */
export function solidify<T extends Object3D>(o: T): T { o.traverse((c) => { const m = c as N; if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((x: N) => (x.isMeshStandardMaterial ? solid(x) : x)) : m.material.isMeshStandardMaterial ? solid(m.material) : m.material; }); return o; }
