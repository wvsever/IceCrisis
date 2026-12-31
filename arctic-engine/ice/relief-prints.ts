/** Prints that really go into the snow of a floe: a map of slopes and heights for its surface, with depth, a pushed-up wall and scratches of claws. Needs WebGPU. `prints.ts` is the light kind, which lies on top and also runs on WebGL 2. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, Vector4, type Texture } from 'three';
import { StorageTexture, type Node } from 'three/webgpu';
import { float, Fn, If, instanceIndex, int, Loop, max, mix, smoothstep, storageTexture, texture, textureStore, uint, uniform, uniformArray, uvec2, vec2, vec4 } from 'three/tsl';
import type { NativeCompute } from '../gpu/compute/native-compute.ts';

/** One paw in the snow of a floe, in the floe's own directions and metres; `turn` is where the paw points, `born` the game time at which it shows. */
export interface PawMark { floe: number; x: number; z: number; turn: number; left: boolean; hind: boolean; force: number; born: number }

/** Side of the square of a floe that has tracks, in metres: the widest floe that the bear can stand on fits in. */
export const TRACK_SPAN = 6.4;
/** What the texture holds: slope along x and z in red and green, height in blue, scratches in the ice in alpha. Level snow is `FLAT`. */
export const FLAT = 128 / 255, SLOPE_RANGE = 5, HEIGHT_RANGE = 2.6;
/** A height of 1 in the texture is this many metres of loose snow. */
export const TRACK_DEPTH = 0.045;
/** Around a new print everything is worked out again within this distance, from the prints that reach into it: at most so many, the latest ones. */
const REACH = 0.24, TOUCHING = 24;

const texture2D = (map: Texture) => texture(map);

/** Smooth noise at a place: three values from 0 to 1 that have nothing to do with each other. */
const grain = Fn(([at]: [Node<'vec2'>]) => {
  const cell = at.floor().toVar(), t = at.sub(cell).toVar(), s = t.mul(t).mul(t.mul(-2).add(3)).toVar();
  const corner = (x: number, y: number) => {
    const p = cell.add(vec2(x, y)).toVar(), n = p.dot(vec2(127.1, 311.7)).toVar();
    return vec4(n, n.add(74.7), n.add(191.3), 0).sin().mul(43758.5453).fract();
  };
  return mix(mix(corner(0, 0), corner(1, 0), s.x), mix(corner(0, 1), corner(1, 1), s.x), s.y);
});

const bytesOf = (size: number) => Math.ceil((size * size * 4 * 4) / 3 / 4) * 4;

/** The marks of a floe that reach into the square around `mark`, the oldest first, and no more than fit. */
export function touching(marks: readonly PawMark[], mark: PawMark): PawMark[] {
  return marks.filter((m) => Math.abs(m.x - mark.x) < 2 * REACH && Math.abs(m.z - mark.z) < 2 * REACH).slice(-TOUCHING);
}

/**
 * Tracks that stay in the snow for the whole run. Each floe that the bear walks on gets a texture of its relief. The prints of a floe are kept as a
 * short list; whenever one is added, the graphics card works out the small square around it again from that list. So nothing has to be read back,
 * the same prints always give the same picture, and a new renderer can draw them again.
 */
export class ReliefPrints {
  /** One node for each floe. It shows level snow until the bear has been there. */
  readonly maps: ReturnType<typeof texture2D>[];
  /** 1 for a floe with tracks: the others need no look at the texture. */
  readonly trodden;
  /** Texels along the side of the square. */ readonly size: number;
  private readonly compute: NativeCompute;
  private readonly level = new DataTexture(new Uint8Array([128, 128, 128, 0]), 1, 1);
  private readonly textures: (StorageTexture | undefined)[];
  private readonly spare: StorageTexture[] = [];
  private readonly marks: PawMark[][];
  private waiting: PawMark[] = [];
  private readonly target;
  private readonly corner = uniform(new Vector4());
  private readonly spots = Array.from({ length: TOUCHING }, () => new Vector4());
  private readonly sorts = Array.from({ length: TOUCHING }, () => new Vector4());
  private readonly places = uniformArray(this.spots);
  private readonly kinds = uniformArray(this.sorts);
  private readonly blank;

