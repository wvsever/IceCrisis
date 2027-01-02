/**
 * Land that is worked out in full only close by. Rock, snow and ice of a real landscape are dear to shade, and nearly all of what the eye sees of them lies
 * some way off, where a picture of them looks the same. `NearLand` cuts land into squares and draws the squares around the eye with their own material; all
 * the land behind them wears a picture that was painted from near the eye. `PassingPicture` paints that picture, and while the eye travels it paints the next one,
 * a little with each frame, from a place ahead. A mirror in the water only sees the picture.
 */
import { Box3, BufferAttribute, BufferGeometry, Color, CubeCamera, DirectionalLight, Frustum, Group, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, NoBlending, RenderTarget, Scene, Sphere, UnsignedByteType, Vector3, type HemisphereLight, type Material, type Object3D, type PerspectiveCamera } from 'three';
import { CubeRenderTarget, MeshBasicNodeMaterial, NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import { cubeTexture, float, mix, output, positionWorld, texture, uniform, uv, vec4 } from 'three/tsl';
import { aside } from '../gpu/three-internals.ts';
import { likeness, packed, paintable, undimmed } from './backdrop.ts';

type Vec3 = Node<'vec3'>;
/** What is dear to shade, by the name of its material, and how wide it has to be to count as land, metres. */
const LAND = /^af-(rock|snow|glacial-ice)/, WIDE = 120;
/** Rock that was set down on the land, such as boulders and the ground under a house. It is as dear at any width. */
const PLACED = 'af-rock/placed';
/** Metres along the side of a square that is drawn in full or not. */
const SQUARE = 40;

/** The land in `root`: the wide pieces, what was set down on them, and the blocks of ice of which there are many. */
export function landIn(root: Object3D): Mesh[] {
  const found: Mesh[] = [], box = new Box3(), size = new Vector3(); root.updateMatrixWorld(true);
  root.traverse((o) => { if (!(o instanceof Mesh) || !LAND.test((o.material as Material).name)) return; if (o instanceof InstancedMesh || (o.material as Material).name === PLACED) { found.push(o); return; } o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox!).applyMatrix4(o.matrixWorld).getSize(size); if (Math.max(size.x, size.z) > WIDE) found.push(o); });
  return found;
}

/** A part of an index, and its box in the world. */
export interface Lump { start: number; count: number; box: Box3 }
/** Puts the triangles of a shape in order of the square they lie in, and those squares in order of the block of `many` by `many` squares around them. Gives the squares. */
export function squares(geometry: BufferGeometry, place: Matrix4, size: number, many = 1): (Lump & { block: number })[] {
  const at = geometry.getAttribute('position'), index = geometry.index!, v = new Vector3(), points = new Float32Array(at.count * 3), lots = new Map<string, number[]>(), blocks = new Map<string, { block: number; lots: number[][] }>();
  for (let n = 0; n < at.count; n++) v.fromBufferAttribute(at, n).applyMatrix4(place).toArray(points, n * 3);
  for (let n = 0; n < index.count; n += 3) {
    const a = index.getX(n), b = index.getX(n + 1), c = index.getX(n + 2), mid = (k: number) => Math.floor((points[a * 3 + k]! + points[b * 3 + k]! + points[c * 3 + k]!) / 3 / size), x = mid(0), z = mid(2), key = `${x} ${z}`;
    let lot = lots.get(key); if (!lot) { lots.set(key, (lot = [])); const around = `${Math.floor(x / many)} ${Math.floor(z / many)}`; let block = blocks.get(around); if (!block) blocks.set(around, (block = { block: blocks.size, lots: [] })); block.lots.push(lot); } lot.push(a, b, c);
  }
  const all = new (at.count > 65_535 ? Uint32Array : Uint16Array)(index.count), found: (Lump & { block: number })[] = []; let start = 0;
  for (const { block, lots: inside } of blocks.values()) for (const lot of inside) { const box = new Box3(); all.set(lot, start); for (const i of lot) box.expandByPoint(v.fromArray(points, i * 3)); found.push({ start, count: lot.length, box, block }); start += lot.length; }
  // In order already, for the picture: then both keep the same index on the card.
  if (!all.every((v, n) => v === index.array[n])) geometry.setIndex(new BufferAttribute(all, 1)); return found;
}

