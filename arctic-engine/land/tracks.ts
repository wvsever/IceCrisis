/**
 * The tracks of skis, runners and belts in the snow, kept for as long as the game wants in two pictures: red is how deep it is pressed, green how high it is thrown up. One is fine
 * (about 4 cm a point) and holds only the pieces of land along the trail, see track-tiles.ts; the other holds all land with smaller and smaller
 * copies, for tracks far away. New tracks are drawn on top, where the larger value counts, so joints and repeats never show. A picture in which nothing moves draws nothing.
 */
import { CustomBlending, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute, BufferAttribute, Color, LinearFilter, LinearMipmapLinearFilter, MaxEquation, Mesh, NearestFilter, OneFactor, OrthographicCamera, RenderTarget, RGBAFormat, RGFormat, Scene, type Texture } from 'three';
import { NodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';
import { abs, attribute, dot, exp, float, floor, Fn, fract, int, ivec2, length, max, mix, positionGeometry, select, smoothstep, texture, textureLoad, varying, vec2, vec4 } from 'three/tsl';
import { clouds } from '../tsl/clouds.ts';
import { GUTTER, layTiles, TILE, touched, type Tiles } from './track-tiles.ts';

type Vec2 = Node<'vec2'>; type Vec4 = Node<'vec4'>;
/** Metres that a full value stands for. */
export const DEEPEST = 0.16;
/** Metres between the points of the picture of all land. */
const FAR_POINT = 0.125;
/** Numbers for each piece of a track: its box; from where to where; half width, depth, height of the edge and kind; way along the track, how much it slides (above zero to the right), ice; where the box lies in the picture (offset). */
const FIELDS = 20, ROOM = 2048, MOST = 300_000;

/** Pieces of track that wait to be drawn. */
class Batch {
  private data = new Float32Array(FIELDS * 256); private count = 0; private drawn = false;
  private readonly buffer = new InstancedInterleavedBuffer(new Float32Array(FIELDS * ROOM), FIELDS); private readonly shape = new InstancedBufferGeometry(); private readonly scene = new Scene(); private readonly camera = new OrthographicCamera();
  readonly target: RenderTarget;
  constructor(target: RenderTarget, fine: boolean, farPoint: number) {
    this.target = target; this.buffer.setUsage(DynamicDrawUsage);
    this.shape.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3)); this.shape.setIndex([0, 1, 2, 2, 1, 3]);
    ['box', 'run', 'form', 'more', 'spot'].forEach((name, n) => this.shape.setAttribute(name, new InterleavedBufferAttribute(this.buffer, 4, n * 4)));
    const mesh = new Mesh(this.shape, stamp(target.width, target.height, fine, farPoint)); mesh.frustumCulled = false; mesh.onBeforeRender = () => { this.drawn = true; }; this.scene.add(mesh);
  }
  get waits() { return this.count; }
  add(...fields: number[]) {
    if (this.count >= MOST) return;
    if ((this.count + 1) * FIELDS > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; }
    this.data.set(fields, this.count++ * FIELDS);
  }
  clear() { this.count = 0; }
  draw(renderer: WebGPURenderer) {
    renderer.setRenderTarget(this.target);
    for (let from = 0; from < this.count; from += ROOM) {
      const n = Math.min(ROOM, this.count - from); (this.buffer.array as Float32Array).set(this.data.subarray(from * FIELDS, (from + n) * FIELDS)); this.buffer.needsUpdate = true; this.shape.instanceCount = n;
      // Checks play a race without drawing it. The tracks then wait until something is really drawn.
      this.drawn = false; renderer.render(this.scene, this.camera); if (!this.drawn) return;
    }
    this.count = 0;
  }
}