  /** `size`: texels along the side of the square; 512 shows single toes. */
  constructor(compute: NativeCompute, floes: number, size: number) {
    this.compute = compute; this.size = size;
    // The shader is made with this one. With the nearest texel, as a data texture has by default, it would never smooth the real maps that follow.
    this.level.magFilter = LinearFilter;
    this.level.minFilter = LinearMipmapLinearFilter;
    this.level.needsUpdate = true;
    this.maps = Array.from({ length: floes }, () => texture2D(this.level));
    this.trodden = Array.from({ length: floes }, () => uniform(0));
    this.textures = Array.from({ length: floes }, () => undefined);
    this.marks = Array.from({ length: floes }, () => []);
    const first = this.make();
    this.spare.push(first);
    this.target = storageTexture(first);
    const metres = TRACK_SPAN / size, side = 2 * Math.ceil(REACH / metres);
    const cell = uvec2(instanceIndex.mod(uint(side)), instanceIndex.div(uint(side)));
    const stamp = Fn(() => {
      const texel = this.corner.xy.add(vec2(cell)).toVar(), at = texel.add(0.5).mul(metres).sub(TRACK_SPAN / 2).toVar();
      const step = metres * 0.75, h = this.relief(at).toVar();
      const x = this.relief(at.add(vec2(step, 0))).x, z = this.relief(at.add(vec2(0, step))).x;
      const slope = vec2(x, z).sub(h.x).mul(TRACK_DEPTH / step);
      const inside = texel.x.greaterThanEqual(0).and(texel.y.greaterThanEqual(0)).and(texel.x.lessThan(size)).and(texel.y.lessThan(size));
      If(inside, () => {
        textureStore(this.target as never, uvec2(texel), vec4(slope.div(SLOPE_RANGE).add(FLAT), h.x.div(HEIGHT_RANGE).add(FLAT), h.y).clamp(0, 1));
      });
    })().compute(side * side, [64])!;
    this.blank = Fn(() => {
      textureStore(this.target as never, uvec2(instanceIndex.mod(uint(size)), instanceIndex.div(uint(size))), vec4(FLAT, FLAT, FLAT, 0));
    })().compute(size * size, [64])!;
    // Reserved for every floe; the textures themselves are only made for those that the bear reaches.
    compute.registerTsl('snow-tracks', stamp, bytesOf(size) * floes);
    compute.registerTsl('snow-tracks-blank', this.blank, 4);
  }

  private make() {
    const made = new StorageTexture(this.size, this.size);
    made.magFilter = LinearFilter;
    made.minFilter = LinearMipmapLinearFilter;
    made.generateMipmaps = true;
    made.anisotropy = 4;
    return made;
  }

  /** Height of the trodden snow at a place in x, in units of `TRACK_DEPTH`, and in y scratches where there is ice below. */
  private relief(at: Node<'vec2'>) {
    return Fn(() => {
      const height = float(0).toVar(), scratch = float(0).toVar();
      Loop({ start: int(0), end: int(this.corner.z), type: 'int', condition: '<' }, ({ i }) => {
        const place = this.places.element(i) as unknown as Node<'vec4'>, kind = this.kinds.element(i) as unknown as Node<'vec4'>;
        const d = at.sub(place.xy).toVar(), seed = kind.w;
        If(d.dot(d).lessThan(REACH * REACH), () => {
          // Loose snow never breaks along a clean line: the whole outline is bent, its edge is ragged, and crumbs lie around it. Nothing here is finer than two texels: the map could not hold it.
          const bent = grain(at.mul(15).add(seed.mul(11))).toVar(), rough = grain(at.mul(38).add(seed.mul(17))).toVar();
          const forward = d.dot(place.zw).add(rough.y.sub(0.5).mul(0.006)).add(bent.y.sub(0.5).mul(0.026)).toVar();
          const across = d.x.mul(place.w).sub(d.y.mul(place.z)).mul(kind.x).add(rough.x.sub(0.5).mul(0.006)).add(bent.x.sub(0.5).mul(0.022)).toVar();
          const long = mix(0.082, 0.100, kind.y).toVar(), wide = 0.074;
          const r = vec2(across.div(wide), forward.add(kind.y.mul(0.012)).div(long)).length().toVar();
          // The hole that the whole foot leaves, deeper under the pad and the toes.
          const foot = smoothstep(0.66, 1.12, r).oneMinus();
          const pad = smoothstep(0.45, 1.2, vec2(across.div(0.052), forward.add(mix(0.020, 0.034, kind.y)).div(mix(0.036, 0.054, kind.y))).length()).oneMinus();
          const off = across.add(0.062).div(0.031).floor().clamp(0, 3).sub(1.5).toVar();
          const toes = smoothstep(0.3, 1.25, vec2(across.sub(off.mul(0.031)).div(0.0165), forward.sub(long.mul(0.68).sub(off.mul(off).mul(0.008))).div(0.026)).length()).oneMinus();
          const deep = foot.mul(0.62).add(max(pad, toes).mul(0.46)).mul(kind.z);
          // Snow that had to go somewhere: in uneven lumps around the hole, most of it behind.
          const away = r.sub(1.22).toVar(), behind = smoothstep(-1, 0.5, forward.div(long)).oneMinus().toVar();
          const band = away.mul(away).mul(away.lessThan(0).select(float(30), float(9))).negate().exp();
          const wall = band.mul(smoothstep(0.2, 0.8, bent.z)).mul(behind.mul(0.30).add(0.20)).mul(rough.z.mul(0.4).add(0.8));
          const crumbs = smoothstep(0.72, 0.95, rough.z).mul(smoothstep(1.2, 1.5, r)).mul(smoothstep(1.4, 2.2, r.sub(behind.mul(0.35))).oneMinus()).mul(smoothstep(0.45, 0.7, bent.z)).mul(0.16);
          const cover = smoothstep(0.95, 1.22, r).oneMinus();
          height.assign(mix(height, deep.negate(), cover).add(wall.add(crumbs).mul(cover.oneMinus()).mul(kind.z)));
          // Claws only scratch the ice: four short, uneven lines in front of the toes, drawn back as the paw pushes off.
          const line = smoothstep(0.0025, 0.0085, across.sub(off.mul(0.031).mul(forward.mul(1.2).add(1))).abs()).oneMinus();
          const stroke = smoothstep(0.035, 0.06, forward).mul(smoothstep(0.10, 0.135, forward.add(rough.x.mul(0.03))).oneMinus());
          scratch.assign(max(scratch.mul(foot.mul(0.4).oneMinus()), line.mul(stroke).mul(rough.y.mul(0.5).add(0.5)).mul(kind.z.min(1))));
        });
      });
      return vec2(height, scratch);
    })();
  }

