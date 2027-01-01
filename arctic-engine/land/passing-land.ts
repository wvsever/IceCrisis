/**
 * Land that is worked out in full only close by. Rock, snow and ice of a real landscape are dear to shade, and nearly all of what the eye sees of them lies
 * some way off, where a picture of them looks the same. `NearLand` cuts land into squares and draws the squares around the eye with their own material; all
 * the land behind them wears a picture that was painted from near the eye. `PassingPicture` paints that picture, and while the eye travels it paints the next one,
 * a little with each frame, from a place ahead. A mirror in the water only sees the picture.
 */
import { Box3, BufferAttribute, BufferGeometry, Color, CubeCamera, DirectionalLight, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NoBlending, RenderTarget, Scene, Sphere, UnsignedByteType, Vector3, type HemisphereLight, type Material, type Object3D, type PerspectiveCamera } from 'three';
import { CubeRenderTarget, MeshBasicNodeMaterial, NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import { cubeTexture, float, mix, output, positionWorld, texture, uniform, uv, vec4 } from 'three/tsl';
import { aside } from '../gpu/three-internals.ts';
import { likeness, packed, paintable, undimmed } from './backdrop.ts';

type Vec3 = Node<'vec3'>;
/** What is dear to shade, by the name of its material, and how wide it has to be to count as land, metres. */
const LAND = /^af-(rock|snow|glacial-ice)/, WIDE = 120;

/** The land in `root`: the wide pieces, and the boulders and blocks of ice of which there are many. */
export function landIn(root: Object3D): Mesh[] {
  const found: Mesh[] = [], box = new Box3(), size = new Vector3(); root.updateMatrixWorld(true);
  root.traverse((o) => { if (!(o instanceof Mesh) || !LAND.test((o.material as Material).name)) return; if (o instanceof InstancedMesh) { found.push(o); return; } o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox!).applyMatrix4(o.matrixWorld).getSize(size); if (Math.max(size.x, size.z) > WIDE) found.push(o); });
  return found;
}

/** Puts the triangles of a shape in order of the square they lie in. Gives for each square its part of the index and its box in the world. */
export function squares(geometry: BufferGeometry, place: Matrix4, size: number): { start: number; count: number; box: Box3 }[] {
  const at = geometry.getAttribute('position'), index = geometry.index!, v = new Vector3(), points = new Float32Array(at.count * 3), lots = new Map<string, number[]>();
  for (let n = 0; n < at.count; n++) v.fromBufferAttribute(at, n).applyMatrix4(place).toArray(points, n * 3);
  for (let n = 0; n < index.count; n += 3) {
    const a = index.getX(n), b = index.getX(n + 1), c = index.getX(n + 2), mid = (k: number) => Math.floor((points[a * 3 + k]! + points[b * 3 + k]! + points[c * 3 + k]!) / 3 / size), key = `${mid(0)} ${mid(2)}`;
    let lot = lots.get(key); if (!lot) lots.set(key, (lot = [])); lot.push(a, b, c);
  }
  const all = new (at.count > 65_535 ? Uint32Array : Uint16Array)(index.count), found: { start: number; count: number; box: Box3 }[] = []; let start = 0;
  for (const lot of lots.values()) { const box = new Box3(); all.set(lot, start); for (const i of lot) box.expandByPoint(v.fromArray(points, i * 3)); found.push({ start, count: lot.length, box }); start += lot.length; }
  geometry.setIndex(new BufferAttribute(all, 1)); return found;
}

