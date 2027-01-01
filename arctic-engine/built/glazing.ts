/** Shared opaque window proxies for existing constructed geometry.
 * The interior is baked into the vertex colour or represented by a dark backing.
 * No refraction render target or additional geometry is required.
 */
import { MeshPhysicalNodeMaterial, type Node } from 'three/webgpu';
import { attribute, float, normalView, positionView, vec3 } from 'three/tsl';
import { fresnelSchlick } from '../tsl/optics.ts';

export type GlazingBacking = 'interior' | 'dark';
export const GLASS_IOR = 1.5;
export const GLASS_F0 = ((GLASS_IOR - 1) / (GLASS_IOR + 1)) ** 2;

/** Approximate incoherent transmission through four identical air/glass interfaces.
 * Neglect absorption, thin-film interference and the refracted angle inside the pane.
 * This only attenuates the represented interior; it is not a transmission render pass.
 */
export function glazingTransmission(cosine: Node<'float'>) {
  const reflection = fresnelSchlick(cosine, float(GLASS_F0));
  return reflection.oneMinus().div(reflection.mul(3).add(1));
}

/** The two dielectric lobes approximate a double-glazed window. Actual environment
 * reflections come from the scene's existing lighting and environment.
 * Geometry with the interior backing must supply a linear RGB color attribute.
 * The dark backing intentionally requires no vertex attributes.
 */
export function glazing(backing: GlazingBacking): MeshPhysicalNodeMaterial {
  const m = new MeshPhysicalNodeMaterial({
    name: `architectural glazing ${backing}`,
    color: backing === 'dark' ? 0x1a2428 : 0xffffff,
    ior: GLASS_IOR, metalness: 0, roughness: 0.08,
    clearcoat: 1, clearcoatRoughness: 0.07,
    transparent: false, transmission: 0, depthWrite: true,
  });
  const cosine = normalView.dot(positionView.negate().normalize()).abs().clamp(0, 1);
  const through = glazingTransmission(cosine);
  if (backing === 'interior') {
    // Preserve the established baked interior/curtain colours and lamp convention.
    const c = attribute<'vec3'>('color', 'vec3');
    const lit = c.r.sub(0.5).mul(2).clamp(0, 1);
    m.colorNode = vec3(c.mul(lit.mul(0.7).oneMinus()).mul(through));
    m.emissiveNode = vec3(c.mul(lit).mul(0.42).mul(through));
  } else {
    m.colorNode = vec3(m.color.r, m.color.g, m.color.b).mul(through);
  }
  return m;
}
