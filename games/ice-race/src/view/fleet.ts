/**
 * All race boats at once. They share their shapes and materials, so each part is drawn one time for all boats together: eight boats cost the processor as
 * much as one. Where the parts of each boat are and how it is doing stands in short lists, which are written anew for every picture.
 */
import { BufferGeometry, DoubleSide, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Sphere, type Object3D, type PerspectiveCamera } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SHADE } from '../../../../arctic-engine/contracts/layers.ts';
import { joined, shadowShape } from '../../../../arctic-engine/light/shadow-shape.ts';
import type { State } from './boat-skin.ts';
import { COWL, COWL_DECAL, COWL_NUMBER, ENGINE_DARK, ENGINE_WHITE, FIXED, FLAG, MATERIALS, NUMBERS, PROPELLER, REGISTRATION, STRIPES, WHEEL_RIM, WHEEL_SPOKES } from './hull.ts';
import { yieldingBoats, type Presence } from './see-through.ts';

/** What moves as one piece. */
const PIECES = ['body', 'flag', 'wheel', 'engine', 'propeller'] as const;
export type Pieces = Readonly<Record<(typeof PIECES)[number], Object3D>>;
/** What the fleet needs to know of a boat. */
export interface Hull { readonly root: Object3D; readonly pieces: Pieces; readonly state: State; readonly there: Presence; /** 0 to 7: its colour and its number. */ readonly color: number }

const MOST = 8;
/** The colour with pale paint, which has dark stripes. */
const PALE = 5;
/** Boats further away than this only count when they are in the picture; nearer by their shadows may be. */
const NEAR = 60;

/** How far the shape that throws the shadow may be off, in metres: a fifth of a point of the map of shadows around the player. */
const OFF = 0.005;
/** Never seen; it only says that both sides throw a shadow. */
const DARK = new MeshBasicMaterial({ side: DoubleSide });

/** Some of the boats, in the order in which they are drawn. */
class List {
  readonly at = Object.fromEntries(PIECES.map((p) => [p, new InstancedBufferAttribute(new Float32Array(MOST * 16), 16)])) as Record<keyof Pieces, InstancedBufferAttribute>;
  readonly ride = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4); readonly look = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4); readonly number = new InstancedBufferAttribute(new Float32Array(MOST), 1);
  readonly meshes: InstancedMesh[] = [];
  part(piece: keyof Pieces, material: keyof typeof MATERIALS, shape: BufferGeometry) {
    // The corners stay the same; only the lists of this row of boats go with them.
    const g = new BufferGeometry().setIndex(shape.index); for (const [name, a] of Object.entries(shape.attributes)) g.setAttribute(name, a);
    g.setAttribute('ride', this.ride); g.setAttribute('look', this.look); if (material === 'badge') g.setAttribute('number', this.number);
    const m = MATERIALS[material], mesh = new InstancedMesh(g, m, 0);
    mesh.instanceMatrix = this.at[piece]; mesh.frustumCulled = false; mesh.castShadow = material === 'cloth'; mesh.receiveShadow = material !== 'glass'; mesh.renderOrder = material === 'glass' ? 2 : 0;
    mesh.userData.rise = piece === 'engine' || piece === 'propeller' ? 0.45 : 0; this.meshes.push(mesh); return this;
  }
  /** Everything of this piece that throws a shadow, in one draw for all its materials. */
  shade(piece: keyof Pieces, shapes: readonly BufferGeometry[]) {
    const mesh = new InstancedMesh(joined(shapes), DARK, 0); mesh.instanceMatrix = this.at[piece]; mesh.frustumCulled = false; mesh.castShadow = true; mesh.layers.set(SHADE); this.meshes.push(mesh);
    void shadowShape(shapes, OFF).then((g) => { const was = mesh.geometry; mesh.geometry = g; was.dispose(); }); return this;
  }
  fill(hulls: readonly Hull[]) {
    hulls.forEach(({ pieces, state: { time, wet, fast, run, paint }, there, color }, n) => {
      for (const p of PIECES) pieces[p].matrixWorld.toArray(this.at[p].array, n * 16);
      this.ride.setXYZW(n, time, wet, fast, run); this.look.setXYZW(n, paint.r, paint.g, paint.b, there.value); this.number.setX(n, color);
    });
    for (const m of this.meshes) { m.count = hulls.length; m.visible = hulls.length > 0; }
    if (hulls.length) for (const a of [...Object.values(this.at), this.ride, this.look, this.number]) a.needsUpdate = true;
  }
}

const frustum = new Frustum(), seen = new Matrix4(), ball = new Sphere(undefined, 3.5);
export class Fleet {
  readonly root = new Group();
  /** All from near to far, the glass from far to near, and those with white and with dark stripes. */
  private readonly lists = { all: new List(), glass: new List(), white: new List(), dark: new List() };
  constructor() {
    const { all, glass, white, dark } = this.lists; for (const m of Object.values(MATERIALS)) yieldingBoats(m);
    for (const [material, g] of FIXED) (material === 'glass' ? glass : all).part('body', material, g);
    all.part('body', 'badge', mergeGeometries([NUMBERS, REGISTRATION].map((g) => (g.index ? g.toNonIndexed() : g)))!).part('flag', 'cloth', FLAG).part('wheel', 'dark', WHEEL_RIM).part('wheel', 'steel', WHEEL_SPOKES);
    all.part('engine', 'paint', COWL).part('engine', 'badge', COWL_NUMBER).part('engine', 'decal', COWL_DECAL).part('engine', 'dark', ENGINE_DARK).part('propeller', 'steel', PROPELLER);
    all.shade('body', [...FIXED.filter(([m]) => m !== 'glass').map(([, g]) => g), STRIPES]).shade('wheel', [WHEEL_RIM, WHEEL_SPOKES]).shade('engine', [COWL, ENGINE_DARK, ENGINE_WHITE]).shade('propeller', [PROPELLER]);
    for (const [list, material] of [[white, 'white'], [dark, 'dark']] as const) list.part('body', material, STRIPES).part('engine', material, ENGINE_WHITE);
    for (const { meshes } of Object.values(this.lists)) { this.root.add(...meshes); for (const m of meshes) m.visible = false; }
  }
  /** One of each part, for making the programs before the first boat is seen. */
  sample() { const g = new Group(); for (const { meshes } of Object.values(this.lists)) for (const m of meshes) { const o = m.clone(); o.instanceMatrix = m.instanceMatrix; o.count = 1; if (m.layers.isEnabled(0)) g.add(o); } return g; }
  /** Notes where all boats are now. Comes after they have moved and before the picture. */
  gather(hulls: readonly Hull[], camera: PerspectiveCamera) {
    camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const eye = camera.position, here = hulls.map((h) => ({ h, far: eye.distanceTo(h.root.position) })).filter(({ h, far }) => { ball.center.copy(h.root.position); return far < NEAR || frustum.intersectsSphere(ball); }).sort((a, b) => a.far - b.far).slice(0, MOST).map(({ h }) => h);
    for (const { root, pieces } of here) { root.updateWorldMatrix(true, false); for (const p of PIECES) pieces[p].updateWorldMatrix(false, false); }
    const { all, glass, white, dark } = this.lists; all.fill(here); glass.fill([...here].reverse()); white.fill(here.filter((h) => h.color !== PALE)); dark.fill(here.filter((h) => h.color === PALE));
  }
}
