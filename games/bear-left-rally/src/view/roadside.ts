/** What stands beside the road, drawn from the list of the rules: poles that mark it, arrows at the sharp bends, the gates, banners that people put up, and ice that the pressure has heaped up. What a car runs over falls. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, ConeGeometry, CylinderGeometry, DoubleSide, FrontSide, Group, InstancedMesh, LOD, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hummockGeometry, hummockMaterial, lump } from '../../../../arctic-engine/ice/hummock.ts';
import { HEAP, type Body } from '../sim/solid.ts';
import type { Stage } from '../sim/stage.ts';

const UP = new Vector3(0, 1, 0), dark = 0x22282b;
function painted(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return new MeshStandardMaterial({ map: t, roughness: 0.72, side: DoubleSide }); }
const words = (text: string, ground: string, ink: string, w = 1024, h = 128) => painted(w, h, (x) => { x.fillStyle = ground; x.fillRect(0, 0, w, h); x.fillStyle = ink; x.font = `800 ${h * 0.66}px "Arial Narrow", "Segoe UI", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h * 0.54, w * 0.92); });

/** Seconds in which something falls over, and how flat it then lies. */
const FALL = 0.45, FLAT = 1.47;
/** The parts of one body: where they are in their lists, and how they stood. */
interface Standing { parts: { of: InstancedMesh; n: number }[] | Mesh[]; was: Matrix4; foot: Vector3 }
export class Roadside {
  readonly root = new Group(); private readonly standing = new Map<number, Standing>(); private falling: { it: Standing; way: Vector3; time: number }[] = []; private fallen: Standing[] = []; private known = 0;
  constructor(stage: Stage) { build(stage, this.root, this.standing); }
  /** `down`: what has fallen in this run, in that order; `way`: where the car goes, one long. */
  update(down: readonly number[], x: number, z: number, seconds: number) {
    if (down.length < this.known) { for (const it of this.fallen) set(it, it.was); this.fallen = []; this.falling = []; this.known = 0; }
    for (; this.known < down.length; this.known++) { const it = this.standing.get(down[this.known]!); if (it) { this.fallen.push(it); this.falling.push({ it, way: new Vector3(z, 0, -x), time: 0 }); } }
    if (!seconds) return;
    this.falling = this.falling.filter((f) => { f.time += seconds; const { foot, was } = f.it, k = Math.min(1, f.time / FALL); set(f.it, TURN.makeTranslation(foot).multiply(OTHER.makeRotationAxis(f.way, FLAT * k * k)).multiply(OTHER.makeTranslation(-foot.x, -foot.y, -foot.z)).multiply(was)); return k < 1; });
  }
}
const TURN = new Matrix4(), OTHER = new Matrix4();
function set({ parts }: Standing, to: Matrix4) { for (const p of parts) if (p instanceof Mesh) { p.matrix.copy(to); p.matrixWorldNeedsUpdate = true; } else { p.of.setMatrixAt(p.n, to); p.of.instanceMatrix.needsUpdate = true; } }

/** A heap of ice from far away: a few lumps in a mound of snow, with the same material. */
function afar(seed: number, r: number): BufferGeometry {
  const parts = [0, 1, 2, 3].map((n) => { const a = seed * 1.7 + n * 1.6, far = r * (n ? 0.5 : 0.1), g = lump(seed * 4 + n + 1, !n); return g.scale(n ? 1.35 : 2.2, n ? 0.85 : 1, 1.25).rotateZ(n ? 0.5 : 1.05).rotateY(a).translate(Math.cos(a) * far, n ? 0.45 : 0.95, Math.sin(a) * far); }).map((g) => (g.index ? g.toNonIndexed() : g));
  const mound = new ConeGeometry(r + 0.3, 0.9, 14, 1, true).translate(0, 0.45, 0).toNonIndexed(), all = [...parts, mound].map((g, n) => { const many = g.attributes.position!.count, pile = new Float32Array(many * 3); for (let k = 0; k < many; k++) pile.set([0.85, n < parts.length ? 0.2 : 1, 1], k * 3); const o = new BufferGeometry(); o.setAttribute('position', g.attributes.position!); o.setAttribute('normal', g.attributes.normal!); o.setAttribute('pile', new BufferAttribute(pile, 3)); return o; });
  return mergeGeometries(all)!;
}

