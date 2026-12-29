import { MeshBasicMaterial } from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';

/** Use Three's native basic TSL graph for the already painted panorama.
 * Preserve the exact sRGB texture, alpha, linear radiance scale, winding,
 * depth state and mip sampling. No second paint, texture clone or extra fog.
 * The source's texture is borrowed; the scene owns it after material replacement. */
export function createPanoramaNodeMaterial(source: MeshBasicMaterial): MeshBasicNodeMaterial {
  if (!source.map || !source.transparent || source.depthWrite || source.fog) {
    throw Error('Invalid painted panorama material contract');
  }
  const material = new MeshBasicNodeMaterial();
  MeshBasicMaterial.prototype.copy.call(material, source);
  return material;
}
