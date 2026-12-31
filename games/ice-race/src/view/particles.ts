/** Clouds of soft points. WebGPU knows no points larger than one pixel, so each one is a square that faces the screen. */
import { InstancedBufferGeometry, BufferAttribute, Mesh, type InstancedBufferAttribute, type Texture } from 'three';
import { NodeMaterial, type Node } from 'three/webgpu';
import { cameraProjectionMatrix, float, max, positionGeometry, select, texture, varying, vec2, vec4, viewportSize } from 'three/tsl';

import { NOW } from './light.ts';

type Float = Node<'float'>; type Vec3 = Node<'vec3'>; type Vec4 = Node<'vec4'>;
export type Cloud = Mesh<InstancedBufferGeometry, NodeMaterial>;

/** Place in the square: 0 to 1, from the left and from the top. */
export const inPoint = vec2(positionGeometry.x.add(0.5), float(0.5).sub(positionGeometry.y));

export interface Look {
  /** Centre as the camera sees it. */ view: Vec4;
  /** Width in pixels of the drawing buffer; never less than one, unless it is 0. */ size: Float;
  /** Colour in the finished picture. */ colour: Vec3; alpha: Float;
  /** Fainter than this is not drawn. */ least?: number;
}
/** `data` holds one value for each point, to be read with `attribute`. */
export function cloud(data: Record<string, InstancedBufferAttribute>, order: number, { view, size, colour, alpha, least = 0 }: Look): Cloud {
  const g = new InstancedBufferGeometry(); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  for (const [name, values] of Object.entries(data)) { g.setAttribute(name, values); g.instanceCount = values.count; }
  const m = new NodeMaterial(); m.transparent = true; m.depthWrite = false; m.fog = false;
  const clip = cameraProjectionMatrix.mul(view).toVar(), wide = select(size.greaterThan(0), max(size, 1), 0);
  m.vertexNode = vec4(clip.xy.add(positionGeometry.xy.mul(wide).mul(2).div(viewportSize).mul(clip.w)), clip.zw);
  m.maskNode = alpha.greaterThan(least); m.colorNode = vec4(colour.mul(NOW.air), alpha);
  const mesh: Cloud = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = order; return mesh;
}
/** A value of the whole point, worked out once for each corner. */
export const whole = (v: Float) => varying(v) as unknown as Float;
/** How solid a picture is at this place. */
export const solid = (map: Texture, at: Node<'vec2'>) => texture(map, at).a as unknown as Float;