/** Draws one piece of a track: everything within reach of the line between two places. */
function stamp(width: number, height: number, fine: boolean, farPoint: number) {
  const m = new NodeMaterial(); m.name = fine ? 'Tracks' : 'Tracks from afar'; m.fog = m.lights = m.depthTest = m.depthWrite = false; m.side = DoubleSide; m.transparent = true;
  m.blending = CustomBlending; m.blendEquation = m.blendEquationAlpha = MaxEquation; m.blendSrc = m.blendDst = m.blendSrcAlpha = m.blendDstAlpha = OneFactor;
  const get = (name: string) => attribute<'vec4'>(name, 'vec4') as unknown as Vec4, box = get('box'), at = mix(box.xy, box.zw, positionGeometry.xy) as unknown as Vec2, spot = get('spot');
  // Counted from the top in the picture.
  const place = at.mul(spot.z).add(spot.xy).div(vec2(width, height)); m.vertexNode = vec4(place.x.mul(2).sub(1), float(1).sub(place.y.mul(2)), 0, 1);
  const here = varying(at), run = varying(get('run')), form = varying(get('form')), more = varying(get('more'));
  m.fragmentNode = Fn(() => {
    const way = run.zw.sub(run.xy).toVar(), long = max(length(way), 1e-4).toVar(), dir = way.div(long).toVar(), from = here.sub(run.xy).toVar(), on = dot(from, dir).toVar(), off = dot(from, vec2(dir.y.negate(), dir.x)).toVar();
    const past = on.sub(on.clamp(0, long)), d = length(vec2(past, off)).toVar(), half = form.x, belt = form.w, skid = abs(more.y).toVar(), ice = more.z, along = more.x.add(on).toVar();
    const rough = texture(clouds(), here.mul(0.9)).toVar(), grain = texture(clouds(), here.mul(3.1).add(0.37)).z.toVar();
    // Loose snow falls in from the sides, so the edge is not a straight cut.
    const edge = d.add(rough.z.sub(0.5).mul(0.1).mul(smoothstep(0.03, 0.09, form.y)).add(grain.sub(0.5).mul(0.05))).toVar(), soft = fine ? float(0.022) : float(farPoint * 0.5);
    const cut = smoothstep(half.sub(soft), half.add(soft).add(form.y.mul(0.35)), edge).oneMinus().toVar();
    // Lugs: bars in a flat V that press deeper than the belt between them. A belt that slides wipes them out into streaks.
    const step = fract(along.add(abs(off).mul(0.4)).div(0.2)), lug = smoothstep(0.06, 0.24, step).mul(smoothstep(0.46, 0.66, step).oneMinus()).toVar(), streak = texture(clouds(), vec2(on.mul(0.25).add(more.x.mul(0.25)), off.mul(4))).z;
    const floorOf = fine ? mix(lug.mul(0.5).add(0.5), streak.mul(0.6).add(0.55), smoothstep(0.12, 0.4, skid)) : float(0.74);
    // The runner under a ski leaves a deeper line in the middle.
    const keel = fine ? exp(off.div(0.028).pow(2).negate()).mul(0.35).add(0.7) : float(0.8);
    const deep = cut.mul(form.y).mul(mix(keel, floorOf, belt)).toVar();
    // What was pushed aside lies in lumps along the edge, most of it on the side to which it slid.
    const out = select(more.y.greaterThan(0), off, off.negate()), wide = form.z.mul(1.6).add(0.045).add(skid.mul(0.12)).toVar(), ring = d.sub(half).sub(wide.mul(0.75)).div(wide), lean = mix(float(1), smoothstep(-0.05, 0.12, out).mul(1.7).add(0.12), smoothstep(0.04, 0.2, skid));
    const high = exp(ring.mul(ring).mul(-1.6)).mul(form.z).mul(lean).mul(rough.z.mul(1.5).add(grain.mul(0.9)).sub(0.25)).mul(smoothstep(half.mul(0.6), half.add(0.02), d)).max(0);
    // On ice steel and studs only scratch: red then says how white.
    const line = exp(off.div(fine ? 0.026 : 0.07).pow(2).negate()).mul(fine ? 1 : 0.45), tooth = fract(along.div(0.13)).sub(0.5).abs(), row = fract(off.div(0.13)).sub(0.5).abs(), dots = fine ? smoothstep(0.34, 0.2, tooth).mul(smoothstep(0.28, 0.12, row)).mul(0.75) : float(0.2);
    const scraped = smoothstep(0.5, 0.64, streak.mul(0.7).add(grain.mul(0.35))).mul(smoothstep(0.1, 0.45, skid)).mul(fine ? 0.5 : 0.3), scratch = mix(line, dots, belt).max(scraped).mul(cut).mul(form.y.mul(30).min(1)).mul(smoothstep(0.22, 0.4, rough.z));
    return vec4(mix(deep.div(DEEPEST), scratch, ice), high.div(DEEPEST).mul(ice.oneMinus()), 0, 1);
  })();
  return m;
}

