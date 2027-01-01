import { Mesh, Vector3, type Material, type Object3D } from 'three';
import type { RGB, ReferenceMaterial, ReferenceTriangle } from './bvh.ts';

export interface ReferenceSurface extends ReferenceMaterial { albedo: RGB; emission: RGB }
export type ResolveReferenceSurface = (mesh: Mesh, material: Material) => ReferenceSurface;
/** Snapshot already-loaded visible static Three meshes, including factory meshes.
 * The caller resolves the real material recipe to an explicit opaque material approximation.
 * Unsupported geometry fails rather than silently pretending to be photographic truth. */
export function snapshotReferenceScene(root: Object3D, resolve: ResolveReferenceSurface,
  maxTriangles=100_000): ReferenceTriangle[] {
  if (!Number.isSafeInteger(maxTriangles)||maxTriangles<1||maxTriangles>1_000_000)
    throw new RangeError('Invalid snapshot budget');
  root.updateWorldMatrix(true,true);
  const result: ReferenceTriangle[]=[];
  root.traverseVisible(object=>{
    if (!(object instanceof Mesh)) return;
    if ('isSkinnedMesh' in object || 'isInstancedMesh' in object || 'isBatchedMesh' in object
      || object.morphTargetInfluences?.some(n=>n!==0))
      throw new Error('Reference snapshot requires baked static geometry: '+object.name);
    const geometry=object.geometry, pos=geometry.getAttribute('position'), index=geometry.index;
    if (!pos || pos.itemSize!==3) throw new Error('Missing reference positions');
    const count=index?.count??pos.count;
    const start=geometry.drawRange.start, end=Math.min(count,start+geometry.drawRange.count);
    if (!Number.isSafeInteger(start)||start<0||start%3||end%3||end<start)
      throw new Error('Unsupported reference draw range');
    const groups=Array.isArray(object.material)?geometry.groups:[{start:0,count,materialIndex:0}];
    if (!groups.length) throw new Error('Missing reference material groups');
    const vertex=(i:number): RGB=>{
      const j=index?index.getX(i):i;
      if (!Number.isSafeInteger(j)||j<0||j>=pos.count) throw new Error('Invalid reference index');
      const p=new Vector3(pos.getX(j),pos.getY(j),pos.getZ(j)).applyMatrix4(object.matrixWorld);
      return [p.x,p.y,p.z];
    };
    for(const g of groups){
      const first=Math.max(start,g.start), last=Math.min(end,g.start+g.count);
      if(last<=first) continue;
      if(first%3||last%3) throw new Error('Unsupported reference material group');
      const material=Array.isArray(object.material)?object.material[g.materialIndex??0]:object.material;
      if(!material) throw new Error('Missing reference material');
      if(!material.visible) continue;
      const surface=resolve(object,material);
      for(let i=first;i<last;i+=3){
        if(result.length>=maxTriangles) throw new RangeError('Reference snapshot triangle budget');
        result.push({a:vertex(i),b:vertex(i+1),c:vertex(i+2),...surface});
      }
    }
  });
  return result;
}
