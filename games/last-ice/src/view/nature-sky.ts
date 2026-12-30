import { BackSide, CircleGeometry, Color, LinearFilter, Mesh, MeshBasicMaterial, RepeatWrapping, Scene, FogExp2, SphereGeometry, SRGBColorSpace, Vector3, Texture, type RenderTarget } from 'three';
import { NodeMaterial, PMREMGenerator, type WebGPURenderer } from 'three/webgpu';
import { fog as fogOf } from 'three/tsl';
import { loadPicture } from './photos';
import { abs, asin, atan, clamp, dot, exp, float, floor, Fn, fract, If, length, Loop, max, mix, normalize, positionGeometry, positionView, positionWorld, pow, reference, sin, smoothstep, step, texture, uniform, vec2, vec3, vec4, type N } from './tsl';

/** Where the sun and the moon stand in the pictures of the sky, from 0 to 1 around. */
const SUN_AT = 0.611, MOON_AT = 0.6;
/** Loaded once and kept for the next level. */
const kept = new Map<string, Promise<Texture>>();
function picture(name: string): Promise<Texture> {
  let t = kept.get(name);
  if (!t) { kept.set(name, t = loadPicture(`sky/${name}.webp`).then((p) => { p.colorSpace = SRGBColorSpace; p.wrapS = RepeatWrapping; p.generateMipmaps = false; p.minFilter = LinearFilter; return p; })); t.catch(() => kept.delete(name)); }
  return t;
}

/** Mist lies low: it gets thinner with height, for everything that is drawn. How much of a colour is left at a place: `high` metres up, `far` metres away. */
const readFog = (fog: FogExp2) => ({ color: reference('color', 'color', fog), density: reference('density', 'float', fog) });
export const through = (density: N, high: N, far: N): N => { const low = density.mul(exp(max(high, 0).mul(-0.11)).mul(0.6).add(0.6)); return exp(low.mul(low).mul(far).mul(far).negate()); };
/** The mist of a scene, as its `fogNode`; `FOG` is the same for shaders that do it by themselves. */
export function mist(fog: FogExp2): N { const { color, density } = readFog(fog); FOG.value = fog; return fogOf(color, through(density, positionWorld.y, length(positionView)).oneMinus()); }
export const FOG = { value: new FogExp2(0) };
export const fogColor = uniform(new Color()).onRenderUpdate(() => FOG.value.color), fogDensity = uniform(0).onRenderUpdate(() => FOG.value.density);

const hash = (p: N): N => fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
/** Where direction `n` lies in a picture of the sky. */
const spot = (n: N, turn: N): N => vec2(atan(n.z, n.x).mul(0.15915494).add(0.5).add(turn), asin(clamp(n.y, 0.004, 1)).mul(0.31830989).add(0.5));

