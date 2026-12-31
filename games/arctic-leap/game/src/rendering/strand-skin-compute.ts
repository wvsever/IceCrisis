import { Matrix4, type SkinnedMesh } from 'three';
import { StorageBufferAttribute, type Node } from 'three/webgpu';
import { attribute, Fn, instanceIndex, positionGeometry, storage, uint, vec4 } from 'three/tsl';
import type { NativeCompute } from '../../../../../arctic-engine/gpu/compute/native-compute.ts';
import type { StrandRoot } from './strand-roots';
import { strandSkinInputs, updateStrandPalette } from './strand-skin';

type Vec3 = Node<'vec3'>;
type Vec4 = Node<'vec4'>;
type Uint = Node<'uint'>;

/** Session-owned, opt-in skin attachment workload. The static source mesh,
 * root identity and output remain resident. A single compute dispatch per
 * prepared pose produces the frame consumed directly by the ribbon shader.
 * No normal-frame readback, fence, allocation or source mesh mutation. */
export function createNativeStrandSkin(compute: NativeCompute, id: string, mesh: SkinnedMesh, roots: readonly StrandRoot[]) {
  const source = mesh.geometry, skeleton = mesh.skeleton;
  const capacity = roots.length;
  if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 262144 ||
      Math.ceil(capacity/64)>compute.capabilities.maxComputeWorkgroupsPerDimension)
    throw Error('Invalid strand skin capacity');
  const data = strandSkinInputs(mesh,roots);
  const bytes = [data.vertices.byteLength,data.descriptors.byteLength,data.palette.byteLength,capacity*64];
  if(bytes.some(n=>n>compute.capabilities.maxStorageBufferBindingSize||n>compute.capabilities.maxBufferSize))
    throw Error('Strand skin storage exceeds admitted device limit');
  const vertices = storage(new StorageBufferAttribute(data.vertices,4),'vec4').toReadOnly();
  const descriptors = storage(new StorageBufferAttribute(data.descriptors,4),'vec4').toReadOnly();
  const paletteAttribute = new StorageBufferAttribute(data.palette,4);
  const palette = storage(paletteAttribute,'vec4').toReadOnly();
  const outputAttribute = new StorageBufferAttribute(new Float32Array(capacity*16),4);
  const output = storage(outputAttribute,'vec4');
  const read = storage(outputAttribute,'vec4').toReadOnly();
  const kernel = Fn(()=>{
    const at = instanceIndex.mul(uint(5));
    const corners=descriptors.element(at).toVar();
    const bary=descriptors.element(at.add(uint(1))).toVar();
    const skin = (corner: Uint)=>{
      const offset=corner.mul(uint(3));
      const p=vertices.element(offset).toVar();
      const joints=vertices.element(offset.add(uint(1))).toVar();
      const weights=vertices.element(offset.add(uint(2))).toVar();
      const column=(c:number):Vec4=>{
        const bone=(j:Node<'float'>)=>palette.element(uint(j).mul(uint(4)).add(uint(c)));
        return bone(joints.x).mul(weights.x).add(bone(joints.y).mul(weights.y))
          .add(bone(joints.z).mul(weights.z)).add(bone(joints.w).mul(weights.w)).toVar();
      };
      return {p,x:column(0),y:column(1),z:column(2),t:column(3)};
    };
    const a=skin(uint(corners.x)), b=skin(uint(corners.y)), c=skin(uint(corners.z));
    const point=(m:typeof a)=>m.x.mul(m.p.x).add(m.y.mul(m.p.y)).add(m.z.mul(m.p.z)).add(m.t);
    const center=point(a).mul(bary.x).add(point(b).mul(bary.y)).add(point(c).mul(bary.z)).xyz;
    const blend=(key:'x'|'y'|'z')=>a[key].mul(bary.x).add(b[key].mul(bary.y)).add(c[key].mul(bary.z)).xyz.toVar();
    const x=blend('x'), y=blend('y'), z=blend('z');
    const direction=(v:Vec3)=>x.mul(v.x).add(y.mul(v.y)).add(z.mul(v.z));
    const safeUnit=(v:Vec3)=>v.div(v.length().max(1e-8));
    const n=direction(descriptors.element(at.add(uint(2))).xyz);
    const g=direction(descriptors.element(at.add(uint(3))).xyz);
    const s=direction(descriptors.element(at.add(uint(4))).xyz);
    const i=instanceIndex.mul(uint(4));
    output.element(i).assign(vec4(center,1));
    output.element(i.add(uint(1))).assign(vec4(safeUnit(n),0));
    output.element(i.add(uint(2))).assign(vec4(g,0));
    output.element(i.add(uint(3))).assign(vec4(safeUnit(s),0));
  })().compute(capacity,[64]);
  const logicalBytes=bytes.reduce((a,b)=>a+b,0);
  compute.registerTsl(id,kernel,logicalBytes);
  const scratch=new Matrix4();
  // Shared read-only posed frame; AR-03 consumes the same resident output.
  const frameNode = () => {
    const i=instanceIndex.mul(uint(4));
    return { root:read.element(i).xyz, normal:read.element(i.add(uint(1))).xyz,
      groom:read.element(i.add(uint(2))).xyz, side:read.element(i.add(uint(3))).xyz };
  };
  return {
    frameNode,
    capacity, logicalBytes, outputAttribute, paletteUploadBytes:data.palette.byteLength,
    /** Called after animation/world updates and before either camera pass.
     * Same prepared output can be shared by main/reflection view prefixes. */
    prepare(){
      if(mesh.geometry!==source || mesh.skeleton!==skeleton) throw Error('Strand skin source changed');
      updateStrandPalette(mesh,data.palette,scratch);
      paletteAttribute.needsUpdate=true;
      compute.submitTsl(id);
    },
    positionNode(){
      const {root, normal:n, groom:g, side:s}=frameNode();
      const t=positionGeometry.y, detail=attribute('strandDetail','vec2');
      return root.add(g.mul(t)).add(n.mul(g.length().mul(0.5).mul(t).mul(t.oneMinus())))
        .add(s.mul(detail.x.mul(t.oneMinus()).mul(positionGeometry.x)));
    },
  };
}
