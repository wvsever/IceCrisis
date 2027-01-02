import { CubeCamera, Box3, Color, CubeTexture, DataTexture, DataUtils, HalfFloatType, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, Plane, RenderTarget, RepeatWrapping, RGBAFormat, SkinnedMesh, Sprite, Vector2, Vector3, Vector4, WebGPUCoordinateSystem, type InstancedBufferGeometry, type MeshStandardMaterial, type Object3D, type Scene, type Texture } from 'three';
import { CubeRenderTarget, type WebGPURenderer } from 'three/webgpu';
import type { V3 } from '../sim/solid';
import { Held, without } from './light-cull';
import { place, toPicture } from './light-screen';
import { GameLights, normalWorldOf, SHARE, type Reflected, type Shining } from './light-shade';
import { LITE } from './materials';
import { photo, photographed, type Look, type Photo } from './photos';
import { wear } from './ship-inside-tsl';
import { solid, type Solid } from './solid';
import type { Stage } from './stage';
import { abs, cameraViewMatrix, clamp, cos, cubeTexture, dFdx, dFdy, dot, float, If, int, length, Loop, max, min, mix, normalize, normalView, positionViewDirection, positionWorld, pow, reflect, roughness, sin, smoothstep, sqrt, step, uniform, uniformArray, vec2, vec3, vec4, type N } from './tsl';

const LAMPS = 18, SHADES = 6, /** The last level of the picture of a room, the roughest. */ ROUGHEST = 5;
/** Something moving, unlit or see-through that must not be baked into the picture of a room. */
const fleeting = (o: Object3D) => o instanceof SkinnedMesh || o instanceof Sprite || o instanceof Mesh && (o.geometry as InstancedBufferGeometry).isInstancedBufferGeometry === true;
/** Stands in for the openness of the main picture while another one is drawn: all is open, and nothing stands before the particles. */
const OPEN = new DataTexture(new Uint16Array([1, 6e4, 0, 1].map((v) => DataUtils.toHalfFloat(v))), 1, 1, RGBAFormat, HalfFloatType); OPEN.needsUpdate = true;
/** Stands in for the picture of a room that is not there yet. */
const DARK = Object.assign(new CubeTexture(), { isRenderTargetTexture: true });

