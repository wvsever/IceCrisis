import { Color, DataTexture, HalfFloatType, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, RepeatWrapping, RGBAFormat, Mesh, PerspectiveCamera, Plane, PMREMGenerator, Points, ShaderChunk, SkinnedMesh, Sprite, Vector2, Vector3, Vector4, WebGLRenderTarget, type Camera, type MeshStandardMaterial, type Object3D, type Scene, type Texture, type WebGLRenderer } from 'three';
import type { V3 } from '../sim/solid';
import { LITE } from './materials';
import type { Look, Photo } from './photos';
import type { Stage } from './stage';

const LAMPS = 18, SHADES = 6;
/** Something moving, unlit or see-through that must not be baked into the picture of a room. */
const fleeting = (o: Object3D) => o instanceof SkinnedMesh || o instanceof Sprite || o instanceof Points;

/**
 * The light of one room. Every lamp that hangs in it lights the room's own steel, with soft shadows of the big things and of the bear,
 * no matter how far away she is; the scene's few point lights are left for her. What the walls throw back comes from a picture of the room
 * taken from its middle, so metal and wet floors show the room and not the night outside.
 */
export class RoomLight {
  private readonly lamps: { at: Vector3; color: Color; power: number; on: () => number }[] = [];
  private readonly solids: { min: V3; max: V3 }[] = [];
  private readonly wrapped = new WeakSet<MeshStandardMaterial>();
  readonly uniforms: Record<string, { value: unknown }>;
  private taken = 0; private pmrem?: PMREMGenerator; private lit = 1; private wait = 0;
  constructor(private readonly stage: Stage, readonly name: string, lo: V3, hi: V3, middle: V3, readonly mirror: Mirror) {
    this.uniforms = {
      uLampP: { value: Array.from({ length: LAMPS }, () => new Vector4()) }, uLampC: { value: Array.from({ length: LAMPS }, () => new Color()) },
      uShadeA: { value: Array.from({ length: SHADES }, () => new Vector3()) }, uShadeB: { value: Array.from({ length: SHADES }, () => new Vector3()) },
      uHer: { value: new Vector3() }, pWear: { value: wearTexture(stage.noise) }, uSpin: { value: new Vector4() }, uSpinC: { value: new Color(0, 0, 0) },
      uRoom: { value: null }, uRoomLod: { value: 6 }, uRoomPower: { value: 0 }, uLo: { value: new Vector3(...lo) }, uHi: { value: new Vector3(...hi) }, uMid: { value: new Vector3(...middle) }, ...mirror.uniforms,
    };
    stage.each(({ time, focus, seconds }) => {
      const p = this.uniforms.uLampP!.value as Vector4[], c = this.uniforms.uLampC!.value as Color[];
      this.lamps.forEach((l, n) => { const v = p[n]!, want = l.power * l.on(); v.set(l.at.x, l.at.y, l.at.z, v.w + (want - v.w) * (time < 1 ? 1 : Math.min(1, seconds * 7))); c[n]!.copy(l.color); });
      const a = this.uniforms.uShadeA!.value as Vector3[], b = this.uniforms.uShadeB!.value as Vector3[];
      this.solids.forEach((s, n) => { a[n]!.set(...s.min).addScalar(0.06); b[n]!.set(...s.max).addScalar(-0.06); });
      (this.uniforms.uHer!.value as Vector3).set(focus[0], focus[1] + 0.62, focus[2]);
      // Another state of the lamps needs another picture, once they have settled.
      const on = stage.game.powerOff ? 0 : 1; if (on !== this.lit) { this.lit = on; this.wait = 1.6; } if (this.wait > 0 && (this.wait -= seconds) <= 0) this.taken = 0;
    });
  }
  /** A lamp for the steel of this room. `power` in candela at the glass. */
  lamp(at: V3, color: number, power: number, on: () => number = () => (this.stage.game.powerOff ? 0 : 1)) { if (this.lamps.length < LAMPS) this.lamps.push({ at: new Vector3(...at), color: new Color(color), power, on }); }
  /** Something big that stops the light: a box that may move. */
  shade(...s: { min: V3; max: V3 }[]) { for (const b of s) if (this.solids.length < SHADES) this.solids.push(b); }
  /** A turning warning light. */
  beacon(at: V3, color: number, power: number, on: () => boolean) { const v = this.uniforms.uSpin!.value as Vector4, c = this.uniforms.uSpinC!.value as Color; this.stage.each(({ time }) => { v.set(at[0], at[1], at[2], time * 4.2); c.set(color).multiplyScalar(on() ? power : 0); }); }

