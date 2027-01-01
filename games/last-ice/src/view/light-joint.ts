import { BackSide, Box3, BufferAttribute, BufferGeometry, Frustum, InstancedMesh, Matrix3, Matrix4, Mesh, MeshBasicMaterial, Object3D, SkinnedMesh, Sphere, Vector3, type Camera, type InstancedBufferGeometry, type Material, type Scene } from 'three';
import type { NodeMaterial, WebGPURenderer } from 'three/webgpu';
import { coarsen, type Coarse } from './light-coarse';
import { farShapes } from './light-far';
import { marksOf, OFF, type Job, type Shape } from './light-simpler';
import type { N } from './tsl';

/** A piece of a thing that is drawn or left out as a whole: some of its triangles, or one of its copies. */
export interface Piece { start: number; count: number; first: number; many: number; ball: Sphere; box: Box3; /** Simpler shapes for far away, the finest first. */ ways?: Coarse[]; /** Of copies: half the size of the largest of them in metres. */ large?: number; until?: number[] }
/** What is in view of a thing: which of its pieces, and how large a metre is there. `until`: for each camera of a picture, the picture up to which walls are not asked again. */
interface InView { look: number; any: boolean; metres: number; which: number[]; away: number[]; until: number[] }
/** One thing in a joint. `at`: its place in the world, or in the group it moves with. */
interface Part { mesh: Mesh; ball: Sphere; at: Matrix4; material: Material; pieces: Piece[]; gone: boolean; moves: boolean; /** The same for all joints that it is in. */ view: InView }
/** What a picture leaves out. */
export interface Seen {
  /** The number of this view, for everything that is drawn with the same camera while nothing moves or is hidden: what is in view is then found only once. */ look?: number;
  /** Which camera of the picture this is, and which picture. */ slot?: number; turn?: number;
  /** How many metres half the height of the picture is at the near side of a ball; 0 from inside it. */ metres(ball: Sphere): number;
  /** Half the size of what is left out as too small, and how far a shape may be off: parts of half the height of the picture. */ least: number; fine: number;
  only?(mesh: Mesh): boolean; /** Whether walls leave something of it in sight. */ sees?(o: Mesh | Piece): boolean;
}

/** Layer of everything solid, from which hollows and soft edges are worked out and which goes first as depth alone. */
export const SOLID = 1;
/** Triangles in one piece at most. */
const PIECE = 2000, /** One stretch is quicker than two: a piece keeps the finer shape of the one before it, and pieces out of view between two others are drawn as well, if that is no more points than this. */ SAME = 3000, /** What has fewer points than this gets no simpler shapes. */ FEW = 300;
/** Opaque, and nothing but its own shape says where it is. */
export const plainSolid = (m: Material) => !m.transparent && m.depthWrite && m.alphaTest === 0 && !(m as NodeMaterial).fragmentNode && !(m as NodeMaterial).vertexNode;