/** The light on the steel of one room. One node for all its materials, so that they share their shaders; floors that mirror have another. */
class RoomLights extends GameLights {
  // three.js looks for parts of the shader in every property whose name does not start with an underscore.
  constructor(private readonly _u: Record<string, N>, private readonly _mirror: boolean) { super(); }
  /** How much light gets from a lamp to this point past the big things and past her. */
  private reach(from: N, dir: N, far: N): N {
    const { uShadeA, uShadeB, uShades, uHer } = this._u, s = float(1).toVar(), inv = vec3(1).div(dir.add(1e-5)).toVar();
    Loop({ start: int(0), end: uShades, type: 'int' }, ({ i }: N) => {
      const low = uShadeA.element(i).toVar(), high = uShadeB.element(i).toVar(), a = low.sub(from).mul(inv).toVar(), b = high.sub(from).mul(inv).toVar(), lo = min(a, b).toVar(), hi = max(a, b).toVar(), t0 = max(max(lo.x, max(lo.y, lo.z)), 0.02).toVar(), t1 = min(min(hi.x, min(hi.y, hi.z)), far);
      s.mulAssign(smoothstep(0, t0.mul(0.16).add(0.1), t1.sub(t0)).mul(step(low.x.add(0.01), high.x)).oneMinus());
    });
    const h = uHer.sub(from).toVar(), t = dot(h, dir).toVar();
    If(t.greaterThan(0).and(t.lessThan(far)), () => { const k = length(h.sub(dir.mul(t))), soft = t.mul(0.22).div(far).add(0.12).toVar(); s.mulAssign(smoothstep(soft.oneMinus().sub(0.58), soft.add(0.55), k).oneMinus().mul(0.8).oneMinus()); });
    return s;
  }
  protected override lamps({ light, irradiance, mirrored }: Shining): Reflected {
    const { uLampP, uLampC, uSpin, uSpinC, uHer } = this._u, own: Reflected = { directDiffuse: vec3(0).toVar(), directSpecular: vec3(0).toVar() }, W = positionWorld, N = normalWorldOf(normalView).toVar(), from = W.add(N.mul(0.03)).toVar(), soft = vec3(0).toVar();
    Loop(LAMPS, ({ i }: N) => {
      const lamp = uLampP.element(i).toVar();
      const to = lamp.xyz.sub(W).toVar(), d2 = dot(to, to).toVar();
      If(lamp.w.greaterThanEqual(0.01).and(d2.lessThan(400)), () => {
        const d = sqrt(d2).toVar(), dir = to.div(d).toVar(), cut = clamp(d.div(20).pow4().oneMinus(), 0, 1).toVar(), color = uLampC.element(i).mul(lamp.w).mul(cut.mul(cut)).toVar();
        soft.addAssign(color.div(d2.add(7)));
        If(dot(N, dir).greaterThan(0), () => { light(dir, color.div(d2.add(0.9)).mul(this.reach(from, dir, d.sub(0.12).toVar())), own); });
      });
    });
    If(uSpinC.r.greaterThan(0), () => {
      const to = uSpin.xyz.sub(W).toVar(), d2 = dot(to, to).toVar(), d = sqrt(d2).toVar(), dir = to.div(d).toVar(), k = pow(max(0, dot(normalize(dir.xz.negate().add(1e-5)), vec2(cos(uSpin.w), sin(uSpin.w)))), 40).add(0.02);
      light(dir, uSpinC.mul(k).div(d2.mul(0.25).add(1)).mul(this.reach(from, dir, d.sub(0.1).toVar())), own);
    });
    irradiance.addAssign(soft.mul(0.08));
    // She keeps the light from the ground under her.
    irradiance.mulAssign(smoothstep(0.3, 1.15, length(W.sub(uHer).mul(vec3(1, 0.7, 1)))).oneMinus().mul(0.6).oneMinus());
    // What light from all around the scene has does not fall on a room, but smooth things still mirror it, as three.js does for a HemisphereLight.
    mirrored((way, rough) => {
      const a = rough.mul(rough).toVar(), t = a.mul(2).div(a.add(1)).toVar(), y = way.y.toVar(), pixel = length(vec2(dFdx(y), dFdy(y))).mul(0.5).toVar(), wide = t.mul(t).mul(y.mul(y).oneMinus()).toVar(), edge = (d: N) => { const v = d.toVar(); return sqrt(v.mul(v).add(wide)); };
      return mix(SHARE.below, SHARE.above, clamp(y.div(max(edge(y.add(pixel)).add(edge(y.sub(pixel))), 2e-4)).add(0.5), 0, 1)).div(Math.PI);
    });
    return own;
  }
  /** After the lamps and the sun: what the walls throw back, as if the picture of the room were painted on its walls. */
  override setupLights(builder: N, lightNodes: N[]) {
    super.setupLights(builder, lightNodes);
    const { uRoom, uRoomPower, uLo, uHi, uMid, uMirror, uMirrorM, uMirrorOn, uMirrorY } = this._u, { radiance, irradiance, reflectedLight } = builder.context, W = positionWorld, N = normalWorldOf(normalView).toVar();
    irradiance.addAssign(uRoom.sample(N).level(ROUGHEST).rgb.mul(uRoomPower).mul(Math.PI));
    const r = normalWorldOf(normalize(mix(reflect(positionViewDirection.negate(), normalView), normalView, roughness.pow4()))).toVar(), inv = vec3(1).div(r.add(1e-5)).toVar(), far = max(uHi.sub(W).mul(inv), uLo.sub(W).mul(inv)).toVar(), t = max(0, min(far.x, min(far.y, far.z)));
    const c = uRoom.sample(W.add(r.mul(t)).sub(uMid)).level(roughness.mul(roughness.negate().add(2)).mul(ROUGHEST)).rgb.mul(uRoomPower).toVar();
    if (this._mirror) {
      reflectedLight.directSpecular.mulAssign(smoothstep(0.1, 0.32, roughness));
      If(uMirrorOn.greaterThan(0).and(N.y.greaterThan(0.5)).and(abs(W.y.sub(uMirrorY)).lessThan(0.05)), () => {
        const q = uMirrorM.mul(vec4(W, 1)).toVar(), at = q.xy.div(q.w).add(cameraViewMatrix.mul(vec4(N.x, 0, N.z, 0)).xy.mul(vec2(-0.22, -0.3)));
        c.assign(mix(uMirror.sample(clamp(at, 0.002, 0.998)).level(roughness.mul(7).add(Math.log2(SIZE / 0.6)).max(0)).rgb, c, smoothstep(0.5, 0.8, roughness).oneMinus().mul(uMirrorOn).oneMinus()));
      });
    }
    radiance.addAssign(c);
  }
}

