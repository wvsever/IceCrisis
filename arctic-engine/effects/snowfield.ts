/** What flying snow has to know about the land and the light, for all of its parts. */
import type { Node } from 'three/webgpu';
import { cameraPosition, cameraWorldMatrix, dot, length, max, mix, normalize, positionWorld, smoothstep, vec3 } from 'three/tsl';

export type Float = Node<'float'>; export type Vec2 = Node<'vec2'>; export type Vec3 = Node<'vec3'>; export type Vec4 = Node<'vec4'>;
/** Land under snow. The game owns all of it and passes it in once. */
export interface Snowfield {
  /** At a place (x, z), in any kind of program: height of the ground; how high one has to be there to see the sun over the hills; how much of it is bare ice; how much the wind can take away, most on crests. */
  land(at: Vec2): Vec4;
  /** Towards the sun, one long. It stands still. */ readonly sun: { readonly x: number; readonly y: number; readonly z: number };
  /** Where the wind blows to, one long, and its speed two metres over the ground. */ readonly wind: { readonly x: number; readonly z: number; readonly speed: number };
  /** Turns light into what the picture shows, and puts the air before something that is ready to be shown. */ shown(light: Vec3): Vec3; hazed(shown: Vec3): Vec3;
  /** Times the light of a clear day, for snow in the air at other times. 1 when nothing is said. */ readonly bright?: Float | number;
  /** What flies is not snow but dust and stones of this colour, red, green and blue from 0 to 1: it throws less light on, and nothing in it glitters. */ readonly dust?: readonly [number, number, number];
}
/** How much sun gets to a height over a place that was read from the map. */
export const sunny = (land: Vec4, y: Float) => smoothstep(-0.7, 0.35, y.sub(land.y)) as unknown as Float;

/** The way to the right and up in the picture. */
const side = (n: number) => (cameraWorldMatrix as unknown as { element(n: number): Vec4 }).element(n).xyz as unknown as Vec3;
export const RIGHT = side(0), UP = side(1), BACK = side(2);
/** How far away a place is, straight ahead. */
export const depthOf = (at: Vec3) => dot(cameraPosition.sub(at), BACK) as unknown as Float;
/** Fog that thins out with distance, for things that end somewhere. */
export const within = (from: number, to: number) => smoothstep(from, to, length(positionWorld.sub(cameraPosition)) as unknown as Float).oneMinus() as unknown as Float;
/** Finished colours of fine snow in the air: what the sun lights, and what only the sky lights. Small crystals throw light on ahead, so a cloud shines when the sun stands behind it. */
export function dusted({ sun: { x, y, z }, shown, hazed, dust }: Snowfield, at: Vec3, sun: Float) {
  const ahead = dot(normalize(at.sub(cameraPosition)), vec3(x, y, z)).toVar(), on = max(ahead, 0).toVar(), a2 = on.mul(on).toVar(), a8 = a2.mul(a2).mul(a2).mul(a2);
  const sky = mix(vec3(0.33, 0.44, 0.6), vec3(0.47, 0.5, 0.56), a2), direct = mix(vec3(0.86, 0.77, 0.66), vec3(1.25, 0.98, 0.72), a2).mul(a2.mul(0.7).add(a8.mul(1.9)).add(0.95));
  if (dust) { const own = vec3(...dust), warm = mix(vec3(0.86, 0.77, 0.66), vec3(1.05, 0.88, 0.68), a2).mul(a2.mul(0.6).add(0.95)); return { bright: hazed(shown(sky.mul(0.8).add(warm.mul(sun).mul(1.1)).mul(own) as unknown as Vec3)), dark: hazed(shown(sky.mul(sun.mul(0.3).add(0.8)).add(warm.mul(sun).mul(0.14)).mul(own) as unknown as Vec3)) }; }
  return { bright: hazed(shown(sky.mul(0.8).add(direct.mul(sun).mul(1.12)) as unknown as Vec3)), dark: hazed(shown(sky.mul(sun.mul(0.3).add(0.82)).add(direct.mul(sun).mul(0.14)) as unknown as Vec3)) };
}