const view = new Frustum(), both = new Matrix4(), v = new Vector3(), turn = new Matrix3(), whole = new Sphere(), ONE = new Matrix4();
const same = ({ elements: a }: Matrix4, { elements: b }: Matrix4) => { for (let k = 0; k < 16; k++) if (a[k] !== b[k]) return false; return true; };
const visible = (o: Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

/** The view that was worked out last: what is in view is only known for that one. */
let latest = 0, asked = 0;
/** Whether walls leave something in sight. What was in sight a moment ago is not asked again for a few pictures: that takes long, and at worst a little too much is drawn. */
function inSight(seen: Seen | undefined, mark: { until?: number[] }, o: Mesh | Piece): boolean {
  if (!seen?.sees) return true; const { slot, turn = 0 } = seen; if (slot === undefined) return seen.sees(o);
  const until = mark.until ??= []; if (until[slot]! > turn) return true; if (!seen.sees(o)) return false; until[slot] = turn + 3 + (asked++ & 3); return true;
}

/** Many things drawn with one call of the renderer. What cannot be seen of them is still left out. */
export class Joint {
  /** What is drawn next: start, count, first copy and number of copies of each stretch. What lies one after the other is one stretch. */
  readonly list: number[] = []; size = 0; private picked = false;
  /** `moves`: all parts move as one, with the group that the mesh is in. */
  constructor(readonly mesh: Mesh, private readonly parts: readonly Part[], readonly moves = false) {
    (mesh as N).joint = this; mesh.frustumCulled = moves; mesh.matrixAutoUpdate = false; if (moves) mesh.geometry.computeBoundingSphere(); else mesh.castShadow = false;
    // Drawn by someone who does not choose, such as the camera in the middle of a room: all that is there and in view.
    mesh.onBeforeRender = (_r, _s, camera) => { if (!this.picked) this.pick(camera); this.picked = false; };
  }
  private look = 0; private kept: Part[] = [];
  /** What is in view, and how large a metre is there. */
  private near(camera: Camera, seen: Seen | undefined, all: boolean): Part[] {
    const look = seen?.look ?? 0; if (look && look === this.look && look === latest) return this.kept;
    const { moves, kept } = this, whole = all || moves; kept.length = 0; this.look = latest = look;
    if (!whole) view.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    for (const part of this.parts) {
      if (part.gone) continue; const v = part.view; if (look && v.look === look) { if (v.any) kept.push(part); continue; }
      v.look = look; v.any = (whole || view.intersectsSphere(part.ball) && inSight(seen, v, part.mesh)) && visible(part.mesh); if (!v.any) continue;
      const { pieces } = part, { which, away } = v, few = pieces.length > 1 && !whole; which.length = away.length = 0; v.metres = seen && !moves ? seen.metres(part.ball) : 0;
      for (let n = 0; n < pieces.length; n++) { const q = pieces[n]!; if (few && !(view.intersectsSphere(q.ball) && inSight(seen, q, q))) continue; which.push(n); away.push((q.many || q.ways && !moves) && seen ? seen.metres(q.ball) : 0); }
      kept.push(part);
    }
    return kept;
  }
  /** Chooses what is drawn next. `all`: also what is out of view. False if there is nothing. */
  pick(camera: Camera, seen?: Seen, all = false): boolean {
    const { list, mesh, moves } = this, { least = 0, fine = 0 } = all ? {} : seen ?? {}; this.size = 0; this.picked = true; let end = -1, copy = -1;
    if (moves && seen) { whole.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld); if (whole.radius < least * seen.metres(whole) || seen.only && !seen.only(mesh) || !all && seen.sees && !seen.sees(mesh)) return this.picked = false; }
    for (const part of this.near(camera, seen, all)) {
      const { pieces, view: { metres, which, away } } = part; if (part.gone || !moves && (part.ball.radius < least * metres || seen?.only && !seen.only(part.mesh))) continue;
      // Depth alone and the picture have to come to the same shapes, so this may only look at pieces of the same part.
      for (let n = 0, last = -2; n < which.length; n++) {
        const q = pieces[which[n]!]!, k = this.size * 4;
        let { start, count } = q; const before = last; if (q.ways) { let to = -1; for (const w of q.ways) { if (w.off > fine * away[n]!) break; to++; } const w = last > -2 && last < to && (last < 0 ? q : q.ways[last]!); if (w && w.start >= end && w.start - end <= SAME && w.count - q.ways[to]!.count < SAME) to = last; if (to >= 0) ({ start, count } = q.ways[to]!); last = to; } else last = -1;
        if (q.many === 0) { if (end === start || last === before && start > end && start - end <= SAME) list[k - 3]! += start + count - end; else { list[k] = start; list[k + 1] = count; list[k + 2] = 0; list[k + 3] = 1; this.size++; } end = start + count; continue; }
        if (q.large! < least * away[n]!) continue;
        if (copy === q.first && list[k - 4] === start) list[k - 1]! += q.many; else { list[k] = start; list[k + 1] = count; list[k + 2] = q.first; list[k + 3] = q.many; this.size++; } copy = q.first + q.many;
      }
    }
    return this.picked = this.size > 0;
  }
}
export const jointOf = (o: Object3D): Joint | undefined => (o as N).joint;
/** Is drawn by a joint: in the picture, or as depth alone. */
export const inPicture = (o: Object3D): boolean => (o as N).inPicture === true, inDepth = (o: Object3D): boolean => (o as N).inDepth === true;

