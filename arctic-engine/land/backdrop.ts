/**
 * Far land that is worked out once. Mountains a kilometre away look the same from everywhere on a yard, so their dear material is drawn a single time, all around
 * from one place, into a cube. After that much simpler shapes wear that picture, laid over them from the same place. So when the camera moves they still
 * shift against each other as real mountains do, and each point costs one reading of a texture. Haze and falling snow are not in it: those stay alive.
 */
import { Color, CubeCamera, DirectionalLight, Euler, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix3, Matrix4, Mesh, RenderTarget, Scene, UnsignedByteType, type Group, type HemisphereLight, type Vector3 } from 'three';
import { CubeRenderTarget, MeshBasicNodeMaterial, NodeMaterial, QuadMesh, type Node, type WebGPURenderer } from 'three/webgpu';
import { cubeTexture, float, mat3, output, positionWorld, texture, uniform, uv, vec3, vec4 } from 'three/tsl';
import { aside } from '../gpu/three-internals.ts';

type Vec3 = Node<'vec3'>;
export interface FarLand { /** What is drawn into the cube. */ fine: Group; /** The same places in few triangles, which will be seen. */ coarse: Group }
/** Light without an upper end in 8 bits: even steps for the eye up to white snow, and coarser ones beyond. */
export const packed = (light: Vec3) => light.max(0).div(light.max(0).add(1)).sqrt();
export const unpacked = (c: Vec3) => { const q = c.mul(c).toVar(); return q.div(q.oneMinus().max(0.02)); };

/** The light in a painted picture of land. Along its edge the picture fades into nothing, which is black: divided by how much land there is, the colour stays that of the land. */
export const undimmed = (c: Node<'vec4'>) => unpacked(c.rgb.div(c.a.max(0.01)) as unknown as Vec3);

export interface BackdropOptions {
  /** Points along each side of the cube; without it what `paintable` says. */ size?: number | undefined;
  /** Land close by that is also painted, and keeps its own material. See `NearLand`, which then lets what is not close wear `worn`. */ also?: readonly Mesh[];
  /** Radians that the land is turned about the eye, as the same land can then lie with its open side to the sun of any game. The land is painted as it lies, in light from the other way. */ turn?: number;
  /** What becomes of the light of the land on its way to the eye, for a game whose own haze is made for a small world. Without it the fog of the scene does that. */ finish?: (light: Vec3) => Node<'vec4'>;
}
/** Points along each side of the cube that this browser can paint while a game loads: an adapter that draws in software would need minutes for the full size, with every later picture waiting behind it. */
export function paintable(renderer: WebGPURenderer): number {
  const { device } = renderer.backend as { device?: GPUDevice & { adapterInfo?: { isFallbackAdapter?: boolean; architecture?: string } } };
  return !device ? 1024 : device.adapterInfo?.isFallbackAdapter || device.adapterInfo?.architecture === 'swiftshader' ? 256 : 2048;
}
/** Each side is drawn twice as large and then halved, so that snow between rocks gets soft edges and no speckles. */
function paint(renderer: WebGPURenderer, scene: Scene, camera: CubeCamera, target: CubeRenderTarget) {
  const large = new RenderTarget(target.width * 2, target.height * 2, { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false }), m = new NodeMaterial(), quad = new QuadMesh(m), { texture: cube } = target, auto = cube as unknown as { mipmapsAutoUpdate: boolean };
  m.fragmentNode = texture(large.texture, uv()); m.depthTest = m.depthWrite = false; camera.coordinateSystem = renderer.coordinateSystem; camera.updateCoordinateSystem();
  // The smaller copies are made once, after the last side.
  camera.children.forEach((side, n) => { renderer.setRenderTarget(large); renderer.render(scene, side as never); auto.mipmapsAutoUpdate = n === 5; renderer.setRenderTarget(target, n); quad.render(renderer); });
  renderer.setRenderTarget(null); large.dispose(); m.dispose();
}

/** The same shape with the same material at the same place, for another scene. */
export function likeness(piece: Mesh): Mesh {
  const { geometry, material } = piece, many = piece instanceof InstancedMesh, m = many ? new InstancedMesh(geometry, material, piece.count) : new Mesh(geometry, material);
  if (many) { (m as InstancedMesh).instanceMatrix.copy(piece.instanceMatrix); (m as InstancedMesh).computeBoundingSphere(); } m.matrixAutoUpdate = false; piece.updateWorldMatrix(true, false); m.matrix.copy(piece.matrixWorld); return m;
}