  /** A photographed material in this room's light. `mirror` for floors. */
  photo(name: Photo, look: Look = {}, mirror = false): MeshStandardMaterial { return this.dress(this.stage.photo(name, { ...look, extra: `${look.extra ?? ''}/*${this.name}${mirror ? ' m' : ''}*/` }), mirror); }
  /** Puts any standard material in this room's light. */
  dress<T extends MeshStandardMaterial>(m: T, mirror = false): T {
    if (this.wrapped.has(m)) return m;
    this.wrapped.add(m); const before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m), { uniforms } = this;
    m.customProgramCacheKey = () => `room ${mirror} ${key().replace(/\/\*.*?\*\//g, '')}`;
    m.onBeforeCompile = (s, r) => {
      before(s, r); Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoom; varying float vEdge;').replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 q = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            q = instanceMatrix * q;
          #endif
          vRoom = (modelMatrix * q).xyz; vEdge = uv.x; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `${s.fragmentShader.includes('uniform mat3 normalMatrix') ? '' : 'uniform mat3 normalMatrix;\n'}#include <common>\n${PARS}`)
        .replace('#include <envmap_physical_pars_fragment>', IBL.replace('/*mirror*/', mirror ? MIRROR : ''))
        .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace('( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', '0 > 1').replace('( NUM_HEMI_LIGHTS > 0 )', '0 > 1') + DIRECT.replace('/*mirror*/', mirror ? 'reflectedLight.directSpecular *= smoothstep(0.1, 0.32, material.roughness);' : ''));
    };
    m.needsUpdate = true; return m;
  }
  /** Takes the picture of the room when this mesh is first drawn, and the mirror's picture of every frame if it is a floor. */
  watch(mesh: Mesh, group: () => Object3D | undefined, floor?: number) {
    if (floor !== undefined) this.mirror.floors.push({ mesh, y: floor });
    mesh.onBeforeRender = (renderer, scene, camera) => {
      if (this.mirror.busy) return;
      if (this.taken < 2) { this.taken++; this.capture(renderer, scene as Scene, group()); }
      if (floor !== undefined) this.mirror.draw(renderer, scene as Scene, camera, floor);
    };
  }
  private capture(renderer: WebGLRenderer, scene: Scene, group?: Object3D) {
    const { mirror } = this, hidden: Object3D[] = [], target = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate, over = scene.overrideMaterial, seen = group?.visible;
    mirror.busy = true; mirror.uniforms.uMirrorOn.value = 0; scene.overrideMaterial = null; renderer.shadowMap.autoUpdate = false; if (group) group.visible = true;
    scene.traverse((o) => { if (fleeting(o) && o.visible) { o.visible = false; hidden.push(o); } });
    const p = (this.pmrem ??= new PMREMGenerator(renderer)), m = this.uniforms.uMid!.value as Vector3, old = this.uniforms.uRoom!.value as { dispose(): void } | null;
    const shot = p.fromScene(scene, 0, 0.15, 90, { position: m, size: 256 });
    this.uniforms.uRoom!.value = shot.texture; this.uniforms.uRoomLod!.value = shot.texture.mipmaps!.length - 1; this.uniforms.uRoomPower!.value = 1; old?.dispose();
    for (const o of hidden) o.visible = true; if (group) group.visible = seen!;
    renderer.shadowMap.autoUpdate = shadows; scene.overrideMaterial = over; renderer.setRenderTarget(target); mirror.busy = false;
  }
}

let wear: DataTexture | undefined;
/** Finer noise than the scene's for things seen from close by: no direction in it, more detail, but as much light and dark as the other, so both can stand in for each other. B is grain. */
export function wearTexture(like: Texture): DataTexture {
  if (wear) return wear;
  const size = 512, count = size * size, v = new Float32Array(count), data = new Uint8Array(count * 4); let seed = 77; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let o = 0, p = 4, a = 1; o < 7; o++, p *= 2, a *= 0.56) { const g = Array.from({ length: p * p }, () => { const t = random() * 6.2832; return [Math.cos(t), Math.sin(t)] as const; });
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = x * p / size, w = y * p / size, i = Math.floor(u), j = Math.floor(w), fx = u - i, fy = w - j, at = (e: number, f: number) => { const q = g[((j + f) % p) * p + (i + e) % p]!; return q[0] * (fx - e) + q[1] * (fy - f); }, sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10), top = at(0, 0) + (at(1, 0) - at(0, 0)) * sx, low = at(0, 1) + (at(1, 1) - at(0, 1)) * sx; v[y * size + x]! += (top + (low - top) * sy) * a; } }
  // The same share of light and dark as in the other noise.
  const old = like.image as { data: Uint8Array }, levels: number[] = []; for (let n = 0; n < old.data.length; n += 4) levels.push(old.data[n]!); levels.sort((a, b) => a - b);
  const order = Array.from(v.keys()).sort((a, b) => v[a]! - v[b]!); order.forEach((at, k) => { data[at * 4] = levels[Math.floor(k / count * levels.length)]!; data[at * 4 + 1] = data[at * 4]!; data[at * 4 + 2] = random() * 255; data[at * 4 + 3] = 255; });
  wear = new DataTexture(data, size, size, RGBAFormat); wear.wrapS = wear.wrapT = RepeatWrapping; wear.magFilter = LinearFilter; wear.minFilter = LinearMipmapLinearFilter; wear.generateMipmaps = true; wear.anisotropy = 8; wear.needsUpdate = true; return wear;
}

