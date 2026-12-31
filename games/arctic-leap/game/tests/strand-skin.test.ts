import { Bone, BufferAttribute, BufferGeometry, Matrix4, MeshStandardMaterial, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { expect,test } from 'vitest';
import { sampleStrandRoots } from '../src/rendering/strand-roots';
import { posedStrandReference,strandSkinInputs,updateStrandPalette } from '../src/rendering/strand-skin';

test('barycentric root matches individually posed corners and moves with the joint',()=>{
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(new Float32Array([0,0,0,1,0,0,0,0,1]),3));
  geometry.setAttribute('normal',new BufferAttribute(new Float32Array([0,1,0,0,1,0,0,1,0]),3));
  geometry.setAttribute('uv1',new BufferAttribute(new Float32Array([.01,.02,.01,.02,.01,.02]),2));
  geometry.setAttribute('uv2',new BufferAttribute(new Float32Array(6),2));
  geometry.setAttribute('skinIndex',new BufferAttribute(new Uint16Array([0,1,0,0,0,1,0,0,0,1,0,0]),4));
  geometry.setAttribute('skinWeight',new BufferAttribute(new Float32Array([1,0,0,0,0,1,0,0,.5,.5,0,0]),4));
  const material=new MeshStandardMaterial(),mesh=new SkinnedMesh(geometry,material);
  const a=new Bone(),b=new Bone();a.add(b);mesh.add(a);mesh.updateMatrixWorld(true);
  const skeleton=new Skeleton([a,b]);mesh.bind(skeleton);
  const root=sampleStrandRoots(geometry,1,7)[0]!;
  const rest=posedStrandReference(mesh,root);
  expect(rest[0]).toBeCloseTo(root.root.x);expect(rest[2]).toBeCloseTo(root.root.z);
  b.rotation.z=Math.PI/3;b.position.y=.2;mesh.updateMatrixWorld(true);
  const posed=posedStrandReference(mesh,root);
  const expected=new Vector3();
  for(let i=0;i<3;i++){
    const index=root.vertices[i]!;
    expected.addScaledVector(mesh.applyBoneTransform(index,new Vector3().fromBufferAttribute(geometry.getAttribute('position'),index)),root.barycentric[i]!);
  }
  expect(posed[0]).toBeCloseTo(expected.x);expect(posed[1]).toBeCloseTo(expected.y);
  expect(posed[1]).not.toBeCloseTo(rest[1]);
  const data=strandSkinInputs(mesh,[root]);expect(data.vertices.length).toBe(36);expect(data.descriptors.length).toBe(20);
  updateStrandPalette(mesh,data.palette,new Matrix4());
  expect(data.palette.length).toBe(32);expect(data.palette[29]).toBeCloseTo(.2);
  geometry.getAttribute('skinWeight').setX(0,0);
  expect(()=>strandSkinInputs(mesh,[root])).toThrow('Invalid skin vertex');
  skeleton.dispose();material.dispose();geometry.dispose();
});
