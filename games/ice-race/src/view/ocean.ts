/** The waves of an open sea on the graphics card, the same as `seaAt` in the rules, and what they look like. */
import { BufferAttribute, BufferGeometry } from 'three';
import type { Node } from 'three/webgpu';
import { cos, float, Fn, length, max, mix, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { SHARP, type Sea } from '../../../../arctic-engine/sim/sea.ts';
import { SUN } from '../../../../arctic-engine/picture/film.ts';
import type { FoamField } from './foam-field.ts';
import { shared } from '../../../../arctic-engine/tsl/uniforms.ts';

type Float = Node<'float'>; type Vec2 = Node<'vec2'>; type Vec3 = Node<'vec3'>;
/** Time of the race in seconds, as the rules count it. */
export const SEA_TIME = shared(0);

/** Height of the water, and its slope along x and z. `cell`: how far apart the points of the shape are here, in metres; waves that these cannot show are left out. */
export function oceanOf(sea: Sea) {
  return (p: Vec2, cell: Float = float(0)): Vec3 => Fn(() => {
    const w = vec3(0).toVar();
    for (const { a, kx, kz, w: pace, phase, long } of sea.waves) {
      const at = p.x.mul(kx).add(p.y.mul(kz)).sub(SEA_TIME.mul(pace)).add(phase).toVar(), s = sin(at).toVar(), c = cos(at).toVar(), high = smoothstep(long / 7, long / 3, cell).oneMinus().mul(a).toVar();
      const turn = s.add(s.mul(c).mul(4 * SHARP)).mul(high).negate().toVar();
      w.addAssign(vec3(c.add(c.mul(c).mul(2).sub(1).mul(SHARP)).mul(high), turn.mul(kx), turn.mul(kz)));
    }
    return w;
  })() as unknown as Vec3;
}

const SPOKES = 288, FIRST = 1.5, LAST = 1250, STEP = (Math.PI * 2) / SPOKES;
/** Metres between the points of the disc, at this distance from its middle. */
export const cellAt = (r: Float) => r.mul(STEP) as Float;
/** The sea as a disc around the camera: squares of a few centimetres in front of it, that grow with the distance. It lies flat in x and y, like the other water. */
export function disc() {
  const rings = Math.ceil(Math.log(LAST / FIRST) / Math.log(1 + STEP)), at = new Float32Array((rings * SPOKES + 1) * 3), normal = new Float32Array(at.length), index: number[] = [];
  for (let j = 0, n = 3; j < rings; j++) for (let i = 0; i < SPOKES; i++, n += 3) { const r = FIRST * (1 + STEP) ** j, a = i * STEP; at[n] = Math.cos(a) * r; at[n + 1] = Math.sin(a) * r; }
  for (let n = 2; n < normal.length; n += 3) normal[n] = 1;
  for (let i = 0; i < SPOKES; i++) index.push(0, 1 + i, 1 + ((i + 1) % SPOKES));
  for (let j = 0; j < rings - 1; j++) for (let i = 0; i < SPOKES; i++) { const a = 1 + j * SPOKES + i, b = 1 + j * SPOKES + ((i + 1) % SPOKES); index.push(a, a + SPOKES, b + SPOKES, a, b + SPOKES, b); }
  return new BufferGeometry().setAttribute('position', new BufferAttribute(at, 3)).setAttribute('normal', new BufferAttribute(normal, 3)).setIndex(index);
}

/** Where a wave breaks: 0 to 1. `gust` and `old` are slow pictures of the wind; not every crest breaks, the wind chooses. */
export function breaking(sea: Sea, wave: Vec3, gust: Float, old: Float): Float {
  const { kx, kz } = sea.waves[0]!, k = Math.hypot(kx, kz), front = wave.yz.dot(vec2(kx / k, kz / k)).negate();
  return smoothstep(0.34, 0.68, wave.x.div(sea.top).add(front.mul(0.7))).mul(smoothstep(0.38, 0.6, gust.add(old.sub(0.5).mul(0.35)))) as Float;
}

interface Water { p: Vec2; /** Colour of the water. */ c: Vec3; foam: Float; /** Height and slope. */ wave: Vec3; /** How rough the water is within a pixel. */ lost: Float; /** From the water to the camera. */ eye: Vec3; gust: Float; old: Float; young: Float; covered(share: Float): Float; /** The picture of the bubbles. */ froth(p: Vec2): Float }
/** Light through the crests, white water on them and behind them, and what the waves far away do to the mirror. */
export function crests(sea: Sea, { p, c, foam, wave, lost, eye, gust, old, young, covered, froth }: Water, field?: FoamField | null) {
  const high = wave.x.div(sea.top).toVar(), far = length(eye).toVar(), look = eye.div(far).toVar(), sun = vec2(SUN.x, SUN.z).normalize();
  // Thin water at the top lets green light through, most of all when the sun stands behind the wave.
  const thin = smoothstep(-0.1, 0.9, high).toVar(), against = max(look.xz.negate().dot(sun), 0).mul(0.75).add(0.35);
  const steep = wave.yz.length().toVar(), towards = max(wave.yz.dot(look.xz), 0);
  c.assign(mix(c, vec3(0.018, 0.115, 0.135), thin.mul(0.5)));
  c.addAssign(vec3(0.02, 0.2, 0.19).mul(thin.mul(thin)).mul(against).mul(steep.mul(1.6).add(towards).add(0.12)).clamp(0, 0.6));
  // Near the course the foam stays where a wave, a boat or a leg made it. Farther out it follows from the shape of the waves alone.
  const spill = breaking(sea, wave, gust, old).toVar(), left = smoothstep(-0.25, 0.6, high).mul(smoothstep(0.45, 0.62, gust)).mul(0.4), white = vec2(spill, left).toVar();
  if (field) white.assign(mix(white, field.read(p), field.near(p)));
  // Air bubbles below the foam make the water pale and green.
  c.assign(mix(c, vec3(0.05, 0.25, 0.27), white.x.mul(0.45).add(white.y.mul(0.3)).clamp(0, 0.7)));
  // Fresh foam is thick and full of small bubbles. What is left of it thins out into threads that the wind pulls long.
  const k = Math.hypot(sea.waves[0]!.kx, sea.waves[0]!.kz), wx = sea.waves[0]!.kx / k, wz = sea.waves[0]!.kz / k, along = p.x.mul(wx).add(p.y.mul(wz)), across = p.y.mul(wx).sub(p.x.mul(wz));
  const fine = froth(p.mul(1.37)).toVar(), thread = froth(vec2(along.mul(0.043), across.mul(0.29))).mul(0.6).add(froth(vec2(along.mul(0.19), across.mul(0.71))).mul(0.4)).toVar();
  const close = smoothstep(90, 15, far).toVar(), bubbles = mix(0.8, fine.mul(0.65).add(young.mul(0.35)).mul(0.75).add(0.38), close).toVar();
  const thick = covered(white.x.mul(0.95)).mul(smoothstep(0.02, 0.35, white.x)).mul(bubbles).min(1), share = white.y.mul(0.5);
  const thinned = smoothstep(share.mul(0.8).add(0.12).oneMinus(), share.mul(0.8).oneMinus().add(0.3), thread).mul(smoothstep(0.03, 0.45, white.y)).mul(bubbles).mul(0.72);
  foam.assign(max(foam, max(thick, thinned)));
  // Waves that are too far away to be told apart only make the mirror rough.
  lost.addAssign(smoothstep(120, 700, far).mul(sea.waves.reduce((sum, w) => sum + (w.a * w.a * (w.kx ** 2 + w.kz ** 2)) / 2, 0) * 0.6));
}