/** The picture that a calm wet floor shows: the room seen from below. One height at a time. */
export class Mirror {
  readonly floors: { mesh: Mesh; y: number }[] = [];
  readonly uniforms = { uMirror: { value: null as unknown }, uMirrorM: { value: new Matrix4() }, uMirrorOn: { value: 0 }, uMirrorY: { value: 0 } };
  busy = false; private fresh = false;
  private readonly camera = new PerspectiveCamera(); private target?: WebGLRenderTarget; private readonly size = new Vector2();
  constructor(stage: Stage) { stage.each(() => { this.fresh = true; }); }
  draw(renderer: WebGLRenderer, scene: Scene, camera: Camera, y: number) {
    if (!this.fresh || LITE.value > 0 || !(camera as PerspectiveCamera).isPerspectiveCamera || scene.overrideMaterial) { if (LITE.value > 0) this.uniforms.uMirrorOn.value = 0; return; }
    this.fresh = false;
    const from = new Vector3().setFromMatrixPosition(camera.matrixWorld); if (from.y <= y + 0.05) { this.uniforms.uMirrorOn.value = 0; return; }
    const w = renderer.getDrawingBufferSize(this.size), t = this.target ??= new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, samples: 2 });
    t.setSize(Math.max(4, Math.round(w.x * 0.6)), Math.max(4, Math.round(w.y * 0.6)));
    // The same way as Reflector in three: the camera under the floor, with the floor as its near plane.
    const c = this.camera, turn = new Matrix4().extractRotation(camera.matrixWorld), look = new Vector3(0, 0, -1).applyMatrix4(turn), up = new Vector3(0, 1, 0).applyMatrix4(turn);
    c.position.set(from.x, 2 * y - from.y, from.z); look.y *= -1; up.y *= -1; c.up.copy(up); c.lookAt(look.add(c.position)); c.far = (camera as PerspectiveCamera).far; c.updateMatrixWorld();
    c.projectionMatrix.copy((camera as PerspectiveCamera).projectionMatrix); c.projectionMatrix.elements[8]! *= -1;
    this.uniforms.uMirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const plane = new Plane(new Vector3(0, 1, 0), -y - 0.004).applyMatrix4(c.matrixWorldInverse), e = c.projectionMatrix.elements, clip = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const q = new Vector4((Math.sign(clip.x) + e[8]!) / e[0]!, (Math.sign(clip.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!); clip.multiplyScalar(2 / clip.dot(q)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + 1; e[14] = clip.w;
    const target = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate, was = this.floors.map((f) => f.mesh.visible); this.busy = true; this.uniforms.uMirrorOn.value = 0;
    renderer.shadowMap.autoUpdate = false; for (const f of this.floors) if (f.y === y) f.mesh.visible = false;
    renderer.setRenderTarget(t); renderer.state.buffers.depth.setMask(true); if (!renderer.autoClear) renderer.clear(); renderer.render(scene, c);
    this.floors.forEach((f, n) => { f.mesh.visible = was[n]!; }); renderer.shadowMap.autoUpdate = shadows; renderer.setRenderTarget(target); this.busy = false;
    this.uniforms.uMirror.value = t.texture; this.uniforms.uMirrorOn.value = 1; this.uniforms.uMirrorY.value = y;
  }
}

/** Many copies of one thing that move by themselves. */
export function swarm(stage: Stage, mesh: InstancedMesh, move: (n: number, m: Matrix4, time: number, seconds: number) => void, seen: () => boolean) {
  const m = new Matrix4(); mesh.frustumCulled = false;
  const all = (time: number, seconds: number) => { for (let n = 0; n < mesh.count; n++) { move(n, m, time, seconds); mesh.setMatrixAt(n, m); } mesh.instanceMatrix.needsUpdate = true; };
  all(0, 0); stage.each(({ time, seconds }) => { if (seen()) all(time, seconds); }); return mesh;
}

const PARS = `varying vec3 vRoom; varying float vEdge;
uniform vec4 uLampP[${LAMPS}]; uniform vec3 uLampC[${LAMPS}]; uniform vec3 uShadeA[${SHADES}], uShadeB[${SHADES}]; uniform vec3 uHer, uSpinC, uLo, uHi, uMid; uniform vec4 uSpin;
uniform sampler2D pWear; uniform samplerCube uRoom; uniform float uRoomLod, uRoomPower; uniform sampler2D uMirror; uniform mat4 uMirrorM; uniform float uMirrorOn, uMirrorY;
/* How much light gets from a lamp to this point past the big things and past her. */
float roomLit(vec3 from, vec3 dir, float far) {
  float s = 1.0; vec3 inv = 1.0 / (dir + vec3(1e-5));
  for (int n = 0; n < ${SHADES}; n++) { vec3 a = (uShadeA[n] - from) * inv, b = (uShadeB[n] - from) * inv, lo = min(a, b), hi = max(a, b); float t0 = max(max(lo.x, max(lo.y, lo.z)), 0.02), t1 = min(min(hi.x, min(hi.y, hi.z)), far); s *= 1.0 - smoothstep(0.0, 0.1 + 0.16 * t0, t1 - t0) * step(uShadeA[n].x + 0.01, uShadeB[n].x); }
  vec3 h = uHer - from; float t = dot(h, dir); if (t > 0.0 && t < far) { float k = length(h - dir * t), soft = 0.12 + 0.22 * t / far; s *= 1.0 - 0.8 * (1.0 - smoothstep(0.42 - soft, 0.55 + soft, k)); }
  return s;
}`;
const MIRROR = `if (uMirrorOn > 0.5 && worldN.y > 0.5 && abs(vRoom.y - uMirrorY) < 0.05) { vec4 q = uMirrorM * vec4(vRoom, 1.0); vec2 at = q.xy / q.w + (viewMatrix * vec4(worldN.x, 0.0, worldN.z, 0.0)).xy * vec2(-0.22, 0.3);
  vec3 m = textureLod(uMirror, clamp(at, 0.002, 0.998), roughness * 7.0).rgb; c = mix(m, c, smoothstep(0.5, 0.8, roughness)); }`;
const IBL = `\n#ifdef USE_ENVMAP
vec3 getIBLIrradiance(const in vec3 normal) { vec3 n = normalize((vec4(normal, 0.0) * viewMatrix).xyz); return PI * textureLod(uRoom, n, uRoomLod).rgb * uRoomPower; }
vec3 getIBLRadiance(const in vec3 viewDir, const in vec3 normal, const in float roughness) {
  vec3 worldN = normalize((vec4(normal, 0.0) * viewMatrix).xyz), r = reflect(-viewDir, normal); r = normalize(mix(r, normal, pow4(roughness))); r = normalize((vec4(r, 0.0) * viewMatrix).xyz);
  vec3 inv = 1.0 / (r + vec3(1e-5)), far = max((uHi - vRoom) * inv, (uLo - vRoom) * inv); float t = max(0.0, min(far.x, min(far.y, far.z))); vec3 to = vRoom + r * t - uMid;
  vec3 c = textureLod(uRoom, to, uRoomLod * roughness * (2.0 - roughness)).rgb * uRoomPower;
  /*mirror*/
  return c;
}
#endif`;
const DIRECT = `\n{ vec3 worldN = normalize((vec4(geometryNormal, 0.0) * viewMatrix).xyz), from = vRoom + worldN * 0.03, soft = vec3(0.0); IncidentLight l; l.visible = true;
  for (int n = 0; n < ${LAMPS}; n++) {
    float power = uLampP[n].w; if (power < 0.01) continue; vec3 to = uLampP[n].xyz - vRoom; float d2 = dot(to, to), d = sqrt(d2); vec3 dir = to / d; float cut = clamp(1.0 - pow4(d / 20.0), 0.0, 1.0); soft += uLampC[n] * power * cut * cut / (d2 + 7.0);
    if (dot(worldN, dir) <= 0.0) continue; l.direction = normalize((viewMatrix * vec4(dir, 0.0)).xyz); l.color = uLampC[n] * power * cut * cut / (d2 + 0.9) * roomLit(from, dir, d - 0.12);
    RE_Direct(l, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  }
  if (uSpinC.r > 0.0) { vec3 to = uSpin.xyz - vRoom; float d2 = dot(to, to), d = sqrt(d2); vec3 dir = to / d; vec2 flat2 = normalize(-dir.xz + 1e-5); float k = pow(max(0.0, dot(flat2, vec2(cos(uSpin.w), sin(uSpin.w)))), 40.0) + 0.02;
    l.direction = normalize((viewMatrix * vec4(dir, 0.0)).xyz); l.color = uSpinC * k / (d2 * 0.25 + 1.0) * roomLit(from, dir, d - 0.1); RE_Direct(l, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight); }
  /*mirror*/
  irradiance += soft * 0.08;
  // She keeps the light from the ground under her.
  vec3 h = (vRoom - uHer) * vec3(1.0, 0.7, 1.0); irradiance *= 1.0 - 0.6 * smoothstep(1.15, 0.3, length(h));
}`;
