/**
 * How far every place in the sea is from the ice, as a map around the camera that is drawn again for each picture. It is made from the floes of the
 * rules themselves, so foam, slush and the ice below the water always belong to the ice that is there.
 */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, HalfFloatType, LinearFilter, Mesh, NoBlending, OrthographicCamera, RenderTarget, RGFormat, Scene, type Vector3 } from 'three';
import { attribute, float, texture, uniform, varying, vec2, vec4 } from 'three/tsl';
import { NodeMaterial, RendererUtils, type Node, type WebGPURenderer } from 'three/webgpu';
import { centre, type Field } from '../../../arctic-engine/sim/floes.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>;
/** The types that come with three.js leave out the second value. */
const STATE = RendererUtils as unknown as { resetRendererState(r: WebGPURenderer, s?: object): object; restoreRendererState(r: WebGPURenderer, s: object): void };
/** Metres from the ice up to which it is known, the side of the map in metres, and its points. */
export const FAR = 8; const WIDE = 144, POINTS = 1024, STEP = WIDE / POINTS;

const target = new RenderTarget(1, 1, { type: HalfFloatType, format: RGFormat, generateMipmaps: false, depthBuffer: true }); target.texture.name = 'Shore'; target.texture.minFilter = target.texture.magFilter = LinearFilter;
const OUT = new Color().setRGB(FAR, 0.5, 0);
const middleX = uniform(0), middleZ = uniform(0);
/** Metres to the nearest ice, below zero inside it, and a number from 0 to 1 that is its own for each floe. */
export const shoreAt = (p: Vec2) => {
  const at = p.sub(vec2(middleX, middleZ)).div(WIDE).toVar(), read = texture(target.texture, at.add(0.5)).level(float(0)).xy, edge = at.x.abs().max(at.y.abs());
  return edge.lessThan(0.498).select(read, vec2(FAR, 0.5)) as unknown as Vec2;
};

export class Shore {
  private at = new Float32Array(0); private geometry = new BufferGeometry(); private count = 0; private readonly mesh: Mesh; private readonly scene = new Scene(); private readonly camera = new OrthographicCamera();
  constructor() {
    const m = new NodeMaterial(), all = varying(attribute<'vec4'>('at', 'vec4')) as unknown as Node<'vec4'>, place = attribute<'vec4'>('at', 'vec4') as unknown as Node<'vec4'>; m.name = 'shore'; m.side = DoubleSide; m.blending = NoBlending; m.fog = m.lights = false;
    // The nearest ice wins, by its distance as depth. The map lies with north up, as pictures do.
    m.vertexNode = vec4(place.x.sub(middleX).mul(2 / WIDE), place.y.sub(middleZ).mul(-2 / WIDE), place.z.div(FAR).mul(0.2).add(0.7), 1); m.fragmentNode = vec4(all.z as Float, all.w as Float, 0, 1);
    this.mesh = new Mesh(this.geometry, m); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  private grow(floats: number) {
    if (floats <= this.at.length) return; const old = this.at; this.at = new Float32Array(Math.max(floats, old.length * 2, 1 << 15)); this.at.set(old);
    const next = new BufferGeometry(), a = new BufferAttribute(this.at, 4); a.setUsage(DynamicDrawUsage); next.setAttribute('at', a); next.setAttribute('position', a); this.geometry.dispose(); this.mesh.geometry = this.geometry = next;
  }
  /** Lays the distances around each floe: a strip along each side, a fan at each corner, and the inside. */
  update(field: Field, tick: number, eye: Vector3) {
    middleX.value = Math.round(eye.x / STEP) * STEP; middleZ.value = Math.round(eye.z / STEP) * STEP; let n = 0;
    for (const f of field.floes) {
      const c = centre(field, f, tick), s = f.shape, k = f.scale, own = (f.id * 0.618034) % 1, sides = s.length / 2; if (Math.hypot(c.x - eye.x, c.z - eye.z) > WIDE * 0.71 + f.r) continue;
      this.grow((n + sides * 24) * 4); const { at } = this, put = (x: number, z: number, d: number) => { const i = n++ * 4; at[i] = x; at[i + 1] = z; at[i + 2] = d; at[i + 3] = own; };
      const normal = (i: number) => { const a = ((i + sides) % sides) * 2, b = (a + 2) % s.length, ex = s[b]! - s[a]!, ez = s[b + 1]! - s[a + 1]!, l = Math.hypot(ex, ez) || 1; return [ez / l, -ex / l] as const; };
      for (let i = 0; i < sides; i++) {
        const a = i * 2, b = (a + 2) % s.length, ax = c.x + s[a]! * k, az = c.z + s[a + 1]! * k, bx = c.x + s[b]! * k, bz = c.z + s[b + 1]! * k, [x, z] = normal(i), [px, pz] = normal(i - 1), deep = (c.x - ax) * x + (c.z - az) * z;
        put(ax, az, 0); put(bx, bz, 0); put(bx + x * FAR, bz + z * FAR, FAR); put(ax, az, 0); put(bx + x * FAR, bz + z * FAR, FAR); put(ax + x * FAR, az + z * FAR, FAR); put(ax, az, 0); put(bx, bz, 0); put(c.x, c.z, deep);
        const from = Math.atan2(pz, px), turn = Math.atan2(px * z - pz * x, px * x + pz * z), steps = Math.max(1, Math.min(5, Math.ceil(Math.abs(turn) / 0.45)));
        for (let q = 0; q < steps; q++) { const u = from + (turn * q) / steps, v = from + (turn * (q + 1)) / steps; put(ax, az, 0); put(ax + Math.cos(u) * FAR, az + Math.sin(u) * FAR, FAR); put(ax + Math.cos(v) * FAR, az + Math.sin(v) * FAR, FAR); }
      }
    }
    this.count = n;
  }
  draw(renderer: WebGPURenderer) {
    if (target.width !== POINTS) target.setSize(POINTS, POINTS);
    const a = this.geometry.attributes.at as BufferAttribute | undefined; if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, this.count * 4); a.needsUpdate = true; } this.geometry.setDrawRange(0, this.count); this.mesh.visible = this.count > 0;
    const state = STATE.resetRendererState(renderer); renderer.setClearColor(OUT, 1); renderer.setRenderTarget(target);
    try { renderer.render(this.scene, this.camera); } finally { STATE.restoreRendererState(renderer, state); }
  }
}