/**
 * The light of one room. Every lamp that hangs in it lights the room's own steel, with soft shadows of the big things and of the bear,
 * no matter how far away she is; the scene's few point lights are left for her. What the walls throw back comes from a picture of the room
 * taken from its middle, so metal and wet floors show the room and not the night outside.
 */
export class RoomLight {
  private readonly lamps: { at: Vector3; color: Color; power: number; on: () => number }[] = [];
  private readonly solids: { min: V3; max: V3 }[] = [];
  private readonly made = new Map<unknown, Map<string, Solid>>();
  /** Nodes: change their `value`. */
  readonly uniforms: Record<string, N>;
  private readonly plain: RoomLights; private readonly wet: RoomLights;
  private taken = 0; private shot?: CubeRenderTarget; private lit = 1; private wait = 0;
  private asked?: { renderer: WebGPURenderer; scene: Scene; group: () => Object3D | undefined };
  constructor(private readonly stage: Stage, readonly name: string, lo: V3, hi: V3, middle: V3, readonly mirror: Mirror) {
    const row = <T>(count: number, one: () => T) => Array.from({ length: count }, one); wear.value = wearTexture(stage.noise);
    const u = this.uniforms = {
      uLampP: uniformArray(row(LAMPS, () => new Vector4()), 'vec4'), uLampC: uniformArray(row(LAMPS, () => new Color()), 'color'), uShadeA: uniformArray(row(SHADES, () => new Vector3()), 'vec3'), uShadeB: uniformArray(row(SHADES, () => new Vector3()), 'vec3'),
      uShades: uniform(0, 'int'), uHer: uniform(new Vector3()), pWear: wear, uSpin: uniform(new Vector4()), uSpinC: uniform(new Color(0, 0, 0)),
      uRoom: cubeTexture(DARK), uRoomPower: uniform(0), uLo: uniform(new Vector3(...lo)), uHi: uniform(new Vector3(...hi)), uMid: uniform(new Vector3(...middle)), ...mirror.uniforms,
    };
    this.plain = new RoomLights(u, false); this.wet = new RoomLights(u, true); mirror.rooms.push(this);
    // The pictures from the time that things were still missing do not count.
    stage.prepared.push(() => { this.taken = 0; this.asked = undefined; u.uRoomPower.value = 0; });
    stage.gone.push(() => { this.shot?.dispose(); mirror.dispose(); });
    stage.each(({ time, focus, seconds }) => {
      const p = u.uLampP.array as Vector4[], c = u.uLampC.array as Color[], a = u.uShadeA.array as Vector3[], b = u.uShadeB.array as Vector3[];
      this.lamps.forEach((l, n) => { const v = p[n]!, want = l.power * l.on(); v.set(l.at.x, l.at.y, l.at.z, v.w + (want - v.w) * (time < 1 ? 1 : Math.min(1, seconds * 7))); c[n]!.copy(l.color); });
      u.uShades.value = this.solids.length; this.solids.forEach((s, n) => { a[n]!.set(...s.min).addScalar(0.06); b[n]!.set(...s.max).addScalar(-0.06); });
      u.uHer.value.set(focus[0], focus[1] + 0.62, focus[2]);
      // Another state of the lamps needs another picture, once they have settled.
      const on = stage.game.powerOff ? 0 : 1; if (on !== this.lit) { this.lit = on; this.wait = 1.6; } if (this.wait > 0 && (this.wait -= seconds) <= 0) this.taken = 0;
    });
  }
  /** A lamp for the steel of this room. `power` in candela at the glass. */
  lamp(at: V3, color: number, power: number, on: () => number = () => (this.stage.game.powerOff ? 0 : 1)) { if (this.lamps.length < LAMPS) this.lamps.push({ at: new Vector3(...at), color: new Color(color), power, on }); }
  /** Something big that stops the light: a box that may move. */
  shade(...s: { min: V3; max: V3 }[]) { for (const b of s) if (this.solids.length < SHADES) this.solids.push(b); }
  /** A turning warning light. */
  beacon(at: V3, color: number, power: number, on: () => boolean) { const v = this.uniforms.uSpin.value as Vector4, c = this.uniforms.uSpinC.value as Color; this.stage.each(({ time }) => { v.set(at[0], at[1], at[2], time * 4.2); c.set(color).multiplyScalar(on() ? power : 0); }); }