/** Something that touches the snow, in the world. A ski and the runner of a sledge leave a groove, a belt the marks of its lugs. */
export interface Contact { kind: 'ski' | 'track'; x: number; y: number; z: number; /** Half its width in metres. */ half: number; /** How hard it presses, 0 in the air to 1. */ press: number }
/** The land that tracks can lie on. */
export interface Ground {
  /** Its corner in the world and its size, in metres. */ readonly area: { readonly x: number; readonly z: number; readonly w: number; readonly h: number };
  /** Whether a place, in metres from that corner, needs the fine picture. Asked for the points of a grid with `step` metres between them. */ readonly step: number; fine(x: number, z: number): boolean;
  /** How loose the snow is at a place in the world, 0 to 1, and how much of it is bare ice. */ at(x: number, z: number): { loose: number; ice: number };
  /** Metres between the points of the picture of all land, if not an eighth. */ readonly farPoint?: number;
}
interface Foot { x: number; z: number; on: boolean; way: number }
export class Tracks {
  readonly tiles: Tiles;
  private readonly near: Batch; private readonly far: Batch; private readonly index: DataTexture; private readonly ground: Ground;
  private readonly feet = new Map<number, Foot>(); private fresh = true; private since = 0;
  /** Metres between the points of the picture of all land. */ readonly farPoint: number;
  constructor(ground: Ground) {
    this.ground = ground; this.farPoint = ground.farPoint ?? FAR_POINT; const { area, step } = ground, cols = Math.ceil(area.w / TILE), rows = Math.ceil(area.h / TILE), wanted = new Uint8Array(cols * rows);
    for (let z = 0; z <= area.h; z += step) for (let x = 0; x <= area.w; x += step) if (ground.fine(x, z)) for (const a of [-step, step]) for (const b of [-step, step]) { const i = Math.floor((x + a) / TILE), j = Math.floor((z + b) / TILE); if (i >= 0 && j >= 0 && i < cols && j < rows) wanted[j * cols + i] = 1; }
    const t = this.tiles = layTiles(cols, rows, (i, j) => wanted[j * cols + i] === 1), data = new Float32Array(cols * rows * 4);
    t.slots.forEach((slot, n) => { if (slot >= 0) data.set([slot % t.across, Math.floor(slot / t.across), 1, 0], n * 4); });
    this.index = new DataTexture(data, cols, rows, RGBAFormat, FloatType); this.index.minFilter = this.index.magFilter = NearestFilter; this.index.needsUpdate = true;
    const target = (w: number, h: number, small: boolean) => { const r = new RenderTarget(w, h, { format: RGFormat, depthBuffer: false, generateMipmaps: small, magFilter: LinearFilter, minFilter: small ? LinearMipmapLinearFilter : LinearFilter }); r.texture.name = small ? 'Tracks from afar' : 'Tracks'; if (small) r.texture.anisotropy = 8; return r; };
    this.near = new Batch(target(t.width, t.height, false), true, this.farPoint); this.far = new Batch(target(Math.round(area.w / this.farPoint), Math.round(area.h / this.farPoint), true), false, this.farPoint);
  }
  /** All land, with smaller copies. */
  get wide(): Texture { return this.far.target.texture; }

