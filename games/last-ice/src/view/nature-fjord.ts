/**
 * The fjord of the Arctic Factory behind the ice, in a development build and nowhere else: in place of the ranges that `Horizon` makes. It is drawn once in daylight from the
 * ice, into a cube. The land then stands as far away as the sky and wears that picture, and the night, the haze and the sun's strength of the moment lie over it.
 */
import { BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, HemisphereLight, InstancedMesh, Matrix4, Mesh, Scene, Vector3 } from 'three';
import { NodeMaterial, type WebGPURenderer } from 'three/webgpu';
import { openLand } from 'virtual:development-content';
import { Backdrop } from '../../../../arctic-engine/land/backdrop';
import { HORIZON, type Landscape } from '../../../../arctic-engine/land/landscape';
import { clamp, exp, length, max, mix, normalize, positionGeometry, uniform, vec3, vec4, type N } from './tsl';

/** Where a build keeps the landscape, seen from the page. */
export const CONTENT = 'content/package/';
/** The place in the landscape of the ice: on the water where the fjord opens to the sea, which lies to its south. */
const AT = [0, 120] as const, EYE = new Vector3(0, 4, 0);
/** Radians between the open sea and the sun, so its light falls across the walls. */
const ASIDE = 0.55;
/** All land stands between these distances from the eye, in its true order: beyond everything of a level and before the sky. */
const NEAREST = 300, DEEP = 60;
/** Daylight as `Horizon` has it: of the sun and of the sky on snow. */
const SUNLIGHT = new Color(1, 0.864, 0.704), SKYLIGHT = new Color(0.66, 0.81, 1);

export const IS_FJORD = !!openLand;
export interface Fjord { shapes: BufferGeometry[]; /** Metres from the eye at which it begins. */ nearest: number; towards: Backdrop['towards']; receipt: Readonly<Record<string, unknown>>; /** What stands in the level itself, in level 3. */ near?: Landscape }
/** Points along each side of the painted land, for a test that draws in software; 0 is what the game chooses. */
export const PAINTED = { size: 0 };
const made = new Map<string, Promise<Fjord>>();
/** The land with the sun in this direction, made once. Null in every other build. */
export function fjord(renderer: WebGPURenderer, toSun: Vector3): Promise<Fjord> | null {
  if (!openLand) return null; const key = toSun.toArray().map((v) => v.toFixed(2)).join(); let land = made.get(key); if (!land) made.set(key, (land = paint(renderer, toSun))); return land;
}
async function paint(renderer: WebGPURenderer, toSun: Vector3): Promise<Fjord> {
  const webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;
  const opened = await openLand!(new URL(CONTENT, document.baseURI).href, { at: AT, eyes: [EYE.toArray()], scale: webgpu ? 1 : 2, far: true, keep: (kind, x, z, r) => kind === 'iceberg' && Math.hypot(x, z) - r > 330 });
  if (!opened.far) throw new Error('The landscape has no far land');
  const land = faraway(renderer, opened.far, toSun); opened.painted?.(); return { ...land, receipt: opened.receipt };
}
/** Paints far land in daylight, and lets it stand as far away as the sky. `turn`: radians that it is turned about the eye, which only land on its own may be. */
export function faraway(renderer: WebGPURenderer, land: NonNullable<Landscape['far']>, toSun: Vector3, nearest = NEAREST, turn = Math.atan2(toSun.x, toSun.z) + ASIDE): Omit<Fjord, 'receipt'> {
  const sun = new DirectionalLight(SUNLIGHT, 1.25 * Math.PI), around = new HemisphereLight(SKYLIGHT, 0x8a9299, 0.64 * Math.PI); sun.position.copy(toSun).multiplyScalar(100);
  const drop = new Backdrop(renderer, land, EYE, new Scene(), sun, around, { size: PAINTED.size || undefined, turn });
  const shapes: BufferGeometry[] = [], v = new Vector3(), one = new Matrix4(); drop.root.updateMatrixWorld(true);
  drop.root.traverse((o) => {
    if (!(o instanceof Mesh)) return; const from = (o.geometry as BufferGeometry).attributes.position!;
    const put = (place: Matrix4) => {
      const at = new Float32Array(from.count * 3), g = new BufferGeometry();
      for (let n = 0; n < from.count; n++) { v.fromBufferAttribute(from, n).applyMatrix4(place).sub(EYE); v.setLength(nearest + DEEP * Math.min(1, v.length() / HORIZON)).toArray(at, n * 3); }
      g.setAttribute('position', new BufferAttribute(at, 3)); g.setIndex(o.geometry.index); shapes.push(g);
    };
    if (o instanceof InstancedMesh) for (let n = 0; n < o.count; n++) { o.getMatrixAt(n, one); put(one.premultiply(o.matrixWorld)); } else put(o.matrixWorld);
  });
  return { shapes, towards: drop.towards, nearest };
}

/** Stands in for `Horizon`, with the same call before each picture. */
export class FarFjord {
  private readonly u = { haze: uniform(new Color()), night: uniform(0) };
  private readonly land: Mesh[];
  constructor(scene: Scene, { shapes, towards, nearest }: Fjord) {
    const { haze, night } = this.u, p = positionGeometry, far = length(p).sub(nearest).div(DEEP).mul(HORIZON).toVar();
    // At night the same land in far less light, and bluer.
    const light: N = towards(normalize(p)).rgb.mul(mix(vec3(1), vec3(0.075, 0.11, 0.165), night));
    const air = exp(far.mul(-0.00013)).oneMinus(), mist = exp(max(p.y.add(4), 0).mul(-0.16)).mul(0.9), much = clamp(mix(air, 1, mist), 0, 1);
    const material = Object.assign(new NodeMaterial(), { name: 'Fjord', side: DoubleSide, fog: false, lights: false, fragmentNode: vec4(mix(light, haze, much), 1) });
    this.land = shapes.map((g) => { const m = new Mesh(g, material); m.userData.outside = true; scene.add(m); return m; });
  }
  update(eye: Vector3, _sun: Vector3, haze: Color, night: number, wet: boolean) { this.u.haze.value.copy(haze); this.u.night.value = night; for (const m of this.land) { m.position.set(eye.x, 4, eye.z); m.visible = !wet; } }
}