  /** A photographed material in this room's light. The same request gives the same material. `mirror` for floors. */
  photo(name: Photo, look: Look = {}, mirror = false): Solid {
    const { extra, ...rest } = look, key = `${name}${mirror}${JSON.stringify(rest)}`; let kinds = this.made.get(extra); if (!kinds) this.made.set(extra, kinds = new Map()); let m = kinds.get(key);
    if (!m) kinds.set(key, m = this.dress(photo(this.stage.models.photos[name], this.stage.noise, look), mirror)); if (!m.name) m.name = `${this.name} ${photographed(name, look)}`;
    return m;
  }
  /** Puts any standard material in this room's light. */
  dress(from: MeshStandardMaterial | Solid, mirror = false): Solid { const m = solid(from as MeshStandardMaterial); m.lightsNode = (mirror ? this.wet : this.plain) as N; m.indoors = true; m.needsUpdate = true; return m; }
  /** What is seen of the room from its middle in a direction of the world, for glass and the like. `level`: 0 is sharp, 5 the roughest. */
  seen(way: N, level: N | number): N { const { uRoom, uRoomPower } = this.uniforms; return uRoom.sample(way).level(level).rgb.mul(uRoomPower); }
  /** Takes the picture of the room when this mesh is first drawn, and the mirror's picture of every frame if it is a floor. Nothing can be drawn in the middle of a picture, so both are for the next one. */
  watch(mesh: Mesh, group: () => Object3D | undefined, floor?: number) {
    mesh.userData.rooms = CELLS[this.name] ?? [this.name]; if (floor !== undefined) this.mirror.floors.push({ mesh, y: floor });
    mesh.onBeforeRender = (renderer, scene, camera) => {
      if (this.mirror.busy || (scene as Scene).overrideMaterial || !(camera as PerspectiveCamera).isPerspectiveCamera) return;
      const drawn = { renderer: renderer as unknown as WebGPURenderer, scene: scene as Scene };
      if (this.taken < 2) this.asked = { ...drawn, group };
      if (floor !== undefined && this.mirror.near(mesh, floor, camera.position)) this.mirror.asked ??= { ...drawn, camera: camera as PerspectiveCamera, y: floor };
    };
  }
  /** Takes the picture if it is time for it; the second one also has the light that the walls threw back in the first. */
  capture(): boolean {
    const { asked, mirror, uniforms: u } = this; if (!asked || this.taken > 1) return false;
    this.asked = undefined; this.taken++;
    const { renderer, scene } = asked, group = asked.group(), hidden: Object3D[] = [], seen = group?.visible; if (group) group.visible = true;
    scene.traverse((o) => { if (fleeting(o) && o.visible) { o.visible = false; hidden.push(o); } });
    mirror.aside(renderer, scene, () => {
      // With smoothed edges, like the main picture: without them every material would need a second program. The other backend has no such programs, and cannot smooth a cube.
      const raw = new CubeRenderTarget(256, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, samples: LITE.value || renderer.coordinateSystem !== WebGPUCoordinateSystem ? 0 : 4 }), eye = new CubeCamera(0.15, 90, raw), back = scene.background;
      if (!back) scene.background = new Color(0); eye.position.copy(u.uMid.value); eye.update(renderer as N, scene); scene.background = back;
      this.shot = renderer.getPMREMGenerator().fromCubemap(raw.texture, this.shot); raw.dispose();
    });
    u.uRoom.value = this.shot!.texture; u.uRoomPower.value = 1;
    for (const o of hidden) o.visible = true; if (group) group.visible = seen!;
    return true;
  }
}