  /** Finds the piece of the fine picture for a place given in metres from the corner of the land: where that place lies in it, and in z whether there is one. */
  readonly find = (p: Vec2) => {
    const { cols, rows, points, width, height } = this.tiles, at = p.div(TILE).toVar(), cell = floor(at).toVar(), slot = textureLoad(this.index, ivec2(int(cell.x.clamp(0, cols - 1)), int(cell.y.clamp(0, rows - 1)))).toVar(), size = points + 2 * GUTTER;
    return vec4(slot.xy.mul(size).add(GUTTER).add(at.sub(cell).mul(points)).div(vec2(width, height)), slot.z, 0) as unknown as Vec4;
  };
  /** Metres between two points of the fine picture, and the size of one in it. */
  get point() { const { points, width, height } = this.tiles; return { metres: TILE / points, u: 1 / width, v: 1 / height }; }
  /** What lies at a place that `find` gave. */
  readonly read = (at: Vec2) => texture(this.near.target.texture, at).level(float(0)) as unknown as Vec4;

  press(id: number, contacts: readonly Contact[], speed: number, slip: number) {
    contacts.forEach((c, n) => {
      const key = id * 8 + n; let f = this.feet.get(key); if (!f) this.feet.set(key, f = { x: c.x, z: c.z, on: false, way: 0 });
      if (c.press <= 0.02) { f.on = false; return; }
      const far = Math.hypot(c.x - f.x, c.z - f.z);
      if (!f.on || far > 3) { f.x = c.x; f.z = c.z; f.on = true; return; }
      if (far < 0.1) return;
      this.draw(c, f, far, speed > 1.5 ? Math.max(-1, Math.min(1, slip / speed)) : 0); f.way = (f.way + far) % 1000; f.x = c.x; f.z = c.z;
    });
  }
  private draw(c: Contact, f: Foot, far: number, slide: number) {
    const { loose, ice } = this.ground.at(c.x, c.z), { area } = this.ground, belt = c.kind === 'track' ? 1 : 0, skid = Math.abs(slide), firm = Math.min(1, 0.45 + c.press * 0.55);
    // Seen from the way it goes, something long that slides is as wide as it is long.
    const half = c.half * (1 - skid * 0.3) + skid * (belt ? 0.62 : 0.4), deep = (belt ? 0.045 + 0.07 * loose : 0.034 + 0.055 * loose) * firm * (1 - 0.2 * skid), high = (belt ? 0.02 + 0.045 * loose : 0.014 + 0.036 * loose) * firm * (1 + 1.3 * skid);
    const reach = half + (high * 1.6 + 0.045 + skid * 0.12) * 2.4 + 0.05, ax = f.x - area.x, az = f.z - area.z, bx = c.x - area.x, bz = c.z - area.z, x0 = Math.min(ax, bx) - reach, z0 = Math.min(az, bz) - reach, x1 = Math.max(ax, bx) + reach, z1 = Math.max(az, bz) + reach, { points } = this.tiles, scale = points / TILE;
    const common = [ax, az, bx, bz, half, deep, high, belt, f.way, slide, ice, far] as const;
    touched(this.tiles, x0, z0, x1, z1, (i, j, a, b, d, e, place) => this.near.add(a, b, d, e, ...common, place[0] - i * points, place[1] - j * points, scale, 0));
    this.far.add(x0, z0, x1, z1, ...common, 0, 0, 1 / this.farPoint, 0);
  }
  clear() { this.feet.clear(); this.near.clear(); this.far.clear(); this.fresh = true; }

  render(renderer: WebGPURenderer) {
    this.since++; const far = this.far.waits > 0 && (this.since > 3 || this.far.waits > 400); if (!this.fresh && !this.near.waits && !far) return;
    const before = renderer.getRenderTarget(), auto = renderer.autoClear, alpha = renderer.getClearAlpha(); renderer.getClearColor(ink as never); renderer.autoClear = false;
    if (this.fresh) { this.fresh = false; renderer.setClearColor(0, 0); for (const b of [this.near, this.far]) { renderer.setRenderTarget(b.target); renderer.clear(); } renderer.setClearColor(ink, alpha); }
    if (this.near.waits) this.near.draw(renderer);
    // Nobody sees far away whether a track is a few pictures late, and its smaller copies are made each time.
    if (far) { this.since = 0; this.far.draw(renderer); }
    renderer.setRenderTarget(before); renderer.autoClear = auto;
  }
}
const ink = new Color();
