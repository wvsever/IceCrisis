import { BackSide, CircleGeometry, Color, LinearFilter, Mesh, MeshBasicMaterial, PMREMGenerator, RepeatWrapping, Scene, FogExp2, ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3, type Texture, type WebGLRenderer } from 'three';
import { fog as fogOf } from 'three/tsl';
import { exp, length, max, positionView, positionWorld, reference, uniform, type N } from './tsl';
import { loadPicture } from './photos';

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
const reference_ = (fog: FogExp2) => ({ color: reference('color', 'color', fog), density: reference('density', 'float', fog) });
export const through = (density: N, high: N, far: N): N => { const low = density.mul(exp(max(high, 0).mul(-0.11)).mul(0.6).add(0.6)); return exp(low.mul(low).mul(far).mul(far).negate()); };
/** The mist of a scene, as its `fogNode`; `FOG` is the same for shaders that do it by themselves. */
export function mist(fog: FogExp2): N { const { color, density } = reference_(fog); FOG.value = fog; return fogOf(color, through(density, positionWorld.y, length(positionView)).oneMinus()); }
export const FOG = { value: new FogExp2(0) };
export const fogColor = uniform(new Color()).onRenderUpdate(() => FOG.value.color), fogDensity = uniform(0).onRenderUpdate(() => FOG.value.density);