export interface NearLandOptions { /** Metres from the eye within which land is drawn in full. */ reach?: number; /** Metres along the side of a square. */ square?: number; /** The layer of what is drawn in full, which a mirror does not look at. */ layer?: number }
export class NearLand {
  private readonly near: { mesh: Mesh; box: Box3 }[] = []; private readonly many: { close: InstancedMesh; rest: InstancedMesh; all: { place: Matrix4; ball: Sphere; close: boolean | null }[] }[] = []; private readonly reach: number;
  /** `worn` is the material with the picture. The pieces stay where they are and get that material; the squares come beside them. */
  constructor(pieces: readonly Mesh[], worn: Material, { reach = 140, square = 40, layer = 0 }: NearLandOptions = {}) {
    this.reach = reach;
    // At the same place the land itself wins from its picture.
    worn.polygonOffset = true; worn.polygonOffsetFactor = worn.polygonOffsetUnits = 1;
    for (const piece of pieces) {
      if (piece instanceof InstancedMesh) {
        const { geometry } = piece, rest = new InstancedMesh(geometry, worn, piece.count), all = Array.from({ length: piece.count }, (_, n) => { const place = new Matrix4(); piece.getMatrixAt(n, place); return { place, ball: (geometry.computeBoundingSphere(), geometry.boundingSphere!.clone()).applyMatrix4(place).applyMatrix4(piece.matrixWorld), close: null }; });
        rest.matrixAutoUpdate = false; rest.matrix.copy(piece.matrix); rest.renderOrder = 6; rest.frustumCulled = piece.frustumCulled = false; piece.layers.set(layer); piece.parent!.add(rest); this.many.push({ close: piece, rest, all }); continue;
      }
      const { geometry, material } = piece, lots = squares(geometry, piece.matrixWorld, square), back = new Matrix4().copy(piece.matrixWorld).invert();
      for (const { start, count, box } of lots) {
        // The squares share the points and the index of their piece.
        const part = new BufferGeometry(); for (const [name, a] of Object.entries(geometry.attributes)) part.setAttribute(name, a); part.setIndex(geometry.index); part.setDrawRange(start, count);
        part.boundingBox = box.clone().applyMatrix4(back); part.boundingSphere = part.boundingBox.getBoundingSphere(new Sphere());
        const mesh = new Mesh(part, material); mesh.matrixAutoUpdate = false; mesh.matrix.copy(piece.matrix); mesh.receiveShadow = piece.receiveShadow; mesh.visible = false; mesh.renderOrder = piece.renderOrder; mesh.layers.set(layer); piece.parent!.add(mesh); this.near.push({ mesh, box });
      }
      // After everything that is solid, so what lies in front of it costs nothing here.
      piece.material = worn; piece.renderOrder = 6;
    }
  }
  /** Before each picture. Gives how many squares are drawn in full. */
  look(eye: Vector3): number {
    for (const { close, rest, all } of this.many) {
      let changed = false; for (const o of all) { const is = o.ball.distanceToPoint(eye) < this.reach; if (is !== o.close) { o.close = is; changed = true; } } if (!changed) continue;
      let a = 0, b = 0; for (const o of all) if (o.close) close.setMatrixAt(a++, o.place); else rest.setMatrixAt(b++, o.place);
      close.count = a; rest.count = b; close.visible = a > 0; rest.visible = b > 0; close.instanceMatrix.needsUpdate = rest.instanceMatrix.needsUpdate = true;
    }
    let n = 0; for (const { mesh, box } of this.near) if ((mesh.visible = box.distanceToPoint(eye) < this.reach)) n++; return n;
  }
}

/** One picture of the land all around a place. */
class Side {
  readonly target: CubeRenderTarget; readonly eye = new Vector3();
  constructor(size: number) { this.target = new CubeRenderTarget(size, { type: UnsignedByteType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false }); this.target.texture.name = 'Passing land'; }
}
export interface PassingPictureOptions { /** Points along each side of the cube. */ size?: number | undefined; /** Points along a part that is painted at once. */ part?: number; /** Parts for each frame. */ parts?: number }
/** The sides of the cube that are painted, in this order; nobody looks straight down at land from a road. */
const SIDES = [0, 1, 4, 5, 2];

export class PassingPicture {
  /** What land wears: the picture, seen from wherever the eye is. */ readonly worn = new MeshBasicNodeMaterial({ name: 'Passing land' });
  private now: Side; private next: Side; private readonly size: number; private readonly part: number; private readonly parts: number;
  private readonly here = uniform(new Vector3()); private readonly there = uniform(new Vector3()); private readonly turned = uniform(0);
  private readonly pictures; private readonly scene = new Scene(); private readonly camera: CubeCamera; private readonly small: RenderTarget; private readonly quad: QuadMesh;
  private step = -1; private fading = false; private since = 0; private took = 3; private ready = false; private readonly was = new Vector3(); private readonly speed = new Vector3();

