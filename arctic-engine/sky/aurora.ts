/**
 * Northern lights. High above the course lie thin, folded lines of light; each reaches up for as far as it is high above the ground, along the
 * lines of the earth's field, and what you see is all of that light on the way of one look. So first the lines are drawn as a map, seen from
 * below, and then a second map for the whole sky adds up the light on each look through them. The sky and the water read that second map once.
 */
import { BackSide, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, RenderTarget, RGFormat, SphereGeometry, type Texture, type Vector3 } from 'three';
import { NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import { exp, float, Fn, If, length, Loop, max, mix, mx_noise_float, normalize, positionLocal, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { aside, isNative, swappable } from '../gpu/three-internals.ts';
import type { Rgb } from './state.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;

export interface Veil { /** Light of the main part, of the thin lower edge, and of the tops. */ body: Rgb; hem: Rgb; crown: Rgb; strength: number }
export interface Aurora {
  /** The light in a direction, one long. */ of(n: Vec3): Vec3;
  /** Lies in the mirror picture of the water, around the camera. It adds light and hides nothing. */ mirrored: Mesh;
  /** Lets it move on. */ update(renderer: WebGPURenderer, time: number): void;
  /** Releases the owned targets, materials and mirror dome. */
  dispose(): void;
}
/** Points of the map of the lines and how much sky it covers, in heights of the lower edge; points of the map of the sky, which is a disc like that of the clouds. */
const LINES = 768, WIDE = 13, SKY = 896, RIM = 0.97;
/** Looks through the light at this many heights, more where the graphics may not smooth along the way of the look, from the lower edge (1) up to TOP. */
const STEPS = 32, MORE = 56, TOP = 2.7;
/** It moves so slowly that a new map of the sky may take this many seconds. It is drawn strip by strip, a little in each picture, while the sky goes over from the one before last to the last. */
const PACE = 0.6;

let made: { renderer: WebGPURenderer; aurora: Aurora } | null = null;
/** The northern lights on the side away from the sun and overhead. */
export function aurora(renderer: WebGPURenderer, sun: Vector3, colours: Veil): Aurora {
  if (made?.renderer === renderer) return made.aurora;
  const instance = createAurora(renderer, sun, colours);
  made = { renderer, aurora: instance };
  return instance;
}

/** Independently owned instance for isolated photographic viewers; does not replace the game cache. */
export function createAurora(renderer: WebGPURenderer, sun: Vector3, { body, hem, crown, strength }: Veil): Aurora {
  const time = uniform(0), flat = Math.hypot(sun.x, sun.z), ax = -sun.x / flat, az = -sun.z / flat;
  const lines = new RenderTarget(LINES, LINES, { type: HalfFloatType, format: RGFormat, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }), skies = [0, 1, 2].map(() => new RenderTarget(SKY, SKY, { type: HalfFloatType, depthBuffer: false, generateMipmaps: false }));
  lines.texture.name = 'Northern lights from below'; lines.texture.anisotropy = 6; for (const s of skies) { s.texture.name = 'Northern lights'; s.texture.minFilter = s.texture.magFilter = LinearFilter; s.scissorTest = true; }
  const steps = isNative(renderer) ? STEPS : MORE, noise = (x: Node, y: Node, z: Node | number) => mx_noise_float(vec3(x as Float, y as Float, z as Float)) as unknown as Float;
  const drawn = (name: string, node: Node) => { const m = new NodeMaterial(); m.name = name; m.blending = NoBlending; m.depthTest = m.depthWrite = m.fog = false; m.fragmentNode = node; return m; };

  // Red: how bright. Green: how far up the light reaches here, 0 to 1. x runs away from the sun, y across.
  const draw = drawn('northern lines', Fn(() => {
    const p = uv().sub(0.5).mul(WIDE).toVar(), t = time;
    // Wide bows, then folds that turn back on themselves, then curls.
    const bend = vec2(noise(p.x.mul(0.21), p.y.mul(0.24), t.mul(0.011)), noise(p.x.mul(0.21).add(7), p.y.mul(0.24), t.mul(0.011))).mul(vec2(1.7, 1.1)).toVar(), q = p.add(bend).toVar();
    q.addAssign(vec2(noise(q.x.mul(0.8), q.y.mul(0.95), t.mul(0.03).add(3)), noise(q.x.mul(0.8).add(9), q.y.mul(0.95), t.mul(0.03).add(3))).mul(vec2(0.62, 0.5)));
    q.addAssign(vec2(noise(q.x.mul(2.6), q.y.mul(2.9), t.mul(0.07).add(5)), noise(q.x.mul(2.6).add(4), q.y.mul(2.9), t.mul(0.07).add(5))).mul(0.17));
    const light = float(0).toVar(), tall = float(0).toVar();
    // [how far away from the sun it runs, how bright, how wide its lower edge is]
    ([[-0.15, 0.45, 0.038], [1.35, 1, 0.034], [2.7, 0.8, 0.042], [4.6, 0.9, 0.065]] as const).forEach(([away, much, wide], n) => {
      const d = q.x.sub(away).toVar(), along = q.y.add(n * 5.3).toVar();
      // Sharp on one side and soft on the other, with a faint glow around it.
      const edge = exp(d.abs().div(d.greaterThan(0).select(wide * 1.5, wide * 0.6)).negate()), glow = exp(d.mul(d).mul(-6)).mul(0.07);
      // Far from the line there is nothing to work out.
      If(d.abs().lessThan(0.95), () => {
        const part = smoothstep(-0.5, 0.3, noise(along.mul(0.33), t.mul(0.017), n * 3 + 11)).toVar();
        const rays = noise(along.mul(5.2), t.mul(0.09), n + 20).mul(0.75).add(noise(along.mul(13), t.mul(0.16), n + 30).mul(0.6)).toVar();
        const here = edge.mul(rays.mul(1.25).add(0.6).clamp(0.06, 1.9)).add(glow).mul(part).mul(much).toVar();
        light.addAssign(here); tall.addAssign(here.mul(noise(along.mul(2.1), t.mul(0.05), n + 40).mul(0.55).add(rays.mul(0.25)).add(0.5).clamp(0, 1)));
      });
    });
    // None towards the sun, where the sky is still bright, and none at the rim of the map.
    const rim = max(p.x.abs(), p.y.abs());
    return vec4(light.mul(smoothstep(-1.5, 0.5, p.x)).mul(smoothstep(WIDE * 0.5, WIDE * 0.4, rim)), tall.div(max(light, 1e-3)), 0, 1);
  })());

  const add = drawn('northern sky', Fn(() => {
    const s = uv().sub(0.5).mul(2 / RIM).toVar(), r = s.dot(s).toVar(), sum = vec3(0).toVar();
    If(r.lessThan(1.04), () => {
      const n = vec3(s.x.mul(2), float(1).sub(r), s.y.mul(2)).div(r.add(1)).toVar(), up = max(n.y, 0).add(0.13).toVar();
      // The way of the look over the map for one height more.
      const way = vec2(n.x.mul(ax).add(n.z.mul(az)), n.z.mul(ax).sub(n.x.mul(az))).div(up).toVar(), span = TOP - 1;
      // Each look at the map covers its share of that way, so far curtains do not fall apart into stripes.
      const side = normalize(vec2(way.y.negate(), way.x).add(1e-5)).mul(max(length(way).mul(0.0022 / WIDE), 1 / LINES)).toVar();
      // A look towards the sun meets none of the lines.
      If(way.x.greaterThan(-1.5), () => { Loop(steps, ({ i }: { i: Node }) => {
        // Close together at the lower edge, which is sharp, and wider apart above.
        const u = float(i as Node<'int'>).add(0.5).div(steps).toVar(), h = u.mul(u).mul(span).toVar(), step = u.mul(2 * span / steps).toVar(), reach = way.mul(step.div(WIDE)), at = way.mul(h.add(1)).add(vec2(h.mul(-0.22), 0)).div(WIDE).add(0.5) as Vec2;
        const read = (texture(lines.texture, at).grad(reach, side) as unknown as Node<'vec4'>).toVar(), tall = read.y.mul(0.5).add(0.09).toVar();
        // Bright just above the lower edge, fading upwards; high rays turn red and violet.
        const main = smoothstep(0, 0.07, h).mul(exp(h.div(tall).negate())), low = smoothstep(0, 0.02, h).mul(smoothstep(0.09, 0.03, h)), high = smoothstep(0.15, 0.75, h).mul(exp(h.div(tall.mul(1.9)).negate()));
        sum.addAssign(vec3(...body).mul(main).add(vec3(...hem).mul(low)).add(vec3(...crown).mul(high)).mul(read.x).mul(step));
      }); });
      // A slanting look goes a longer way through the light, but low over the ice the air takes it away.
      sum.mulAssign(float(strength).div(up.sqrt()).mul(smoothstep(0.02, 0.22, n.y)));
    });
    return vec4(sum, 1);
  })());

  const quad = new QuadMesh(draw), far = uniform(1), reads: { value: Texture }[][] = [[], []];
  const of = (n: Vec3) => { const at = n.xz.div(max(n.y, 0).add(1)).mul(0.5 * RIM).add(0.5).toVar() as Vec2, [was, is] = [0, 1].map((k) => { const read = texture(skies[k]!.texture, at); reads[k]!.push(swappable(read)); return read.level(float(0)).rgb; }) as unknown as [Vec3, Vec3]; return mix(was, is, far) as unknown as Vec3; };
  const glow = new NodeMaterial(); glow.name = 'northern lights in the water'; glow.side = BackSide; glow.fog = glow.lights = glow.depthWrite = false; glow.blending = NoBlending;
  glow.fragmentNode = Fn(() => { const n = normalize(positionLocal.toVarying()).toVar(); return vec4(of(vec3(n.x, n.y.negate(), n.z)), 0); })();
  const dome = new Mesh(new SphereGeometry(650, 32, 16), glow); dome.renderOrder = -1; dome.frustumCulled = false;
  // The one before last, the last, and the one that is being drawn: so many rows of it, for the time `next`.
  let last = NaN, next = 0, rows = 0; const order = [...skies] as [RenderTarget, RenderTarget, RenderTarget];
  const strip = (renderer: WebGPURenderer, to: RenderTarget, m: NodeMaterial) => { quad.material = m; renderer.setRenderTarget(to); quad.render(renderer); };
  const show = () => { order.forEach((s, k) => { for (const r of reads[k] ?? []) r.value = s.texture; }); };
  let disposed = false;
  const all: Aurora = { of, mirrored: dome, update(renderer, now) {
    if (disposed) throw new Error('aurora is disposed');
    const gone = now - last, leap = !(gone >= 0 && gone < 1); if (gone === 0) return; last = now;
    // Each map is drawn over in full or strip by strip, so nothing needs to be wiped first, and a strip leaves the others alone.
    const back = aside(renderer); renderer.autoClear = false;
    try {
      if (leap) {
        // At first, and when the time is set, all of it is drawn at once, and stands still until the next one is ready.
        time.value = now; strip(renderer, lines, draw); for (const s of [order[0], order[1]]) { s.scissor.set(0, 0, SKY, SKY); strip(renderer, s, add); }
        show(); far.value = 1; next = now; rows = 0; return;
      }
      if (rows === 0) { time.value = next = now; strip(renderer, lines, draw); }
      const to = Math.min(SKY, Math.max(rows + 1, Math.ceil(((now - next + gone) / PACE) * SKY))); order[2].scissor.set(0, rows, SKY, to - rows); strip(renderer, order[2], add); rows = to; far.value = rows / SKY;
      if (rows === SKY) { order.push(order.shift()!); show(); far.value = 0; rows = 0; }
    } finally { back(); }
  }, dispose() {
    if (disposed) return;
    disposed = true;
    if (made?.aurora === all) made = null;
    lines.dispose(); for (const sky of skies) sky.dispose();
    draw.dispose(); add.dispose(); glow.dispose(); dome.geometry.dispose();
    reads[0]!.length = reads[1]!.length = 0;
  } };
  return all;
}