/** A photographed sky by day and by night, with northern lights over it. */
export class Sky {
  readonly dome: Mesh;
  private readonly u = {
    uNoise: { value: null as Texture | null }, uTime: { value: 0 }, uSun: { value: new Vector3() }, uNight: { value: 0 }, uDayMap: { value: null as Texture | null }, uNightMap: { value: null as Texture | null },
    uHas: { value: [0, 0] }, uTurn: { value: [0, 0] }, uHaze: { value: new Color(0xb9cfdd) }, uClear: { value: 0 },
  };
  constructor(noise: Texture, sun: Vector3, night: number, private readonly renderer: WebGLRenderer, private readonly scene: Scene) {
    const { u } = this, around = Math.atan2(sun.z, sun.x) / (Math.PI * 2) + 0.5;
    u.uNoise.value = noise; u.uSun.value.copy(sun); u.uNight.value = night; u.uTurn.value = [SUN_AT - around, MOON_AT - around];
    this.dome = new Mesh(new SphereGeometry(400, 48, 24), new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false, uniforms: u,
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform sampler2D uNoise, uDayMap, uNightMap; uniform float uTime, uNight, uClear; uniform vec3 uSun, uHaze; uniform float uHas[2], uTurn[2];
        vec2 at(vec3 n, float turn) { return vec2(atan(n.z, n.x) * 0.15915494 + 0.5 + turn, asin(clamp(n.y, 0.004, 1.0)) * 0.31830989 + 0.5); }
        float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        // Curtains: thin winding lines on the ground of the sky, drawn upward through many layers, so the rays stand upright.
        vec3 aurora(vec3 n) {
          vec3 sum = vec3(0.0); float jitter = hash(n * 311.0);
          for (int k = 0; k < 12; k++) {
            float up = (float(k) + jitter) / 12.0, high = 1.0 + up * 0.85; vec2 p = n.xz / (n.y + 0.035) * high;
            float w = texture2D(uNoise, p * 0.012 + vec2(uTime * 0.0007, 0.13)).r, v = texture2D(uNoise, p * 0.041 + vec2(0.4, uTime * 0.0013)).r;
            float line = abs(w + (v - 0.5) * 0.16 - 0.52), curtain = exp(-line * 120.0) + 0.5 * exp(-abs(w + (v - 0.5) * 0.2 - 0.63) * 150.0);
            float rays = 0.35 + 1.3 * pow(texture2D(uNoise, p * 0.23 + vec2(uTime * 0.004, 0.0)).r, 2.0), lit = smoothstep(0.3, 0.62, texture2D(uNoise, p * 0.017 + vec2(0.7, uTime * 0.0009)).r);
            float fade = smoothstep(0.0, 0.07, up) * exp(-up * 3.4);
            sum += mix(vec3(0.1, 0.8, 0.36), vec3(0.3, 0.16, 0.55), smoothstep(0.12, 0.75, up)) * curtain * rays * lit * fade;
          }
          return sum * smoothstep(0.03, 0.22, n.y) / 12.0;
        }
        void main() {
          vec3 n = normalize(d); float h = max(n.y, 0.0), s = max(dot(n, uSun), 0.0);
          // Plain colours until the pictures are there.
          vec3 day = mix(vec3(0.62, 0.66, 0.69), vec3(0.3, 0.42, 0.54), smoothstep(0.0, 0.6, h)) + vec3(0.8, 0.62, 0.4) * pow(s, 9.0) * 0.4, night = mix(vec3(0.05, 0.09, 0.13), vec3(0.008, 0.018, 0.04), smoothstep(0.0, 0.5, h));
          if (uHas[0] > 0.0 && uNight < 1.0) { vec3 c = texture2D(uDayMap, at(n, uTurn[0])).rgb; float l = dot(c, vec3(0.33)); c = mix(vec3(l), c, 0.95) * vec3(0.93, 1.02, 1.14); day = c * (1.35 + l * 1.5); }
          if (uHas[1] > 0.0 && uNight > 0.0) { vec3 c = texture2D(uNightMap, at(n, uTurn[1])).rgb; float l = dot(c, vec3(0.33)); c = mix(vec3(l), c, 0.8); night = c * (0.13 + l * 0.8); }
          vec3 c = mix(day, night, smoothstep(0.0, 0.8, uNight));
          if (uNight > 0.0) {
            vec3 g = n * 190.0, cell = floor(g); float r = hash(cell), star = smoothstep(0.42, 0.05, length(g - cell - 0.5 + (vec3(hash(cell + 1.0), hash(cell + 2.0), hash(cell + 3.0)) - 0.5) * 0.5)) * step(0.9935, r);
            c += star * mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.86, 0.7), hash(cell + 5.0)) * (0.25 + 1.6 * fract(r * 977.0) * fract(r * 977.0)) * smoothstep(0.03, 0.3, h) * uNight;
            if (n.y > 0.02) c += aurora(n) * uNight * 5.0;
          }
          // Clouds that drift, two layers deep, lit from the side of the sun.
          if (n.y > 0.01) { vec2 p = n.xz / (n.y + 0.09), w = uTime * vec2(0.0011, 0.0006); float g = texture2D(uNoise, p * 0.021 + w).r, m = texture2D(uNoise, p * vec2(0.07, 0.11) + w * 2.3 + g * 0.12).r, f = texture2D(uNoise, p * 0.29 + w * 4.0 + m * 0.1).r, d = g * 0.62 + m * 0.3 + f * 0.13;
            vec2 q = p + normalize(uSun.xz) * 0.35; float shade = texture2D(uNoise, q * 0.021 + w).r * 0.62 + texture2D(uNoise, q * vec2(0.07, 0.11) + w * 2.3 + g * 0.12).r * 0.3 + f * 0.13;
            float thick = smoothstep(0.5, 0.68, d), rim = clamp((d - shade) * 5.0 + 0.5, 0.0, 1.0); vec3 lit = mix(mix(vec3(0.5, 0.57, 0.65), vec3(1.28, 1.2, 1.1), rim) + vec3(0.9, 0.7, 0.45) * pow(s, 8.0), mix(vec3(0.012, 0.02, 0.03), vec3(0.055, 0.075, 0.1), rim) + vec3(0.25, 0.3, 0.36) * pow(s, 24.0), smoothstep(0.0, 0.8, uNight));
            c = mix(c, lit, thick * mix(0.72, 0.5, uNight) * smoothstep(0.02, 0.16, n.y)); }
          // The sky ends in the same haze that hides the far ice.
          c = mix(c, uHaze, (1.0 - uClear) * smoothstep(0.13, 0.0, n.y) * 0.92);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.dome.name = 'sky'; this.dome.renderOrder = 1000; // Last of the solid things, so that only the sky that is seen costs anything.
    scene.add(this.dome);
    // The light of the sky is worked out once, when the pictures are there or have failed.
    void Promise.allSettled([picture('day-b'), picture('night-b')]).then(([a, b]) => {
      if (a.status === 'fulfilled') { u.uDayMap.value = a.value; u.uHas.value[0] = 1; }
      if (b.status === 'fulfilled') { u.uNightMap.value = b.value; u.uHas.value[1] = 1; }
      this.shine();
    });
  }
  /** Light from the sky and back from the snow for everything in the scene. */
  private shine() {
    const { u } = this, around = new Scene(), dome = new Mesh(this.dome.geometry.clone(), this.dome.material), ground = new Mesh(new CircleGeometry(390, 32), new MeshBasicMaterial({ color: new Color(0.42, 0.49, 0.56).lerp(new Color(0.05, 0.08, 0.11), u.uNight.value) }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -6; around.add(dome, ground);
    const pmrem = new PMREMGenerator(this.renderer); u.uClear.value = 1; this.scene.environment = pmrem.fromScene(around, 0, 1, 1000).texture; u.uClear.value = 0; pmrem.dispose(); dome.geometry.dispose(); ground.geometry.dispose();
  }
  update(time: number, night: number, eye: Vector3, haze: Color) { const { u } = this; u.uTime.value = time; u.uNight.value = night; u.uHaze.value.copy(haze); this.dome.position.copy(eye); }
}
