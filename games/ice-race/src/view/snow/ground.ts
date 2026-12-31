import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, Group, HalfFloatType, LinearFilter, Mesh, PlaneGeometry, RedFormat, type Texture, type Vector3 } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { CELL, LAND, type Snow, type SnowCourse } from '../../sim/snow-course.ts';
import { iceMaterial } from '../ice.ts';
import type { Contact } from './racer.ts';

/** The heights of the ground on the graphics card, one point for each point of the grid. The place (x, z) lies at ((x - LAND.x) / CELL + 0.5) / width. */
export function heightsOf({ grid }: Snow): Texture {
  const { data, width, height } = grid, half = new Uint16Array(data.length); for (let n = 0; n < half.length; n++) half[n] = DataUtils.toHalfFloat(data[n]!);
  const map = new DataTexture(half, width, height, RedFormat, HalfFloatType); map.wrapS = map.wrapT = ClampToEdgeWrapping; map.minFilter = map.magFilter = LinearFilter; map.needsUpdate = true; return map;
}

/** The snow on the ground, with the tracks in it. STUB: no tracks yet. */
export class SnowGround {
  readonly root = new Group();
  /** The land as one mesh that never moves, for the shadows and for what is far away. */ readonly solid: Mesh;
  constructor(course: SnowCourse, noise: Texture, heights: Texture) {
    void heights;
    const { snow } = course, step = 2, { width, height } = snow.grid, W = Math.floor((width - 1) / step), H = Math.floor((height - 1) / step), at = new Float32Array((W + 1) * (H + 1) * 3), normal = new Float32Array(at.length), index = new Uint32Array(W * H * 6);
    for (let j = 0, n = 0; j <= H; j++) for (let i = 0; i <= W; i++, n += 3) { const x = LAND.x + i * CELL * step, z = LAND.z + j * CELL * step, g = snow.at(x, z), l = Math.hypot(g.dx, 1, g.dz); at.set([x, g.y, z], n); normal.set([-g.dx / l, 1 / l, -g.dz / l], n); }
    for (let j = 0, n = 0; j < H; j++) for (let i = 0; i < W; i++, n += 6) { const a = j * (W + 1) + i, c = a + W + 1; index.set([a, c, a + 1, a + 1, c, c + 1], n); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('normal', new BufferAttribute(normal, 3)); g.setIndex(new BufferAttribute(index, 1));
    const m = iceMaterial(noise, {}); this.solid = new Mesh(g, m); this.solid.receiveShadow = this.solid.castShadow = true;
    const sea = new Mesh(new PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2).translate(0, 0.02, 0), m); sea.receiveShadow = true; this.root.add(this.solid, sea);
  }
  /** Scooter number `id` touches the snow here now. A track runs from where the same contact was the last time, as long as it pressed there too. */
  press(id: number, contacts: readonly Contact[], speed: number, slip: number) { void id; void contacts; void speed; void slip; }
  /** Fresh snow: all tracks are gone. For a new race. */
  clear() {}
  update(time: number, eye: Vector3, tall: number) { void time; void eye; void tall; }
  /** Before the picture: puts new tracks on the graphics card. */
  render(renderer: WebGPURenderer) { void renderer; }
}