export interface NearLandOptions { /** Metres from the eye within which land is drawn in full. */ reach?: number; /** Metres along the side of a square. */ square?: number; /** The layer of what is drawn in full, which a mirror does not look at. */ layer?: number }
/** A square of land, and the mesh that draws it once the eye has been near. */
interface Lot { piece: Mesh; material: Material; order: number; start: number; count: number; box: Box3; mesh: Mesh | null; held: boolean }
/** Metres: the side of the fields by which squares are found, how far ahead of `reach` a square is made ready, and how far past it it stays. */
const FIELD = 200, AHEAD = 40, KEPT = 60, fieldAt = (x: number, z: number) => x * 65_536 + z;
export class NearLand {
  /** The squares in each larger field of `FIELD` metres; one on a border is in both. */ private readonly fields = new Map<number, Lot[]>(); /** The squares in the scene now. */ private readonly held: Lot[] = []; /** One square of each kind, for the first picture. */ private kinds: Map<string, Lot> | null = new Map();
  private readonly holder = new Group(); private readonly layer: number; private readonly many: { close: InstancedMesh; rest: InstancedMesh; all: { place: Matrix4; ball: Sphere; close: boolean | null }[] }[] = []; private readonly reach: number;
  /** `worn` is the material with the picture. The pieces stay where they are and get that material; the squares come beside them. */
  constructor(pieces: readonly Mesh[], worn: Material, { reach = 140, square = SQUARE, layer = 0 }: NearLandOptions = {}) {
    this.reach = reach; this.layer = layer; this.holder.name = 'Land close by'; this.holder.matrixAutoUpdate = false;
    // At the same place the land itself wins from its picture.
    worn.polygonOffset = true; worn.polygonOffsetFactor = worn.polygonOffsetUnits = 1;
    // The squares hang on the root of the land, so they go where it goes and hide when it does.
    let root: Object3D | null = pieces[0] ?? null; while (root?.parent && !(root.parent instanceof Scene)) root = root.parent; root?.add(this.holder);
    for (const piece of pieces) {
      if (piece instanceof InstancedMesh) {
        const { geometry } = piece, rest = new InstancedMesh(geometry, worn, piece.count), all = Array.from({ length: piece.count }, (_, n) => { const place = new Matrix4(); piece.getMatrixAt(n, place); return { place, ball: (geometry.computeBoundingSphere(), geometry.boundingSphere!.clone()).applyMatrix4(place).applyMatrix4(piece.matrixWorld), close: null }; });
        rest.matrixAutoUpdate = false; rest.matrix.copy(piece.matrix); rest.renderOrder = 6; rest.frustumCulled = piece.frustumCulled = false; piece.layers.set(layer); piece.parent!.add(rest); this.many.push({ close: piece, rest, all }); continue;
      }
      const { geometry, material } = piece, whole = (material as Material).name === PLACED, order = Math.max(6, piece.renderOrder), lots = squares(geometry, piece.matrixWorld, whole ? Infinity : square);
      for (const { start, count, box } of lots) {
        const lot: Lot = { piece, material: material as Material, order, start, count, box, mesh: null, held: false }, kind = `${(material as Material).uuid} ${piece.receiveShadow} ${Object.keys(geometry.attributes).join()}`; if (!this.kinds!.has(kind)) this.kinds!.set(kind, lot);
        for (let x = Math.floor(box.min.x / FIELD); x <= Math.floor(box.max.x / FIELD); x++) for (let z = Math.floor(box.min.z / FIELD); z <= Math.floor(box.max.z / FIELD); z++) { const field = this.fields.get(fieldAt(x, z)); if (field) field.push(lot); else this.fields.set(fieldAt(x, z), [lot]); }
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
    // What is left behind goes, a little later than it came, so that nothing comes and goes at the border.
    const { held, holder, reach } = this; let n = 0;
    for (let k = held.length - 1; k >= 0; k--) { const lot = held[k]!; lot.mesh!.frustumCulled = true; const far = lot.box.distanceToPoint(eye); if (far > reach + KEPT) { holder.remove(lot.mesh!); lot.held = false; held[k] = held[held.length - 1]!; held.pop(); } else if ((lot.mesh!.visible = far < reach)) n++; }
    // The first picture, which a game draws while it loads, has one square of each kind wherever that lies. So its program and its textures are there when such land comes near.
    if (this.kinds) { for (const lot of this.kinds.values()) { if (lot.held) continue; const mesh = (lot.mesh ??= this.made(lot)); mesh.frustumCulled = false; mesh.visible = true; holder.add(mesh); lot.held = true; held.push(lot); if (lot.box.distanceToPoint(eye) < reach) n++; } this.kinds = null; }
    // What comes near is made ready some way ahead, a few for each picture. What is near already, as after a jump, comes at once.
    const out = reach + AHEAD, x1 = Math.floor((eye.x + out) / FIELD), z1 = Math.floor((eye.z + out) / FIELD); let few = 4;
    for (let x = Math.floor((eye.x - out) / FIELD); x <= x1; x++) for (let z = Math.floor((eye.z - out) / FIELD); z <= z1; z++) {
      const field = this.fields.get(fieldAt(x, z)); if (!field) continue;
      for (const lot of field) { if (lot.held) continue; const far = lot.box.distanceToPoint(eye), now = far < reach; if (!now && (far > reach + AHEAD || few <= 0)) continue; few--; const mesh = (lot.mesh ??= this.made(lot)); mesh.visible = now; holder.add(mesh); lot.held = true; held.push(lot); if (now) n++; }
    }
    return n;
  }
  /** A square shares the points and the index of its piece. */
  private made({ piece, material, order, start, count, box }: Lot): Mesh {
    const { geometry } = piece, part = new BufferGeometry(); for (const name in geometry.attributes) part.setAttribute(name, geometry.attributes[name]!); part.setIndex(geometry.index); part.setDrawRange(start, count);
    part.boundingBox = box.clone().applyMatrix4(new Matrix4().copy(piece.matrixWorld).invert()); part.boundingSphere = part.boundingBox.getBoundingSphere(new Sphere());
    const mesh = new Mesh(part, material); mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false; mesh.matrix.copy(piece.matrixWorld); mesh.matrixWorld.copy(piece.matrixWorld); mesh.receiveShadow = piece.receiveShadow; mesh.renderOrder = order; mesh.layers.set(this.layer); return mesh;
  }
}

/** One picture of the land all around a place. */
class Side {
  readonly target: CubeRenderTarget; readonly eye = new Vector3();
  constructor(size: number) { this.target = new CubeRenderTarget(size, { type: UnsignedByteType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false }); this.target.texture.name = 'Passing land'; }
}
export interface PassingPictureOptions { /** Points along each side of the cube. */ size?: number | undefined; /** Points along a part that is painted at once. */ part?: number; /** The most parts for each frame. */ parts?: number; /** About how many triangles are painted in each frame. A part with more of them is painted in turns. */ room?: number; /** After a jump the whole picture is painted before the next frame, for a check that looks at once. Without it a small one comes first, and the sharp one soon after. */ patient?: boolean }
/** A block of land in the picture: its box, and what it costs to paint, in triangles. */
interface Block { mesh: Mesh; box: Box3; cost: number }
/** Squares along a block, and what sending one costs beside its triangles. */
const BLOCK = 12, SENT = 1500;
/** The sides of the cube that are painted, in this order; nobody looks straight down at land from a road. */
const SIDES = [0, 1, 4, 5, 2];

export class PassingPicture {
  /** What land wears: the picture, seen from wherever the eye is. */ readonly worn = new MeshBasicNodeMaterial({ name: 'Passing land' });
  private now: Side; private next: Side; private readonly size: number; private readonly part: number; private readonly parts: number;
  private readonly here = uniform(new Vector3()); private readonly there = uniform(new Vector3()); private readonly turned = uniform(0);
  private readonly pictures; private readonly scene = new Scene(); private readonly camera: CubeCamera; private readonly small: RenderTarget; private readonly quad: QuadMesh;
  private readonly blocks: Block[] = []; private readonly room: number; private readonly patient: boolean; private readonly seen: Block[] = []; private at = 0; private rough = false; private readonly sight = new Frustum(); private readonly through = new Matrix4(); private readonly empty = new Color(0);
  private step = -1; private fading = false; private since = 0; private took = 3; private ready = false; private readonly was = new Vector3(); private readonly speed = new Vector3();

  /** `land`: everything that is to be in the picture, with its own material. It is painted in the light that falls on `like` by now. Make this before `NearLand`, which changes the material of the pieces. */
  constructor(renderer: WebGPURenderer, land: readonly Mesh[], like: Scene, sun: DirectionalLight, fill: HemisphereLight | null, { size = paintable(renderer), part = 256, parts = 3, room = 300_000, patient = false }: PassingPictureOptions = {}) {
    this.size = size; this.part = Math.min(part, size); this.parts = parts; this.room = room; this.patient = patient; this.now = new Side(size); this.next = new Side(size); const { scene } = this;
    const light = new DirectionalLight(sun.color.clone(), sun.intensity); light.position.copy(sun.position).sub(sun.target.position); scene.add(light, light.target); if (fill) scene.add(fill.clone());
    scene.environment = like.environment; scene.environmentNode = like.environmentNode; scene.environmentIntensity = like.environmentIntensity; scene.fogNode = vec4(packed(output.rgb as unknown as Vec3), 1) as unknown as typeof scene.fogNode;
    for (const piece of land) this.add(piece);
    this.camera = new CubeCamera(1, 24_000, this.now.target); this.camera.coordinateSystem = renderer.coordinateSystem; this.camera.updateCoordinateSystem(); scene.add(this.camera);
    // Nothing in it moves but the camera, which is told so itself.
    scene.updateMatrixWorld(true); scene.matrixWorldAutoUpdate = false;
    this.small = new RenderTarget(this.part, this.part, { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, samples: 4 });
    const copy = new NodeMaterial(); copy.name = 'Passing land: part'; copy.fragmentNode = texture(this.small.texture, uv()); copy.depthTest = copy.depthWrite = copy.fog = false; copy.blending = NoBlending; this.quad = new QuadMesh(copy);
    const read = (side: Side, eye: typeof this.here, bias: number) => cubeTexture(side.target.texture, positionWorld.sub(eye)).bias(float(bias)), a = read(this.now, this.here, -0.5), b = read(this.next, this.there, -0.5), c = read(this.now, this.here, 4), d = read(this.next, this.there, 4); this.pictures = [a, b, c, d] as const;
    // Away from where it was painted, land looks past the edge of the picture here and there. There it takes the colour of the land around that.
    const fine = mix(a, b, this.turned).toVar() as unknown as Node<'vec4'>, wide = mix(c, d, this.turned) as unknown as Node<'vec4'>;
    this.worn.colorNode = undimmed(fine.add(wide.mul(fine.a.oneMinus())) as unknown as Node<'vec4'>) as unknown as Node<'vec3'>;
  }

  /** How many parts a whole picture has. */ private get all() { return SIDES.length * (this.size / this.part) ** 2; }
  /** Puts a piece in the picture, in blocks, so that a part only takes the land that it looks at. */
  private add(piece: Mesh) {
    const { scene, blocks } = this, keep = (mesh: Mesh, box: Box3, triangles: number) => { mesh.visible = mesh.frustumCulled = false; scene.add(mesh); blocks.push({ mesh, box, cost: triangles + SENT }); };
    if (piece instanceof InstancedMesh || !piece.geometry.index) { const m = likeness(piece), box = new Box3(); if (m instanceof InstancedMesh) { if (!m.count) return; m.computeBoundingBox(); box.copy(m.boundingBox!); } else { m.geometry.computeBoundingBox(); box.copy(m.geometry.boundingBox!); } keep(m, box.applyMatrix4(m.matrix), ((m.geometry.index ?? m.geometry.getAttribute('position')).count / 3) * (m instanceof InstancedMesh ? m.count : 1)); return; }
    const { geometry } = piece; piece.updateWorldMatrix(true, false); let last: (Lump & { block: number }) | null = null; const whole: Lump[] = [];
    for (const lot of squares(geometry, piece.matrixWorld, SQUARE, BLOCK)) { if (last?.block === lot.block) { last.count += lot.count; last.box.union(lot.box); } else whole.push((last = { ...lot, box: lot.box.clone() })); }
    for (const { start, count, box } of whole) { const part = new BufferGeometry(); for (const name in geometry.attributes) part.setAttribute(name, geometry.attributes[name]!); part.setIndex(geometry.index); part.setDrawRange(start, count); const m = likeness(piece); m.geometry = part; keep(m, box, count / 3); }
  }
  /** What a camera sees of the land. */
  private look(view: PerspectiveCamera) { const { seen, sight, through, blocks } = this; seen.length = this.at = 0; sight.setFromProjectionMatrix(through.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse), view.coordinateSystem); for (const b of blocks) if (sight.intersectsBox(b.box)) seen.push(b); }
  /** Paints what `look` found, as far as there is room. Gives what is left of that. */
  private fill(renderer: WebGPURenderer, view: PerspectiveCamera, room: number) {
    const { seen, small, scene } = this, from = this.at; do { const b = seen[this.at]; if (!b) break; b.mesh.visible = true; room -= b.cost; this.at++; } while (room > 0);
    renderer.autoClear = !from; renderer.setRenderTarget(small); renderer.render(scene, view); renderer.autoClear = true; for (let n = from; n < this.at; n++) seen[n]!.mesh.visible = false; return room;
  }
  /** Lays what is painted in a square of one side. The smaller copies are made once, after the last. */
  private lay(renderer: WebGPURenderer, side: number, x: number, y: number, size: number, last: boolean) {
    const { next, quad } = this; (next.target.texture as unknown as { mipmapsAutoUpdate: boolean }).mipmapsAutoUpdate = last; next.target.viewport.set(x, y, size, size); renderer.autoClear = false; renderer.setRenderTarget(next.target, side); quad.render(renderer); renderer.autoClear = true;
  }
  private some(renderer: WebGPURenderer, many: number, room: number) {
    const { part, size, camera, next, all } = this, row = size / part, back = aside(renderer);
    try {
      renderer.setClearColor(this.empty, 0); camera.position.copy(next.eye); camera.updateMatrixWorld(true);
      for (; many > 0 && room > 0 && this.step < all; many--) {
        const n = this.step, side = SIDES[Math.floor(n / row ** 2)]!, x = (n % row) * part, y = (Math.floor(n / row) % row) * part, view = camera.children[side] as PerspectiveCamera;
        view.setViewOffset(size, size, x, y, part, part); view.updateProjectionMatrix(); if (!this.at) this.look(view);
        room = this.fill(renderer, view, room); if (this.at < this.seen.length) break;
        this.lay(renderer, side, x, y, part, n === all - 1); this.at = 0; this.step++;
      }
    } finally { back(); }
    return this.step >= all;
  }
  /** Paints a small picture at once, each side as one part. */
  private sketch(renderer: WebGPURenderer, eye: Vector3) {
    const { camera, next, size } = this, back = aside(renderer); next.eye.copy(eye);
    try { renderer.setClearColor(this.empty, 0); camera.position.copy(eye); camera.updateMatrixWorld(true); for (const side of SIDES) { const view = camera.children[side] as PerspectiveCamera; view.clearViewOffset(); view.updateProjectionMatrix(); this.look(view); this.fill(renderer, view, Infinity); this.lay(renderer, side, 0, 0, size, side === SIDES[SIDES.length - 1]); } } finally { back(); }
    this.at = 0; this.turn(); this.was.copy(eye); this.speed.set(0, 0, 0); this.rough = true;
  }
  private turn() { [this.now, this.next] = [this.next, this.now]; this.pictures.forEach((p, n) => { (p as unknown as { value: unknown }).value = (n % 2 ? this.next : this.now).target.texture; }); this.here.value.copy(this.now.eye); this.there.value.copy(this.next.eye); this.turned.value = 0; this.fading = false; this.step = -1; }
  /** Paints all of it from here at once: while a game loads, or when the eye has jumped. */
  whole(renderer: WebGPURenderer, eye: Vector3) { this.next.eye.copy(eye); this.step = this.at = 0; this.some(renderer, Infinity, Infinity); this.turn(); this.rough = false; this.was.copy(eye); this.speed.set(0, 0, 0); this.ready = true; }
  /** Before each picture. `far`: farther than this from where the picture was painted, it is painted anew at once. */
  follow(renderer: WebGPURenderer, eye: Vector3, seconds: number, far = 260) {
    if (!this.ready || this.now.eye.distanceTo(eye) > far) { if (this.ready && !this.patient) this.sketch(renderer, eye); else this.whole(renderer, eye); return; }
    if (seconds > 0) { const now = this.was.subVectors(eye, this.was).divideScalar(seconds); if (now.length() < 120) this.speed.lerp(now, 1 - Math.exp(-seconds / 0.5)); } this.was.copy(eye);
    if (this.fading) { this.turned.value = Math.min(1, this.turned.value + seconds / 0.4); if (this.turned.value >= 1) { this.turn(); this.rough = false; } return; }
    if (this.step < 0) {
      // It will be looked at from when it is done until the one after it is, so it is painted from where the eye is halfway then.
      const ahead = this.speed.clone().setY(0).multiplyScalar(this.took * 1.5); if (this.now.eye.distanceTo(ahead.add(eye)) < 25 && !this.rough) return; this.next.eye.copy(ahead); this.step = this.at = 0; this.since = 0;
    }
    this.since += seconds; if (this.some(renderer, this.parts, this.room * (this.rough ? 2 : 1))) { this.took = Math.min(6, Math.max(0.5, this.since)); this.there.value.copy(this.next.eye); this.fading = true; }
  }
  dispose() { this.now.target.dispose(); this.next.target.dispose(); this.small.dispose(); (this.quad.material as Material).dispose(); this.worn.dispose(); }
}