/** A photographed sky by day and by night, with northern lights over it. */
export class Sky {
  readonly dome: Mesh;
  private readonly u = {
    noise: texture(new Texture()), time: uniform(0), sun: uniform(new Vector3()), night: uniform(0), /** Each its own empty picture: nodes with the same picture would be made into one. */ dayMap: texture(new Texture()), nightMap: texture(new Texture()),
    hasDay: uniform(0), hasNight: uniform(0), turnDay: uniform(0), turnNight: uniform(0), haze: uniform(new Color(0xb9cfdd)), clear: uniform(0),
  };
  /** The light of the sky. It stays the same picture when it is drawn again, so that no shader has to change. */
  private readonly light: RenderTarget;
  /** Done when the pictures are there or have failed. */
  readonly ready: Promise<void>;
  constructor(noise: Texture, sun: Vector3, night: number, renderer: WebGPURenderer, scene: Scene) {
    const { u } = this, around = Math.atan2(sun.z, sun.x) / (Math.PI * 2) + 0.5;
    u.noise.value = noise; u.sun.value.copy(sun); u.night.value = night; u.turnDay.value = SUN_AT - around; u.turnNight.value = MOON_AT - around;
    this.dome = new Mesh(new SphereGeometry(400, 48, 24), Object.assign(new NodeMaterial(), { side: BackSide, depthWrite: false, fog: false, lights: false, fragmentNode: this.paint() }));
    this.dome.name = 'sky'; this.dome.renderOrder = 1000; // Last of the solid things, so that only the sky that is seen costs anything.
    scene.add(this.dome);
    // The light of the sky is worked out at once from the plain colours, and once more when the pictures are there or have failed.
    const pmrem = new PMREMGenerator(renderer); this.light = this.shine(pmrem); scene.environment = this.light.texture;
    this.ready = Promise.allSettled([picture('day-b'), picture('night-b')]).then(([a, b]) => {
      if (a.status === 'fulfilled') { u.dayMap.value = a.value; u.hasDay.value = 1; }
      if (b.status === 'fulfilled') { u.nightMap.value = b.value; u.hasNight.value = 1; }
      this.shine(pmrem, this.light); pmrem.dispose();
    });
  }
  /** Curtains: thin winding lines on the ground of the sky, drawn upward through many layers, so the rays stand upright. */
  private aurora(n: N): N {
    const { noise, time } = this.u, sum = vec3(0).toVar(), jitter = hash(n.mul(311)).toVar(), high = max(n.y, 0).toVar();
    Loop(12, ({ i }: N) => {
      const up = float(i).add(jitter).div(12).toVar(), p = n.xz.div(high.add(0.035)).mul(up.mul(0.85).add(1)).toVar(), read = (at: N) => noise.sample(at).r;
      const w = read(p.mul(0.012).add(vec2(time.mul(0.0007), 0.13))).toVar(), v = read(p.mul(0.041).add(vec2(0.4, time.mul(0.0013)))).toVar();
      const line = abs(w.add(v.sub(0.5).mul(0.16)).sub(0.52)), curtain = exp(line.mul(-120)).add(exp(abs(w.add(v.sub(0.5).mul(0.2)).sub(0.63)).mul(-150)).mul(0.5));
      const rays = pow(read(p.mul(0.23).add(vec2(time.mul(0.004), 0))), 2).mul(1.3).add(0.35), lit = smoothstep(0.3, 0.62, read(p.mul(0.017).add(vec2(0.7, time.mul(0.0009)))));
      const fade = smoothstep(0, 0.07, up).mul(exp(up.mul(-3.4)));
      sum.addAssign(mix(vec3(0.1, 0.8, 0.36), vec3(0.3, 0.16, 0.55), smoothstep(0.12, 0.75, up)).mul(curtain).mul(rays).mul(lit).mul(fade));
    });
    return sum.mul(smoothstep(0.03, 0.22, n.y)).div(12);
  }
  private paint(): N {
    const { u } = this, { noise, time, sun, night } = u;
    return Fn(() => {
      const n = normalize(positionGeometry).toVar(), h = max(n.y, 0).toVar(), s = max(dot(n, sun), 0).toVar(), dark = smoothstep(0, 0.8, night).toVar();
      // Plain colours until the pictures are there.
      const day = mix(vec3(0.62, 0.66, 0.69), vec3(0.3, 0.42, 0.54), smoothstep(0, 0.6, h)).add(vec3(0.8, 0.62, 0.4).mul(pow(s, 9)).mul(0.4)).toVar(), late = mix(vec3(0.05, 0.09, 0.13), vec3(0.008, 0.018, 0.04), smoothstep(0, 0.5, h)).toVar();
      If(u.hasDay.greaterThan(0).and(night.lessThan(1)), () => { const c = u.dayMap.sample(spot(n, u.turnDay)).level(0).rgb.toVar(), l = dot(c, vec3(0.33)).toVar(); day.assign(mix(vec3(l), c, 0.95).mul(vec3(0.93, 1.02, 1.14)).mul(l.mul(1.5).add(1.35))); });
      If(u.hasNight.greaterThan(0).and(night.greaterThan(0)), () => { const c = u.nightMap.sample(spot(n, u.turnNight)).level(0).rgb.toVar(), l = dot(c, vec3(0.33)).toVar(); late.assign(mix(vec3(l), c, 0.8).mul(l.mul(0.8).add(0.13))); });
      const c = mix(day, late, dark).toVar();
      If(night.greaterThan(0), () => {
        const g = n.mul(190).toVar(), cell = floor(g).toVar(), r = hash(cell).toVar(), shift = vec3(hash(cell.add(1)), hash(cell.add(2)), hash(cell.add(3))).sub(0.5).mul(0.5), size = fract(r.mul(977)).toVar();
        const star = smoothstep(0.05, 0.42, length(g.sub(cell).sub(0.5).add(shift))).oneMinus().mul(step(0.9935, r));
        c.addAssign(mix(vec3(0.7, 0.8, 1), vec3(1, 0.86, 0.7), hash(cell.add(5))).mul(star).mul(size.mul(size).mul(1.6).add(0.25)).mul(smoothstep(0.03, 0.3, h)).mul(night));
        c.addAssign(this.aurora(n).mul(night).mul(5));
      });
      // Clouds that drift, two layers deep, lit from the side of the sun.
      const p = n.xz.div(h.add(0.09)).toVar(), w = vec2(0.0011, 0.0006).mul(time), read = (at: N) => noise.sample(at).r;
      const g = read(p.mul(0.021).add(w)).toVar(), m = read(p.mul(vec2(0.07, 0.11)).add(w.mul(2.3)).add(g.mul(0.12))).toVar(), f = read(p.mul(0.29).add(w.mul(4)).add(m.mul(0.1))).toVar(), d = g.mul(0.62).add(m.mul(0.3)).add(f.mul(0.13)).toVar();
      const q = p.add(normalize(sun.xz).mul(0.35)).toVar(), shade = read(q.mul(0.021).add(w)).mul(0.62).add(read(q.mul(vec2(0.07, 0.11)).add(w.mul(2.3)).add(g.mul(0.12))).mul(0.3)).add(f.mul(0.13));
      const thick = smoothstep(0.5, 0.68, d), rim = clamp(d.sub(shade).mul(5).add(0.5), 0, 1).toVar();
      const lit = mix(mix(vec3(0.5, 0.57, 0.65), vec3(1.28, 1.2, 1.1), rim).add(vec3(0.9, 0.7, 0.45).mul(pow(s, 8))), mix(vec3(0.012, 0.02, 0.03), vec3(0.055, 0.075, 0.1), rim).add(vec3(0.25, 0.3, 0.36).mul(pow(s, 24))), dark);
      c.assign(mix(c, lit, thick.mul(mix(0.72, 0.5, night)).mul(smoothstep(0.02, 0.16, n.y))));
      // The sky ends in the same haze that hides the far ice.
      c.assign(mix(c, u.haze, u.clear.oneMinus().mul(smoothstep(0, 0.13, n.y).oneMinus()).mul(0.92)));
      return vec4(c, 1);
    })();
  }
  /** Light from the sky and back from the snow for everything in the scene. */
  private shine(pmrem: PMREMGenerator, renderTarget: RenderTarget | null = null): RenderTarget {
    const { u } = this, around = new Scene(), dome = new Mesh(this.dome.geometry.clone(), this.dome.material), ground = new Mesh(new CircleGeometry(390, 32), new MeshBasicMaterial({ color: new Color(0.42, 0.49, 0.56).lerp(new Color(0.05, 0.08, 0.11), u.night.value) }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -6; around.add(dome, ground); u.clear.value = 1;
    const light = pmrem.fromScene(around, 0, 1, 1000, { renderTarget } as object); u.clear.value = 0; dome.geometry.dispose(); ground.geometry.dispose(); ground.material.dispose(); return light;
  }
  update(time: number, night: number, eye: Vector3, haze: Color) { const { u } = this; u.time.value = time; u.night.value = night; u.haze.value.copy(haze); this.dome.position.copy(eye); }
}