/** Rooms that are more than one in SHIP_PLAN. */
const CELLS: Record<string, string[]> = { hold: ['hold', 'passage'], shaft: ['shaft', 'top'] };

let grain: DataTexture | undefined;
/** Finer noise than the scene's for things seen from close by: no direction in it, more detail, but as much light and dark as the other, so both can stand in for each other. B is grain. */
export function wearTexture(like: Texture): DataTexture {
  if (grain) return grain;
  const size = 512, count = size * size, v = new Float32Array(count), data = new Uint8Array(count * 4); let seed = 77; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let o = 0, p = 4, a = 1; o < 7; o++, p *= 2, a *= 0.56) { const g = Array.from({ length: p * p }, () => { const t = random() * 6.2832; return [Math.cos(t), Math.sin(t)] as const; });
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const u = x * p / size, w = y * p / size, i = Math.floor(u), j = Math.floor(w), fx = u - i, fy = w - j, at = (e: number, f: number) => { const q = g[((j + f) % p) * p + (i + e) % p]!; return q[0] * (fx - e) + q[1] * (fy - f); }, sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10), top = at(0, 0) + (at(1, 0) - at(0, 0)) * sx, low = at(0, 1) + (at(1, 1) - at(0, 1)) * sx; v[y * size + x]! += (top + (low - top) * sy) * a; } }
  // The same share of light and dark as in the other noise.
  const old = like.image as { data: Uint8Array }, levels: number[] = []; for (let n = 0; n < old.data.length; n += 4) levels.push(old.data[n]!); levels.sort((a, b) => a - b);
  const order = Array.from(v.keys()).sort((a, b) => v[a]! - v[b]!); order.forEach((at, k) => { data[at * 4] = levels[Math.floor(k / count * levels.length)]!; data[at * 4 + 1] = data[at * 4]!; data[at * 4 + 2] = random() * 255; data[at * 4 + 3] = 255; });
  grain = new DataTexture(data, size, size, RGBAFormat); grain.wrapS = grain.wrapT = RepeatWrapping; grain.magFilter = LinearFilter; grain.minFilter = LinearMipmapLinearFilter; grain.generateMipmaps = true; grain.anisotropy = 8; grain.needsUpdate = true; return grain;
}

