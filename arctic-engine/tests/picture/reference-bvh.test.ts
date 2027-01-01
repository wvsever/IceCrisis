import { describe, expect, it } from 'vitest';
import { BoxGeometry, Mesh, MeshStandardMaterial, Group } from 'three';
import { buildReferenceBVH, type ReferenceTriangle } from '../../picture/reference/bvh.ts';
import { snapshotReferenceScene } from '../../picture/reference/scene.ts';

const triangle=(x:number):ReferenceTriangle=>({a:[x,0,0],b:[x+1,0,0],c:[x,1,0],
  albedo:[0.5,0.5,0.5],emission:[0,0,0]});
describe('reference BVH storage contract',()=>{
  it('packs leaf bounds, ordered vertices and escape indices',()=>{
    const b=buildReferenceBVH([triangle(4)]);
    expect(Array.from(b.nodes)).toEqual([4,0,0,0,5,1,0,0,0,1,1,0]);
    expect(b.triangles.length).toBe(20);
    expect(b.triangles[0]).toBe(4);
  });
  it('packs optional GGX parameters without changing stride or Lambertian defaults',()=>{
    const b=buildReferenceBVH([{...triangle(0),roughness:0,metallic:0.75},triangle(2)]);
    expect(b.triangles.length).toBe(40);
    expect(b.triangles[3]).toBeCloseTo(0.045);
    expect(b.triangles[7]).toBe(0.75);
    expect(b.triangles[11]).toBe(1);
    expect([b.triangles[23],b.triangles[27],b.triangles[31]]).toEqual([0,0,0]);
    expect(()=>buildReferenceBVH([{...triangle(0),metallic:NaN}])).toThrow();
    expect(()=>buildReferenceBVH([{...triangle(0),roughness:1.1}])).toThrow();
  });
  it('covers every primitive once and permits stackless traversal',()=>{
    const b=buildReferenceBVH(Array.from({length:31},(_,i)=>triangle(30-i)));
    let count=0;
    for(let i=0;i<b.nodeCount;i++){
      const n=b.nodes.subarray(i*12,i*12+12);
      expect(n[10]).toBeGreaterThan(i);
      expect(n[10]).toBeLessThanOrEqual(b.nodeCount);
      count+=n[9]!;
      if(n[9])expect(n[10]).toBe(i+1);
    }
    expect(count).toBe(31);
    expect(b.nodes[10]).toBe(b.nodeCount);
    expect(new Set(Array.from({length:31},(_,i)=>b.triangles[i*20])).size).toBe(31);
  });
  it('rejects invalid input rather than producing invalid storage',()=>{
    expect(()=>buildReferenceBVH([])).toThrow();
    expect(()=>buildReferenceBVH([triangle(NaN)])).toThrow();
    expect(()=>buildReferenceBVH([{...triangle(0),albedo:[2,0,0]}])).toThrow();
  });
  it('snapshots world-space indexed meshes and rejects a triangle over budget',()=>{
    const geometry=new BoxGeometry(), material=new MeshStandardMaterial();
    try{
      const mesh=new Mesh(geometry,material), root=new Group();
      root.add(mesh);root.position.x=10;
      const surface=()=>({albedo:[0.5,0.5,0.5] as const, emission:[0,0,0] as const});
      const t=snapshotReferenceScene(root,surface);
      expect(t.length).toBe(12);
      expect(t.every(v=>v.a[0]>=9.5&&v.a[0]<=10.5)).toBe(true);
      expect(()=>snapshotReferenceScene(root,surface,11)).toThrow();
      mesh.visible=false;
      expect(snapshotReferenceScene(root,surface)).toEqual([]);
    }finally{geometry.dispose();material.dispose();}
  });
});