export class Backdrop {
  readonly root: Group; private readonly target: CubeRenderTarget; /** What the land wears: the picture, seen from wherever the eye is. */ readonly worn = new MeshBasicNodeMaterial({ name: 'Far land' });
  /** How much light falls on the land now, as a share of what it was painted in: for clouds and storms, not for a sun that moves. */ readonly lit = uniform(new Color(1, 1, 1));
  /** The land in a direction of the world: its light, and in the last channel whether there is any. For water that mirrors it. */
  readonly towards: (way: Vec3, blur?: Node<'float'>) => Node<'vec4'>;
  /** `eye`: the middle of where players look from. `like`: the scene whose light falls on the land; it has to be set by now. */
  constructor(renderer: WebGPURenderer, { fine, coarse }: FarLand, eye: Vector3, like: Scene, sun: DirectionalLight, fill: HemisphereLight | null, { size = paintable(renderer), turn = 0, finish, also = [] }: BackdropOptions = {}) {
    const scene = new Scene(), light = new DirectionalLight(sun.color, sun.intensity), back3 = new Matrix3().setFromMatrix4(new Matrix4().makeRotationY(-turn)); light.position.copy(sun.position).sub(sun.target.position).applyMatrix3(back3); light.layers.mask = sun.layers.mask;
    this.target = new CubeRenderTarget(size, { type: UnsignedByteType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }); this.target.texture.name = 'Far land';
    scene.environment = like.environment; scene.environmentNode = like.environmentNode; scene.environmentIntensity = like.environmentIntensity; scene.environmentRotation = new Euler(0, -turn, 0); scene.fogNode = vec4(packed(output.rgb as unknown as Vec3), 1) as unknown as typeof scene.fogNode;
    // The simple shapes stick out a little here and there. Well behind everything lies the same land larger, seen from here at the same place, so that they never show a hole and it never comes through.
    const behind = coarse.clone(true); behind.scale.setScalar(1.4); behind.position.copy(eye).multiplyScalar(-0.4);
    for (const piece of also) scene.add(likeness(piece)); scene.add(light, light.target, fine, behind); if (fill) scene.add(fill.clone()); scene.traverse((o) => { o.frustumCulled = true; });
    const camera = new CubeCamera(4, 24_000, this.target); camera.position.copy(eye); scene.add(camera); scene.updateMatrixWorld(true);
    const back = aside(renderer); try { renderer.setClearColor(new Color(0), 0); paint(renderer, scene, camera, this.target); } finally { back(); }
    const kept = new Set<unknown>(); coarse.traverse((o) => { if (o instanceof Mesh) kept.add(o.geometry); }); fine.traverse((o) => { if (o instanceof Mesh && !kept.has(o.geometry)) o.geometry.dispose(); }); scene.clear();
    const inLand = (way: Vec3) => (turn ? mat3(back3).mul(way) : way) as unknown as Vec3;
    const whole = (c: Node<'vec4'>) => undimmed(c).mul(this.lit);
    this.worn.colorNode = whole(cubeTexture(this.target.texture, inLand(positionWorld.sub(vec3(eye)) as unknown as Vec3)).bias(float(-0.5)).toVar() as unknown as Node<'vec4'>) as unknown as Node<'vec3'>;
    if (finish) { this.worn.fog = false; this.worn.outputNode = finish(output.rgb as unknown as Vec3); }
    this.towards = (way, blur = float(0)) => { const c = (cubeTexture(this.target.texture, inLand(way), blur) as unknown as Node<'vec4'>).toVar(); return vec4(whole(c), c.a); };
    coarse.traverse((o) => { if (o instanceof Mesh) { o.material = this.worn; o.castShadow = o.receiveShadow = false; o.renderOrder = 6; } }); coarse.position.copy(eye).sub(eye.clone().applyAxisAngle(coarse.up, turn)); coarse.rotation.y = turn; this.root = coarse;
  }
  dispose() { this.root.removeFromParent(); this.target.dispose(); this.worn.dispose(); }
}