/** Metres above a wet floor from where it has a mirror of its own; the mirror comes in over the last 2.5. */
const HIGH = 9;
/** The mirror of a wet floor as a part of the width and height of the picture. Wet steel is never quite smooth, so finer would not show. */
const SIZE = 0.42;
/** The picture that a calm wet floor shows: the room seen from below. One height at a time. */
export class Mirror {
  readonly floors: { mesh: Mesh; y: number }[] = [];
  readonly rooms: RoomLight[] = [];
  readonly uniforms: Record<string, N> = { uMirror: place(), uMirrorM: uniform(new Matrix4()), uMirrorOn: uniform(0), uMirrorY: uniform(0) };
  /** A picture of its own is being drawn. */
  busy = false;
  /** The floor that was seen first in the last picture. */
  asked?: { renderer: WebGPURenderer; scene: Scene; camera: PerspectiveCamera; y: number };
  private readonly reach = new Map<Mesh, Box3>(); private readonly held = new Held();
  private readonly camera = new PerspectiveCamera(); private target?: RenderTarget; private readonly size = new Vector2();
  /** From far away a floor may be drawn, behind the walls of the ship, but nobody sees what it mirrors. From high above, one looks down on it so steeply that the picture of the room will do. */
  near(floor: Mesh, y: number, eye: Vector3): boolean {
    let box = this.reach.get(floor); if (!box) this.reach.set(floor, box = new Box3().setFromObject(floor).expandByVector(new Vector3(8, 60, 8)));
    return eye.y < y + HIGH && box.containsPoint(eye);
  }
  dispose() { this.target?.dispose(); this.target = undefined; }
  /** Draws what the last picture asked for. Call it once before every picture, when everything has its place. */
  draw() {
    this.rooms.some((r) => r.capture()); // One at a time.
    const { asked } = this; this.asked = undefined; if (asked && LITE.value === 0) this.reflect(asked.renderer, asked.scene, asked.camera, asked.y); else { this.uniforms.uMirrorOn.value = 0; this.held.drop(); }
  }
  /** Draws another picture of the scene than the main one: without its openness, and without a mirror in it. */
  aside(renderer: WebGPURenderer, scene: Scene, draw: () => void) {
    const { uMirror, uMirrorOn } = this.uniforms, target = renderer.getRenderTarget(), open = SHARE.ao.value as Texture; this.busy = true; this.held.drop(); uMirror.value = uMirror.none; uMirrorOn.value = 0; SHARE.ao.value = OPEN; SHARE.quick.value = 1;
    scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false; draw(); scene.matrixWorldAutoUpdate = true;
    SHARE.ao.value = open; SHARE.quick.value = 0; renderer.setRenderTarget(target); this.busy = false;
  }
  private reflect(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, y: number) {
    const { uniforms: u, camera: c } = this; camera.updateMatrixWorld();
    const from = new Vector3().setFromMatrixPosition(camera.matrixWorld); if (from.y <= y + 0.05) { u.uMirrorOn.value = 0; this.held.drop(); return; }
    const w = renderer.getDrawingBufferSize(this.size), of = `${y} ${w.x} ${w.y}`; if (!this.held.due(camera, of)) return;
    const t = this.target ??= new RenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, samples: 4 });
    t.setSize(Math.max(4, Math.round(w.x * SIZE)), Math.max(4, Math.round(w.y * SIZE)));
    // The same way as Reflector in three: the camera under the floor, with the floor as its near plane.
    const turn = new Matrix4().extractRotation(camera.matrixWorld), look = new Vector3(0, 0, -1).applyMatrix4(turn), up = new Vector3(0, 1, 0).applyMatrix4(turn), near = renderer.coordinateSystem === WebGPUCoordinateSystem;
    c.position.set(from.x, 2 * y - from.y, from.z); look.y *= -1; up.y *= -1; c.up.copy(up); c.lookAt(look.add(c.position)); c.far = camera.far; c.updateMatrixWorld();
    c.coordinateSystem = renderer.coordinateSystem; c.projectionMatrix.copy(camera.projectionMatrix); c.projectionMatrix.elements[8]! *= -1;
    u.uMirrorM.value.copy(toPicture(renderer)).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // Depth starts at 0 on WebGPU and at -1 on the other backend.
    const plane = new Plane(new Vector3(0, 1, 0), -y - 0.004).applyMatrix4(c.matrixWorldInverse), e = c.projectionMatrix.elements, clip = new Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const q = new Vector4((Math.sign(clip.x) + e[8]!) / e[0]!, (Math.sign(clip.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!); clip.multiplyScalar((near ? 1 : 2) / clip.dot(q)); e[2] = clip.x; e[6] = clip.y; e[10] = clip.z + (near ? 0 : 1); e[14] = clip.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const was = this.floors.map((f) => f.mesh.visible); for (const f of this.floors) if (f.y === y) f.mesh.visible = false;
    this.aside(renderer, scene, () => { renderer.setRenderTarget(t); without(renderer, 0.02, () => renderer.render(scene, c), undefined, camera, 0.003); });
    this.floors.forEach((f, n) => { f.mesh.visible = was[n]!; }); u.uMirror.value = t.texture; u.uMirrorOn.value = Math.min(1, Math.max(0, (HIGH - from.y + y) / 2.5)); u.uMirrorY.value = y; this.held.keep(of);
  }
}

/** Many copies of one thing that move by themselves. */
export function swarm(stage: Stage, mesh: InstancedMesh, move: (n: number, m: Matrix4, time: number, seconds: number) => void, seen: () => boolean) {
  const m = new Matrix4(); mesh.frustumCulled = false;
  const all = (time: number, seconds: number) => { for (let n = 0; n < mesh.count; n++) { move(n, m, time, seconds); mesh.setMatrixAt(n, m); } mesh.instanceMatrix.needsUpdate = true; };
  all(0, 0); stage.each(({ time, seconds }) => { if (seen()) all(time, seconds); }); return mesh;
}
