/** Snow that the wind moves on a clear day: veils over the ground, snow blown off the crests, and crystals that glitter in the air. All of it follows from the time alone. */
import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, Mesh } from 'three';
import { NodeMaterial } from 'three/webgpu';
import { abs, attribute, cameraPosition, cameraViewMatrix, dot, exp, float, floor, fract, instanceIndex, length, max, min, mix, mod, normalize, positionGeometry, positionWorld, pow, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { clouds } from '../tsl/clouds.ts';
import { cloud, inPoint, whole } from './particles.ts';
import type { Reveals } from './flecks.ts';
import { front, puffMesh } from './puffs.ts';
import { depthOf, dusted, sunny, within, type Float, type Snowfield, type Vec2, type Vec3, type Vec4 } from './snowfield.ts';

type Uniform = Float;

/** Snow that slides over the ground in long bands, a hand above it. A round net goes with the camera. */
export function veils(field: Snowfield, time: Uniform, reveals: Reveals = null) {
  const { land, wind: WIND } = field, WAY = vec2(WIND.x, WIND.z), ACROSS = vec2(-WIND.z, WIND.x);
  const ROUND = 112, RINGS = 60, FAR = 95, at = new Float32Array((ROUND + 1) * (RINGS + 1) * 3), index: number[] = [];
  for (let r = 0, n = 0; r <= RINGS; r++) for (let k = 0; k <= ROUND; k++, n += 3) { const a = (k / ROUND) * Math.PI * 2, far = 0.6 + (FAR - 0.6) * (r / RINGS) ** 1.9; at.set([Math.cos(a) * far, 0, Math.sin(a) * far], n); if (r < RINGS && k < ROUND) { const q = r * (ROUND + 1) + k, s = q + ROUND + 1; index.push(q, q + 1, s, s, q + 1, s + 1); } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setIndex(index);
  const m = new NodeMaterial(); m.name = 'Drifting snow'; m.transparent = true; m.depthWrite = false; m.fog = false;
  const flat = positionGeometry.xz.add(cameraPosition.xz).toVar(), here = land(flat as Vec2).toVar(), away = length(positionGeometry.xz);
  m.positionNode = vec3(flat.x, here.x.add(0.13).add(away.mul(0.004)), flat.y);
  // Most over ice, where nothing holds it, and on crests; a breath of it on the trail. Down a steep side it would look like a waterfall.
  const steep = length(vec2(land(flat.add(vec2(1.5, 0)) as Vec2).x, land(flat.add(vec2(0, 1.5)) as Vec2).x).sub(here.x)).div(1.5);
  const open = varying(here.z.mul(0.62).add(here.w.mul(0.75)).add(0.16).min(1).mul(smoothstep(0.55, 0.2, steep))) as unknown as Float, { bright, dark } = dusted(field, positionWorld, sunny(here, here.x)), map = clouds();
  const p = positionWorld.xz, u = dot(p, WAY).toVar(), v = dot(p, ACROSS).toVar(), slow = texture(map, vec2(u.mul(0.011).sub(time.mul(0.045)), v.mul(0.024)) as Vec2).z.toVar();
  const bent = v.add(slow.sub(0.5).mul(5)).toVar(), snake = texture(map, vec2(u.mul(0.034).sub(time.mul(0.23)), bent.mul(0.21)) as Vec2).z, thread = texture(map, vec2(u.mul(0.06).sub(time.mul(0.44)), bent.mul(0.43)) as Vec2).z;
  const ray = normalize(positionWorld.sub(cameraPosition)), thin = snake.mul(0.66).add(thread.mul(0.34)), gust = smoothstep(0.42, 0.62, slow);
  // Seen from the side one looks through more of it.
  const slant = min(float(0.16).div(max(abs(ray.y), 0.02)), 1).mul(0.75).add(0.25), shows = smoothstep(0.43, 0.76, thin).mul(gust.mul(0.8).add(0.2)).mul(open).mul(slant).mul(within(38, FAR * 0.95)).mul(smoothstep(1.5, 6, length(positionWorld.sub(cameraPosition)))).mul(0.85), alpha = front(shows as unknown as Float, depthOf(positionWorld as unknown as Vec3), reveals).toVar();
  m.maskNode = alpha.greaterThan(0.004); m.colorNode = vec4(mix(varying(dark) as unknown as Vec3, varying(bright) as unknown as Vec3, thin.mul(0.6).add(0.45).min(1)), alpha);
  const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 3; return mesh;
}

/** Plumes that the wind tears off the crests. The land is cut into squares; each one has a few puffs, that only show where the land is bare to the wind and a gust passes. */
export function plumes(field: Snowfield, time: Uniform, reveals: Reveals = null) {
  const { land, wind: WIND } = field, WAY = vec2(WIND.x, WIND.z);
  const ACROSS_ = 40, EACH = 7, CELL = 5.2, n = instanceIndex, layer = float(n.mod(EACH)), k = n.div(EACH), square = vec2(float(k.mod(ACROSS_)), float(k.div(ACROSS_)));
  // The squares go with the camera in whole steps, and chance belongs to the place.
  const base = floor(cameraPosition.xz.div(CELL)).sub(ACROSS_ / 2).add(square).toVar(), odd = (a: number, b: number, c: number) => fract(sin(base.x.mul(a).add(base.y.mul(b)).add(layer.mul(c))).mul(4375.85));
  const r1 = odd(12.99, 78.23, 37.7).toVar(), r2 = odd(39.35, 11.13, 83.2).toVar(), r3 = odd(73.16, 52.24, 9.15).toVar(), life = r3.mul(1.4).add(2), turn = time.div(life).add(r2.mul(7)).toVar(), age = fract(turn).toVar();
  const from = base.add(vec2(r1, fract(r2.add(floor(turn).mul(0.618))))).mul(CELL).toVar(), start = land(from as Vec2).toVar(), blown = from.add(WAY.mul(age.mul(life).mul(WIND.speed * 1.25))).toVar(), below = land(blown as Vec2).toVar();
  const gust = smoothstep(0.38, 0.55, texture(clouds(), base.add(0.5).mul(CELL * 0.021).sub(WAY.mul(time.mul(0.035)))).level(float(0)).z), bare = smoothstep(0.24, 0.7, start.w).mul(start.z.oneMinus()).mul(gust), on = smoothstep(0, 0.16, age).mul(pow(age.oneMinus(), 1.6)), far = length(blown.sub(cameraPosition.xz));
  // It leaves the crest level and sinks slowly on the lee side.
  const y = max(start.x.add(0.35).add(age.mul(0.5)).sub(age.mul(age).mul(1.1)).add(sin(turn.mul(9)).mul(0.1)), below.x.add(0.22));
  return puffMesh(ACROSS_ * ACROSS_ * EACH, 4, field, { at: vec3(blown.x, y, blown.y) as Vec3, size: age.mul(5).add(r1.mul(1.2)).add(0.7) as Float, alpha: bare.mul(on).mul(smoothstep(62, 96, far).oneMinus()).mul(0.27) as unknown as Float, turn: sin(r2.mul(6)).mul(0.35) as unknown as Float, kind: r3 as Float, facing: float(0.4) as unknown as Float, long: 1.9, reveals });
}

/** Crystals of ice that hang in the air and flash when they turn towards the sun. */
export function crystals({ sun, wind: WIND }: Snowfield, time: Uniform, tall: Uniform) {
  let seed = 91; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, COUNT = 1500, at = new Float32Array(COUNT * 4); for (let n = 0; n < at.length; n++) at[n] = random();
  const box = vec3(26, 9, 26), place = attribute<'vec4'>('place', 'vec4'), sway = vec3(sin(time.mul(0.6).add(place.w.mul(40))).mul(0.25), sin(time.mul(0.5).add(place.w.mul(70))).mul(0.1), 0);
  const blown = place.xyz.mul(box).add(vec3(WIND.x, 0, WIND.z).mul(time.mul(WIND.speed * 0.5))).add(vec3(0, time.mul(-0.22), 0)).add(sway), p = mod(blown.sub(cameraPosition).add(box.mul(0.5)), box).sub(box.mul(0.5)).toVar(), d = length(p).toVar();
  const view = cameraViewMatrix.mul(vec4(p.add(cameraPosition), 1)), ahead = max(dot(p.div(max(d, 0.01)), vec3(sun.x, sun.y, sun.z)), 0), flash = pow(sin(time.mul(place.w.mul(5).add(2.5)).add(place.w.mul(900))).mul(0.5).add(0.5), 9), glow = ahead.mul(ahead).mul(0.85).add(0.15);
  const r = length(inPoint.sub(0.5)).mul(2), core = exp(r.mul(r).mul(-5));
  return cloud({ place: new InstancedBufferAttribute(at, 4) }, 9, {
    view: view as Vec4, size: tall.mul(place.w.mul(0.012).add(0.012)).div(max(float(0.5), view.z.negate())).clamp(1.5, 7) as unknown as Float, colour: mix(vec3(1, 0.93, 0.82), vec3(0.95, 0.98, 1), place.w) as unknown as Vec3,
    alpha: whole(smoothstep(1, 2.5, d).mul(smoothstep(9, 13, d).oneMinus()).mul(flash.mul(0.95).add(0.05)).mul(glow) as unknown as Float).mul(core) as unknown as Float, least: 0.01,
  });
}