  /** A paw has left the snow, or will have at `born`. */
  add(mark: PawMark) {
    if (!this.marks[mark.floe] || ![mark.x, mark.z, mark.turn, mark.force, mark.born].every(Number.isFinite)) throw new RangeError('Invalid paw mark');
    this.waiting.push(mark);
  }

  /** Presses in what shows by now. Call before a picture; without a new print it does nothing. */
  update(time: number) {
    if (!this.waiting.length) return;
    const due = this.waiting.filter((m) => m.born <= time).sort((a, b) => a.born - b.born);
    if (!due.length) return;
    this.waiting = this.waiting.filter((m) => m.born > time);
    for (const mark of due) this.press(mark);
  }

  private press(mark: PawMark) {
    const marks = this.marks[mark.floe]!, { size } = this;
    marks.push(mark);
    let map = this.textures[mark.floe];
    if (!map) {
      map = this.textures[mark.floe] = this.spare.pop() ?? this.make();
      this.target.value = map;
      this.compute.submitTsl('snow-tracks-blank');
      this.maps[mark.floe]!.value = map;
      this.trodden[mark.floe]!.value = 1;
    }
    const near = touching(marks, mark), corner = (v: number) => Math.round(((v + TRACK_SPAN / 2) / TRACK_SPAN) * size) - Math.ceil((REACH / TRACK_SPAN) * size);
    near.forEach((m, i) => {
      this.spots[i]!.set(m.x, m.z, Math.sin(m.turn), Math.cos(m.turn));
      // No two prints are alike.
      this.sorts[i]!.set(m.left ? 1 : -1, m.hind ? 1 : 0, m.force, Math.abs(m.x * 7.31 + m.z * 3.77) % 1);
    });
    this.target.value = map;
    this.corner.value.set(corner(mark.x), corner(mark.z), near.length, 0);
    this.compute.submitTsl('snow-tracks');
  }

  /** Fresh snow for a new run. The textures are kept for it. */
  reset() {
    this.waiting = [];
    this.textures.forEach((map, i) => {
      if (map) this.spare.push(map);
      this.textures[i] = undefined;
      this.maps[i]!.value = this.level;
      this.trodden[i]!.value = 0;
      this.marks[i]!.length = 0;
    });
  }

  /** All prints so far, for a renderer that takes over. */
  snapshot(): PawMark[] { return [...this.marks.flat(), ...this.waiting].map((m) => ({ ...m })); }
  restore(marks: readonly PawMark[]) { this.reset(); this.waiting = marks.map((m) => ({ ...m })); }

  dispose() {
    this.reset();
    for (const map of this.spare) map.dispose();
    this.spare.length = 0;
    this.level.dispose();
  }
}
