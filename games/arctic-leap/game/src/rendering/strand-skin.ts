import { Matrix4, Vector3, type SkinnedMesh } from 'three';
import type { StrandRoot } from './strand-roots';

/** Immutable source layout: three vec4s per vertex (position, joints,
 * weights), five vec4s per strand (corners, barycentrics, normal, groom,
 * side). Indices are exactly representable f32 integers. */
export function strandSkinInputs(mesh: SkinnedMesh, roots: readonly StrandRoot[]) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const bones = mesh.skeleton.bones.length;
  if (!position || !skinIndex || !skinWeight || position.itemSize !== 3 ||
      skinIndex.itemSize !== 4 || skinWeight.itemSize !== 4 ||
      position.count !== skinIndex.count || position.count !== skinWeight.count ||
      position.count >= 2 ** 24 || bones < 1 || bones >= 2 ** 24 ||
      mesh.skeleton.boneInverses.length !== bones || !roots.length)
    throw Error('Invalid strand skin layout');
  const vertices = new Float32Array(position.count * 12);
  for (let i = 0; i < position.count; i++) {
    const xyz = [position.getX(i), position.getY(i), position.getZ(i)];
    const joints = [skinIndex.getX(i), skinIndex.getY(i), skinIndex.getZ(i), skinIndex.getW(i)];
    const weights = [skinWeight.getX(i), skinWeight.getY(i), skinWeight.getZ(i), skinWeight.getW(i)];
    if (!xyz.every(Number.isFinite) || joints.some(j => !Number.isInteger(j) || j < 0 || j >= bones) ||
        weights.some(w => !Number.isFinite(w) || w < 0) || Math.abs(weights.reduce((a,b)=>a+b,0)-1) > 0.001)
      throw Error('Invalid skin vertex ' + i);
    vertices.set([...xyz, 1, ...joints, ...weights], i*12);
  }
  const descriptors = new Float32Array(roots.length * 20);
  roots.forEach((root,i) => {
    const { vertices: corners, barycentric: b } = root;
    if (corners.some(v=>!Number.isInteger(v)||v<0||v>=position.count) ||
        b.some(w=>!Number.isFinite(w)||w<0||w>1) || Math.abs(b.reduce((a,c)=>a+c,0)-1)>1e-6 ||
        ![...root.normal.toArray(),...root.groom.toArray(),...root.side.toArray()].every(Number.isFinite))
      throw Error('Invalid strand descriptor ' + i);
    descriptors.set([...corners,0,...b,0,...root.normal.toArray(),0,...root.groom.toArray(),0,...root.side.toArray(),0],i*20);
  });
  return { vertices, descriptors, palette: new Float32Array(bones*16) };
}

/** Current mesh-local affine joint palette. Caller updates the entire scene's
 * matrixWorld (including SkinnedMesh.bindMatrixInverse) before preparing.
 * Only O(bones) CPU work and upload per pose; no per-strand CPU update. */
export function updateStrandPalette(mesh: SkinnedMesh, target: Float32Array, scratch: Matrix4) {
  const { bones, boneInverses } = mesh.skeleton;
  if (target.length !== bones.length*16 || boneInverses.length !== bones.length)
    throw Error('Strand skeleton changed');
  if (mesh.morphTargetInfluences?.some(x=>x!==0)) throw Error('Active morphs not supported by strand skin');
  for(let i=0;i<bones.length;i++){
    scratch.multiplyMatrices(mesh.bindMatrixInverse,bones[i]!.matrixWorld).multiply(boneInverses[i]!).multiply(mesh.bindMatrix);
    if(!scratch.elements.every(Number.isFinite)) throw Error('Invalid strand bone matrix');
    scratch.toArray(target,i*16);
  }
}

/** Independent CPU qualification oracle using Three's own bone transform.
 * Root = barycentric sum of individually skinned triangle corners, NOT a
 * skinning transform of an interpolated point/weight pair. Directions use
 * the same barycentric blend of the per-corner affine linear maps.
 * The current representation assumes skeletal LBS, not morph deformation. */
export function posedStrandReference(mesh: SkinnedMesh, root: StrandRoot): Float32Array {
  const p = mesh.geometry.getAttribute('position');
  const center = new Vector3(), normal = new Vector3(), groom = new Vector3(), side = new Vector3();
  const rest = new Vector3(), posed = new Vector3(), endpoint = new Vector3();
  for(let j=0;j<3;j++){
    const i=root.vertices[j]!, w=root.barycentric[j]!;
    rest.fromBufferAttribute(p,i); posed.copy(rest); mesh.applyBoneTransform(i,posed);
    center.addScaledVector(posed,w);
    for(const [input,output] of [[root.normal,normal],[root.groom,groom],[root.side,side]] as const){
      endpoint.copy(rest).add(input); mesh.applyBoneTransform(i,endpoint);
      output.addScaledVector(endpoint.sub(posed),w);
    }
  }
  return new Float32Array([...center.toArray(),1,...normal.normalize().toArray(),0,...groom.toArray(),0,...side.normalize().toArray(),0]);
}