const taught = new WeakSet<object>();
/** Teaches the renderer to draw only the chosen parts of a joint. three.js has this for BatchedMesh alone, whose shaders look up the place of every part. */
function teach(renderer: WebGPURenderer) {
  const backend = renderer.backend as N; if (taught.has(backend)) return; taught.add(backend); const draw = backend.draw;
  backend.draw = function (one: N, info: N) {
    const joint: Joint | undefined = one.object.joint; if (!joint) return draw.call(this, one, info);
    const { list, size } = joint; if (!size) return;
    const pass = this.isWebGPUBackend && this.get(one.context).currentPass;
    if (!pass) { for (let n = 0; n < size; n++) { one.drawRange = { start: list[n * 4]!, count: list[n * 4 + 1]! }; draw.call(this, one, info); } return; }
    pass.drawIndexed = () => { delete pass.drawIndexed; for (let n = 0; n < size * 4; n += 4) pass.drawIndexed(list[n + 1], list[n + 3], list[n], 0, list[n + 2]); };
    pass.draw = () => { delete pass.draw; for (let n = 0; n < size * 4; n += 4) pass.draw(list[n + 1], list[n + 3], list[n], list[n + 2]); };
    try { draw.call(this, one, info); } finally { delete pass.drawIndexed; delete pass.draw; }
  };
}

const inView = (): InView => ({ look: 0, any: false, metres: 0, which: [], away: [], until: [] });
/** The triangles of something, sorted so that those of one piece lie together, and the pieces. `spot`: where its points are in the world. `far`: the simpler shapes of each piece. */
interface Cut { order: Uint32Array; pieces: Piece[]; spot: Float32Array; far?: Shape[][]; /** Is drawn by itself in the picture, in its own shape: then its depth has to keep that shape as well. */ alone?: boolean }
/** Divides the triangles in two halves of space until the pieces are small. */
function cut({ geometry }: Mesh, at: Matrix4): Cut {
  const { index, attributes: { position } } = geometry, p = position!, count = index?.count ?? p.count, many = Math.floor(count / 3), mirrored = at.determinant() < 0, corner = new Uint32Array(many * 3), spot = new Float32Array(p.count * 3), middle = new Float32Array(many * 3), order = Uint32Array.from({ length: many }, (_, n) => n), pieces: Piece[] = [], out = new Uint32Array(many * 3);
  for (let k = 0; k < p.count; k++) v.fromBufferAttribute(p, k).applyMatrix4(at).toArray(spot, k * 3);
  for (let t = 0; t < many; t++) for (let c = 0; c < 3; c++) { const k = t * 3 + (mirrored ? [0, 2, 1][c]! : c), i = corner[t * 3 + c] = index ? index.getX(k) : k; for (let a = 0; a < 3; a++) middle[t * 3 + a]! += spot[i * 3 + a]! / 3; }
  const divide = (from: number, to: number) => {
    if (to - from > PIECE) {
      const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], sum = [0, 0, 0]; for (let n = from; n < to; n++) for (let a = 0; a < 3; a++) { const m = middle[order[n]! * 3 + a]!; if (m < low[a]!) low[a] = m; if (m > high[a]!) high[a] = m; sum[a]! += m; }
      const wide = high.map((h, a) => h - low[a]!), axis = wide.indexOf(Math.max(...wide)), half = sum[axis]! / (to - from); let i = from, j = to - 1;
      while (i <= j) { if (middle[order[i]! * 3 + axis]! < half) i++; else { const n = order[i]!; order[i] = order[j]!; order[j--] = n; } }
      if (i > from && i < to) { divide(from, i); divide(i, to); return; }
    }
    const box = new Box3(); for (let n = from; n < to; n++) for (let c = 0; c < 3; c++) { const i = out[n * 3 + c] = corner[order[n]! * 3 + c]!; box.expandByPoint(v.fromArray(spot, i * 3)); }
    pieces.push({ start: from * 3, count: (to - from) * 3, first: 0, many: 0, box, ball: box.getBoundingSphere(new Sphere()) });
  };
  if (many) divide(0, many); return { order: out, pieces, spot };
}
/** Puts shapes into one, in the place where they stand, with only the named kinds of points. */
function bake(parts: Part[], cuts: Cut[], names: readonly string[]): BufferGeometry {
  const all = parts.map((p) => p.mesh.geometry as BufferGeometry), g = new BufferGeometry(), points = all.reduce((n, q) => n + q.attributes.position!.count, 0), index = new Uint32Array(cuts.reduce((n, q) => n + q.order.length, 0));
  for (const name of names) {
    const size = all[0]!.attributes[name]!.itemSize, out = new Float32Array(points * size), way = name === 'normal' || name === 'tangent'; let at = 0;
    parts.forEach(({ at: place }, n) => {
      const from = all[n]!.attributes[name]!, still = same(place, ONE); if (name === 'normal') turn.getNormalMatrix(place); else turn.setFromMatrix4(place);
      for (let k = 0; k < from.count; k++) {
        const to = at + k * size; for (let c = 0; c < size; c++) out[to + c] = from.getComponent(k, c); if (still) continue;
        if (name === 'position') v.fromArray(out, to).applyMatrix4(place).toArray(out, to); else if (way) v.fromArray(out, to).applyMatrix3(turn).normalize().toArray(out, to);
      }
      at += from.count * size;
    });
    g.setAttribute(name, new BufferAttribute(out, size));
  }
  let to = 0, from = 0; parts.forEach((p, n) => {
    const { order, pieces } = cuts[n]!; for (let k = 0; k < order.length; k++) index[to + k] = from + order[k]!;
    p.pieces = pieces.map((q) => ({ ...q, start: q.start + to })); to += order.length; from += all[n]!.attributes.position!.count;
  });
  g.setIndex(new BufferAttribute(index, 1)); return g;
}
/** Puts the simpler shapes behind the shapes themselves. All of one kind lie together, and a piece without one has its next finer one there: so neighbours are one stretch, also across things. */
function further(g: BufferGeometry, parts: Part[], cuts: Cut[]) {
  const own = g.index!.array, kinds = OFF.map((off) => cuts.map(({ order, pieces, far }) => pieces.map((q, n) => far?.[n]?.filter((s) => s.off <= off).at(-1)?.corners ?? order.subarray(q.start, q.start + q.count))));
  const index = new Uint32Array(kinds.flat(2).reduce((n, c) => n + c.length, own.length)); index.set(own); let to = own.length; for (const p of parts) for (const q of p.pieces) q.ways = [];
  kinds.forEach((kind, k) => { let from = 0; kind.forEach((list, n) => { list.forEach((corners, i) => { parts[n]!.pieces[i]!.ways!.push({ start: to, count: corners.length, off: OFF[k]! }); for (let c = 0; c < corners.length; c++) index[to++] = from + corners[c]!; }); from += (parts[n]!.mesh.geometry as BufferGeometry).attributes.position!.count; }); });
  g.setIndex(new BufferAttribute(index, 1));
}