  /** `land`: everything that is to be in the picture, with its own material. It is painted in the light that falls on `like` by now. Make this before `NearLand`, which changes the material of the pieces. */
  constructor(renderer: WebGPURenderer, land: readonly Mesh[], like: Scene, sun: DirectionalLight, fill: HemisphereLight | null, { size = paintable(renderer), part = 256, parts = 2 }: PassingPictureOptions = {}) {
    this.size = size; this.part = Math.min(part, size); this.parts = parts; this.now = new Side(size); this.next = new Side(size); const { scene } = this;
    const light = new DirectionalLight(sun.color.clone(), sun.intensity); light.position.copy(sun.position).sub(sun.target.position); scene.add(light, light.target); if (fill) scene.add(fill.clone());
    scene.environment = like.environment; scene.environmentNode = like.environmentNode; scene.environmentIntensity = like.environmentIntensity; scene.fogNode = vec4(packed(output.rgb as unknown as Vec3), 1) as unknown as typeof scene.fogNode;
    for (const piece of land) scene.add(likeness(piece));
    this.camera = new CubeCamera(1, 24_000, this.now.target); this.camera.coordinateSystem = renderer.coordinateSystem; this.camera.updateCoordinateSystem(); scene.add(this.camera);
    this.small = new RenderTarget(this.part, this.part, { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, samples: 4 });
    const copy = new NodeMaterial(); copy.name = 'Passing land: part'; copy.fragmentNode = texture(this.small.texture, uv()); copy.depthTest = copy.depthWrite = copy.fog = false; copy.blending = NoBlending; this.quad = new QuadMesh(copy);
    const read = (side: Side, eye: typeof this.here, bias: number) => cubeTexture(side.target.texture, positionWorld.sub(eye)).bias(float(bias)), a = read(this.now, this.here, -0.5), b = read(this.next, this.there, -0.5), c = read(this.now, this.here, 4), d = read(this.next, this.there, 4); this.pictures = [a, b, c, d] as const;
    // Away from where it was painted, land looks past the edge of the picture here and there. There it takes the colour of the land around that.
    const fine = mix(a, b, this.turned).toVar() as unknown as Node<'vec4'>, wide = mix(c, d, this.turned) as unknown as Node<'vec4'>;
    this.worn.colorNode = undimmed(fine.add(wide.mul(fine.a.oneMinus())) as unknown as Node<'vec4'>) as unknown as Node<'vec3'>;
  }

  /** How many parts a whole picture has. */ private get all() { return SIDES.length * (this.size / this.part) ** 2; }
  /** Paints one part of the next picture. */
  private paint(renderer: WebGPURenderer, n: number) {
    const { part, size, camera, scene, small, quad, next } = this, row = size / part, side = SIDES[Math.floor(n / row ** 2)]!, x = (n % row) * part, y = (Math.floor(n / row) % row) * part, view = camera.children[side] as PerspectiveCamera, auto = next.target.texture as unknown as { mipmapsAutoUpdate: boolean };
    camera.position.copy(next.eye); camera.updateMatrixWorld(true); view.setViewOffset(size, size, x, y, part, part); view.updateProjectionMatrix();
    renderer.setRenderTarget(small); renderer.render(scene, view);
    // The rest of this side stays as it is. The smaller copies are made once, after the last part.
    auto.mipmapsAutoUpdate = n === this.all - 1; next.target.viewport.set(x, y, part, part); renderer.autoClear = false; renderer.setRenderTarget(next.target, side); quad.render(renderer); renderer.autoClear = true;
  }
  private some(renderer: WebGPURenderer, many: number) {
    const back = aside(renderer); try { renderer.setClearColor(new Color(0), 0); for (; many > 0 && this.step < this.all; many--) this.paint(renderer, this.step++); } finally { back(); }
    return this.step >= this.all;
  }
  private turn() { [this.now, this.next] = [this.next, this.now]; this.pictures.forEach((p, n) => { (p as unknown as { value: unknown }).value = (n % 2 ? this.next : this.now).target.texture; }); this.here.value.copy(this.now.eye); this.there.value.copy(this.next.eye); this.turned.value = 0; this.fading = false; this.step = -1; }
  /** Paints all of it from here at once: while a game loads, or when the eye has jumped. */
  whole(renderer: WebGPURenderer, eye: Vector3) { this.next.eye.copy(eye); this.step = 0; this.some(renderer, Infinity); this.turn(); this.was.copy(eye); this.speed.set(0, 0, 0); this.ready = true; }
  /** Before each picture. `far`: farther than this from where the picture was painted, it is painted anew at once. */
  follow(renderer: WebGPURenderer, eye: Vector3, seconds: number, far = 260) {
    if (!this.ready || this.now.eye.distanceTo(eye) > far) { this.whole(renderer, eye); return; }
    if (seconds > 0) { const now = this.was.subVectors(eye, this.was).divideScalar(seconds); if (now.length() < 120) this.speed.lerp(now, 1 - Math.exp(-seconds / 0.5)); } this.was.copy(eye);
    if (this.fading) { this.turned.value = Math.min(1, this.turned.value + seconds / 0.4); if (this.turned.value >= 1) this.turn(); return; }
    if (this.step < 0) {
      // It will be looked at from when it is done until the one after it is, so it is painted from where the eye is halfway then.
      const ahead = this.speed.clone().setY(0).multiplyScalar(this.took * 1.5); if (this.now.eye.distanceTo(ahead.add(eye)) < 25) return; this.next.eye.copy(ahead); this.step = 0; this.since = 0;
    }
    this.since += seconds; if (this.some(renderer, this.parts)) { this.took = Math.min(6, Math.max(0.5, this.since)); this.there.value.copy(this.next.eye); this.fading = true; }
  }
  dispose() { this.now.target.dispose(); this.next.target.dispose(); this.small.dispose(); (this.quad.material as Material).dispose(); this.worn.dispose(); }
}