function build({ name, hills, road, ground, solid, start, splits, finish, edge: EDGE, walls }: Stage, root: Group, standing: Map<number, Standing>) {
  const steel = new MeshStandardMaterial({ color: dark, roughness: 0.55, metalness: 0.4 }), of = (kind: Body['kind']) => solid.all.filter((b) => b.kind === kind);
  const show = (g: BufferGeometry, m: Material, at: readonly Matrix4[], who: readonly Body[] = []) => { const o = new InstancedMesh(g, m, at.length); at.forEach((t, n) => o.setMatrixAt(n, t)); o.castShadow = o.receiveShadow = true; o.computeBoundingSphere(); root.add(o); who.forEach((b, n) => { const had = standing.get(b.id); if (had) (had.parts as { of: InstancedMesh; n: number }[]).push({ of: o, n }); else standing.set(b.id, { parts: [{ of: o, n }], was: at[n]!.clone(), foot: new Vector3(b.x, ground.height(b.x, b.z), b.z) }); }); return o; };
  const stand = ({ s, x, z }: Body, lean = 0, face = false) => { const p = road.pointAt(s), turn = new Quaternion().setFromAxisAngle(UP, Math.atan2(p.tx, p.tz) + (face ? Math.PI : 0)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0.6, 0, 0.8), lean)); return new Matrix4().compose(new Vector3(x, ground.height(x, z), z), turn, new Vector3(1, 1, 1)); };

  // Poles, not quite straight: orange on the left and blue on the right, with a white band that shines in the lamps.
  const pole = new CylinderGeometry(0.021, 0.026, 1.9, 7).translate(0, 0.75, 0), band = new CylinderGeometry(0.029, 0.029, 0.16, 7).translate(0, 1.42, 0), poles = of('pole'), leaning = (b: Body) => stand(b, Math.sin((b.n >> 1) * 5.3 + (b.n & 1) * 2) * 0.09);
  for (const [way, colour] of [[0, 0xd8480f], [1, 0x1a6a96]] as const) { const own = poles.filter((b) => (b.n & 1) === way); show(pole, new MeshStandardMaterial({ color: walls ? 0x6b4a2c : colour, roughness: 0.7 }), own.map(leaning), own); }
  if (!walls) show(band, new MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }), poles.map(leaning), poles);

  // Arrows on the outside of sharp bends.
  for (const way of ['left', 'right'] as const) {
    const own = of('arrow').filter((b) => b.way === way), at = own.map((b) => stand(b, 0, true)); if (!own.length) continue;
    const face = painted(256, 256, (x) => { x.fillStyle = '#f4f6f7'; x.fillRect(0, 0, 256, 256); x.strokeStyle = '#d2380f'; x.lineWidth = 46; x.lineJoin = 'miter'; const d = way === 'left' ? -1 : 1; for (const o of [-42, 42]) { x.beginPath(); x.moveTo(128 + o - 34 * d, 30); x.lineTo(128 + o + 34 * d, 128); x.lineTo(128 + o - 34 * d, 226); x.stroke(); } });
    show(new PlaneGeometry(0.86, 0.86).translate(0, 1.5, 0.03), face, at, own); show(mergeGeometries([new BoxGeometry(0.05, 2.1, 0.04).translate(-0.3, 0.85, 0), new BoxGeometry(0.05, 2.1, 0.04).translate(0.3, 0.85, 0), new BoxGeometry(0.9, 0.9, 0.02).translate(0, 1.5, 0)])!, steel, at, own);
  }

  // Heaps of ice: a few shapes, turned and stretched to the size of the rules. They stand a little in the snow. Each is an object of its own, so that those out of sight cost nothing, with a light shape for far away.
  const size = 1.4, ice = hummockMaterial(), tall = (g: BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.max.y; }, shapes = [0, 1, 2, 3].map((n) => [hummockGeometry({ x: 11 + n * 7.3, z: 5 - n * 3.9, r: size }), afar(n, size)] as const);
  for (const b of of('ice')) {
    let low = Infinity; for (let k = 0; k < 8; k++) low = Math.min(low, ground.height(b.x + Math.cos(k * 0.785) * b.r, b.z + Math.sin(k * 0.785) * b.r)); const o = new LOD(), wide = b.r / size;
    shapes[b.n % shapes.length]!.forEach((g, n) => { const m = new Mesh(g, ice); m.castShadow = m.receiveShadow = true; m.scale.set(wide, (HEAP * b.r) / tall(g), wide); o.addLevel(m, n * 75); }); o.position.set(b.x, low - 0.06, b.z); o.rotation.y = b.n * 2.4; root.add(o);
  }

  // Gates over the road.
  const gate = (s: number, text: string, ground2: string, ink: string) => {
    const g = new Group(), half = EDGE + 1.4, high = 4.9, parts: BufferGeometry[] = []; for (const way of [-1, 1]) for (const [x, z] of [[0, -0.22], [0, 0.22], [0.4, 0]] as const) parts.push(new CylinderGeometry(0.035, 0.035, high + 2, 8).translate(way * (half + x), high / 2 - 1, z));
    for (const [y, z] of [[high, -0.22], [high, 0.22], [high - 0.9, 0]] as const) parts.push(new CylinderGeometry(0.03, 0.03, half * 2 + 0.8, 8).rotateZ(Math.PI / 2).translate(0, y, z)); for (let k = 0; k < 14; k++) parts.push(new CylinderGeometry(0.015, 0.015, 0.95, 5).rotateZ(k % 2 ? 0.55 : -0.55).translate(-half + ((k + 0.5) * half * 2) / 14, high - 0.45, 0));
    const frame = new Mesh(mergeGeometries(parts)!, steel); frame.castShadow = true; g.add(frame); const cloth = words(text, ground2, ink); for (const way of [1, -1]) { const b = new Mesh(new PlaneGeometry(half * 2 - 0.4, 1.02), cloth); b.position.set(0, high - 0.42, way * 0.27); b.rotation.y = way > 0 ? 0 : Math.PI; b.castShadow = true; g.add(b); }
    const p = road.pointAt(s); g.position.set(p.x, ground.height(p.x, p.z), p.z); g.rotation.y = Math.atan2(p.tx, p.tz); root.add(g);
  };
  // Twice, because the card of the co-driver hangs before the middle.
  gate(start, 'START               START', '#d2380f', '#ffffff'); splits.forEach((s, n) => gate(s, `SPLIT ${n + 1}`, '#f4f6f7', '#0d3348')); gate(finish, 'FINISH               FINISH', '#0d3348', '#ffffff');

  // Long cloths on the banks near the start and the finish. Printed on both sides, or the words would be mirrored from behind.
  const colours = ['#d2380f', '#0d3348', '#f4f6f7'], names = [name.toUpperCase(), 'BEAR LEFT RALLY', hills ? 'HEIA HEIA!' : 'MIND THE BEARS'];
  for (const b of of('cloth')) { const k = b.n % 4, right = b.side > 0, p = road.pointAt(b.s), words2 = words(names[(k + (right ? 1 : 0)) % 3]!, colours[k % 3]!, k % 3 === 2 ? '#0d3348' : '#ffffff', 768, 144), y = ground.height(b.x, b.z); words2.side = FrontSide;
    const sides = [new PlaneGeometry(5.1, 0.95, 8, 1).translate(0, 0.62, 0), new PlaneGeometry(5.1, 0.95, 8, 1).translate(0, 0.62, 0).rotateY(Math.PI)], m = new Mesh(mergeGeometries(sides)!, words2); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false;
    m.matrix.compose(new Vector3(b.x, y - 0.12, b.z), new Quaternion().setFromAxisAngle(UP, Math.atan2(p.tx, p.tz) + (right ? 1 : -1) * Math.PI / 2), new Vector3(1, 1, 1)); root.add(m); standing.set(b.id, { parts: [m], was: m.matrix.clone(), foot: new Vector3(b.x, y, b.z) }); }
}