/**
 * Joins things, so that the script has less to do for each picture: everything of one material that stands still into one thing, and once more everything solid into one shape that is only for depth.
 * What moves as one, such as a crane, gets such a shape too. Nobody has to say what stands still: what moves after all is taken out of its joint at that moment.
 */
export class Joints {
  /** What stands still: shapes for depth alone, and many copies of one thing. Shadows are drawn from these. */
  readonly solid: Joint[] = [];
  private readonly begin = new Map<Mesh, Matrix4>(); private parts: Part[] = []; private done = false; private readonly alone = new Set<Mesh>();
  /** Is over when everything has its simpler shapes. */
  ready: Promise<void> = Promise.resolve(); private over = false;
  /** The level is gone. */
  dispose() { this.over = true; }
  /** Takes note of where everything is, to know what has moved by the first picture. */
  constructor(private readonly renderer: WebGPURenderer, private readonly scene: Scene) { scene.updateMatrixWorld(); scene.traverse((o) => { if (this.fits(o)) this.begin.set(o, o.matrixWorld.clone()); }); }
  private fits(o: Object3D): o is Mesh {
    if (!(o instanceof Mesh) || o instanceof SkinnedMesh || Array.isArray(o.material) || (o.geometry as InstancedBufferGeometry).isInstancedBufferGeometry || Object.keys(o.geometry.morphAttributes).length || o.onBeforeRender !== Object3D.prototype.onBeforeRender || !o.frustumCulled || o.userData.alive) return false;
    const m = o.material as Material & { positionNode?: unknown }, { attributes, drawRange } = o.geometry as BufferGeometry;
    return plainSolid(m) && m.side !== BackSide && m.colorWrite && !m.positionNode && !!attributes.normal && drawRange.count === Infinity;
  }
  /** Once for each picture, when everything has its place. True if there are new shapes that throw shadows. */
  update(): boolean {
    const loose = new Set<Mesh>();
    if (!this.done) { this.done = true; this.join(loose); }
    for (const p of this.parts) if (!same(p.at, p.moves ? p.mesh.matrix : p.mesh.matrixWorld) || p.mesh.material !== p.material || p.material.transparent) { if (p.moves) this.alone.add(p.mesh); loose.add(p.mesh); }
    if (!loose.size) return false;
    for (const p of this.parts) if (loose.has(p.mesh)) { p.gone = true; free(p.mesh); } this.parts = this.parts.filter((p) => !p.gone);
    return this.gather(loose);
  }
  private add(mesh: Mesh, parts: Part[], name: string, to: Object3D = this.scene) { mesh.name = name; this.parts.push(...parts); const j = new Joint(mesh, parts, to !== this.scene); to.add(mesh); mesh.updateMatrixWorld(true); return j; }
  /** One shape for the depth of what moves together. */
  private gather(loose: Set<Mesh>): boolean {
    const groups = new Map<Object3D, Map<string, Part[]>>(); let any = false;
    for (const mesh of loose) {
      const { parent } = mesh, material = mesh.material as Material; if (!parent || parent === this.scene || this.alone.has(mesh) || (mesh as InstancedMesh).isInstancedMesh || !plainSolid(material)) continue;
      let kinds = groups.get(parent); if (!kinds) groups.set(parent, kinds = new Map()); const key = `${material.side} ${material.shadowSide ?? -1} ${mesh.castShadow}`, p: Part = { mesh, ball: new Sphere(), at: mesh.matrix.clone(), material, pieces: [], gone: false, moves: true, view: inView() }, list = kinds.get(key); if (list) list.push(p); else kinds.set(key, [p]);
    }
    for (const [parent, kinds] of groups) for (const parts of kinds.values()) if (parts.length > 1) { const mesh = this.depth(parts, parts.map((p) => cut(p.mesh, p.at))); mesh.castShadow = parts[0]!.mesh.castShadow; this.add(mesh, parts, 'joint for depth, moving', parent); any = true; }
    return any;
  }
  private depth(parts: Part[], cuts: Cut[]): Mesh {
    const { side, shadowSide } = parts[0]!.material, mesh = new Mesh(bake(parts, cuts, ['position', 'normal']), new MeshBasicMaterial({ side, shadowSide })); mesh.layers.set(SOLID);
    for (const p of parts) { (p.mesh as N).inDepth = true; p.mesh.layers.disable(SOLID); } return mesh;
  }
  /** Lets the simpler shapes be made, and puts them everywhere at once: depth alone and the picture have to have the same. */
  private async simplify(cuts: Map<Mesh, Cut>, joined: [BufferGeometry, Part[]][]) {
    const list = [...cuts].filter(([, c]) => c.order.length >= FEW && !c.alone), made = await farShapes(list.map(([mesh, { order, pieces, spot }]): Job => ({ marks: marksOf(mesh.geometry), spots: spot, corners: order, pieces: pieces.map((q) => [q.start, q.count]) })), () => this.over); if (this.over) return;
    list.forEach(([, c], n) => { c.far = made[n]; }); for (const [g, parts] of joined) further(g, parts, parts.map((p) => cuts.get(p.mesh)!));
  }
  private join(loose: Set<Mesh>) {
    const colours = new Map<string, Part[]>(), depths = new Map<string, Part[]>(), copies = new Map<string, Part[]>(), cuts = new Map<Mesh, Cut>(), put = (to: Map<string, Part[]>, key: string, p: Part) => { const list = to.get(key); if (list) list.push(p); else to.set(key, [p]); };
    for (const [mesh, at] of this.begin) {
      if (!mesh.parent) continue; if (!same(at, mesh.matrixWorld)) { loose.add(mesh); continue; }
      const { geometry, receiveShadow, renderOrder } = mesh, material = mesh.material as Material & { fixed?: boolean; still?: boolean }, many = mesh as InstancedMesh, still = same(at, ONE), ball = new Sphere();
      if (many.isInstancedMesh) { if (!many.boundingSphere) many.computeBoundingSphere(); ball.copy(many.boundingSphere!); } else { if (!geometry.boundingSphere) geometry.computeBoundingSphere(); ball.copy(geometry.boundingSphere!); } ball.applyMatrix4(at);
      const shared = inView(), part = (): Part => ({ mesh, ball, at, material, pieces: [], gone: false, moves: false, view: shared }), looks = `${material.uuid} ${receiveShadow} ${renderOrder}`, names = Object.keys(geometry.attributes).sort();
      if (many.isInstancedMesh) { if (still && !many.instanceColor && !many.morphTexture && (this.renderer.backend as N).isWebGPUBackend) put(copies, `${looks} ${geometry.uuid}`, part()); continue; }
      const own = cut(mesh, at); cuts.set(mesh, own);
      // The marks of some things are fixed to their own shape: those have to stay in the space that they were made in.
      if (still || !material.fixed && material.still !== false && !geometry.attributes.skin) put(colours, `${looks} ${names.map((n) => `${n}${geometry.attributes[n]!.itemSize}`).join()}`, part());
      else own.alone = true;
      put(depths, `${material.side} ${material.shadowSide ?? -1}`, part());
    }
    const cutsOf = (parts: Part[]) => parts.map((p) => cuts.get(p.mesh)!);
    const joined: [BufferGeometry, Part[]][] = [], note = (mesh: Mesh, parts: Part[]) => { joined.push([mesh.geometry, parts]); return mesh; };
    // Also what is alone, if it gets simpler shapes: its depth has them too.
    for (const parts of colours.values()) if (parts.length > 1 || cutsOf(parts)[0]!.order.length >= FEW) { const { mesh: one, material } = parts[0]!, mesh = new Mesh(bake(parts, cutsOf(parts), Object.keys(one.geometry.attributes)), material); mesh.receiveShadow = one.receiveShadow; mesh.renderOrder = one.renderOrder; this.add(note(mesh, parts), parts, 'joint'); for (const p of parts) { (p.mesh as N).inPicture = true; p.mesh.layers.disable(0); } }
    for (const parts of depths.values()) this.solid.push(this.add(note(this.depth(parts, cutsOf(parts)), parts), parts, 'joint for depth'));
    this.ready = this.simplify(cuts, joined);
    for (const parts of copies.values()) {
      const size = (m: Matrix4) => new Vector3().setFromMatrixScale(m), usual = new Vector3(); for (const { mesh } of parts) for (let k = 0; k < (mesh as InstancedMesh).count; k++) { (mesh as InstancedMesh).getMatrixAt(k, both); usual.max(size(both)); }
      const { mesh: one, material } = parts[0]!, count = one.geometry.index?.count ?? one.geometry.attributes.position!.count, {  geometry, ways } = count > 200 ? coarsen(one.geometry, usual) : { geometry: one.geometry, ways: [] }, mesh = new InstancedMesh(geometry, material, parts.reduce((n, p) => n + (p.mesh as InstancedMesh).count, 0)); let first = 0;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      for (const p of parts) {
        const m = p.mesh as InstancedMesh; mesh.instanceMatrix.array.set(m.instanceMatrix.array.subarray(0, m.count * 16), first * 16);
        // Large shapes are left out one by one, small ones only together: all of them, or the groups that their maker put one after the other.
        const runs = m.userData.runs as number[] | undefined; let some = count > PIECE ? 1 : m.count; for (let n = 0, r = 0; n < m.count; n += some) {
          if (runs && count <= PIECE) some = runs[r++]!;
          const box = new Box3(), far = new Box3(); let large = 0, more = 0; for (let k = n; k < n + some; k++) { m.getMatrixAt(k, both); box.union(far.copy(geometry.boundingBox!).applyMatrix4(both)); large = Math.max(large, both.getMaxScaleOnAxis()); const s = size(both); more = Math.max(more, s.x / usual.x, s.y / usual.y, s.z / usual.z); }
          p.pieces.push({ large: large * (geometry.boundingSphere ?? (geometry.computeBoundingSphere(), geometry.boundingSphere!)).radius, ...(ways.length && { ways: ways.map((w) => ({ ...w, off: w.off * more })) }), start: 0, count, first: first + n, many: some, box, ball: box.getBoundingSphere(new Sphere()) });
        }
        first += m.count; (m as N).inPicture = (m as N).inDepth = true; m.layers.disableAll();
      }
      mesh.receiveShadow = one.receiveShadow; mesh.renderOrder = one.renderOrder; mesh.layers.enable(SOLID); this.solid.push(this.add(mesh, parts, 'joint of copies'));
    }
    this.begin.clear(); teach(this.renderer);
  }
}
/** Lets something be drawn by itself again. */
function free(o: Mesh) { (o as N).inPicture = (o as N).inDepth = false; o.layers.enable(0); o.layers.enable(SOLID); }
