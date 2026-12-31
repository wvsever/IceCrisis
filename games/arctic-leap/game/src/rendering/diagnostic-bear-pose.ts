import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments, Vector3, type Bone, type Object3D,
  type PerspectiveCamera, type SkinnedMesh } from 'three';
import { screenPoint } from '../camera/evidence';
import type { DiagnosticPose } from '../camera/diagnostic-presentation';
import type { ClipBlendSnapshot } from '../../../../../arctic-engine/creatures/clips.ts';
import type { PawContactDiagnostic } from './contact';

type XYZ = [number, number, number];
type JointSample = { name: string; parent: string | null; world: XYZ; local: XYZ;
  rotation: [number, number, number, number]; projection: ReturnType<typeof screenPoint> };
const legNames = ['L', 'R'].flatMap(side => [
  ['fore-' + side, 'upperarm.' + side, 'forearm.' + side, 'paw.' + side, 'fingers.' + side],
  ['hind-' + side, 'thigh.' + side, 'shin.' + side, 'foot.' + side, 'toes.' + side],
]);
const canonical = (name: string) => name.replace(/\./g, '');
const finite = (numbers: readonly number[]) => numbers.every(Number.isFinite);

export interface BearPoseFrame {
  mode: DiagnosticPose;
  overlaySegments: number;
  joints: JointSample[];
  limbs: { id: string; jointNames: string[]; upperMetres: number; lowerMetres: number; flexionDegrees: number; pawDegrees: number }[];
  clips: ClipBlendSnapshot['clips'];
  pawContacts: PawContactDiagnostic[];
}

/** Exclude only the view-dependent projection, retaining every measured
 * skeletal, animation, contact and overlay field for same-tick comparison. */
export function poseMeasurements(pose: BearPoseFrame) {
  return { ...pose, joints: pose.joints.map(({ projection: _projection, ...joint }) => joint) };
}

/** Read the actual skin-bound bones, not a second rig or an authored pose
 * fixture. Only the optional scene-owned overlay writes its own buffer. */
export class BearPoseDiagnostics {
  private readonly bones: Bone[];
  private readonly parent: (Bone | null)[];
  private readonly legs: { id: string; indices: number[] }[];
  readonly overlay: LineSegments | null;

  constructor(model: Object3D, private readonly mode: DiagnosticPose) {
    const found = new Set<Bone>();
    model.traverse(object => {
      const mesh = object as SkinnedMesh;
      if (mesh.isSkinnedMesh) for (const bone of mesh.skeleton.bones) found.add(bone);
    });
    this.bones = [...found];
    if (!this.bones.length || this.bones.length > 256) throw Error('Missing or excessive diagnostic skin-bound bones');
    const names = new Map<string, number>();
    this.bones.forEach((bone, index) => {
      const name = canonical(bone.name);
      if (!name || names.has(name)) throw Error('Ambiguous diagnostic bone: ' + bone.name);
      names.set(name, index);
    });
    this.parent = this.bones.map(bone => {
      for (let at = bone.parent; at; at = at.parent) if (found.has(at as Bone)) return at as Bone;
      return null;
    });
    this.legs = legNames.map(([id, ...joints]) => {
      const indices = joints.map(name => names.get(canonical(name)));
      if (indices.some(index => index === undefined)) throw Error('Missing diagnostic limb: ' + id);
      return { id: id!, indices: indices as number[] };
    });
    const segments = this.parent.filter(Boolean).length;
    if (!segments) throw Error('Diagnostic rig has no bone hierarchy');
    if (mode === 'skeleton') {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(new Float32Array(segments * 6), 3));
      const material = new LineBasicMaterial({ color: 0x00ffbb, depthTest: false, depthWrite: false, toneMapped: false });
      this.overlay = new LineSegments(geometry, material);
      this.overlay.name = 'VPT actual skin-bound skeleton';
      this.overlay.frustumCulled = false;
      this.overlay.renderOrder = 10000;
    } else this.overlay = null;
  }

  sample(camera: PerspectiveCamera, blend: ClipBlendSnapshot, pawContacts: PawContactDiagnostic[]): BearPoseFrame {
    const joints = this.bones.map((bone, index): JointSample => {
      const world = bone.getWorldPosition(new Vector3()).toArray();
      const local = bone.position.toArray(), rotation = bone.quaternion.toArray();
      if (!finite([...world, ...local, ...rotation])) throw Error('Nonfinite posed bone: ' + bone.name);
      return { name: bone.name, parent: this.parent[index]?.name ?? null, world, local, rotation,
        projection: screenPoint(camera, { x: world[0], y: world[1], z: world[2] }) };
    });
    const points = joints.map(joint => new Vector3(...joint.world));
    const angle = (a: Vector3, b: Vector3, c: Vector3) => {
      const first = a.clone().sub(b), second = c.clone().sub(b);
      if (Math.min(first.lengthSq(), second.lengthSq()) < 1e-12) throw Error('Degenerate diagnostic limb segment');
      return first.angleTo(second) * 180 / Math.PI;
    };
    const limbs = this.legs.map(({ id, indices }) => {
      const [a,b,c,d] = indices.map(index => points[index]!);
      return { id, jointNames: indices.map(index => joints[index]!.name), upperMetres: a!.distanceTo(b!),
        lowerMetres: b!.distanceTo(c!), flexionDegrees: 180 - angle(a!, b!, c!), pawDegrees: angle(b!, c!, d!) };
    });
    if (!blend.clips.length || blend.clips.some(clip => !finite([clip.time, clip.duration, clip.weight])) ||
      pawContacts.length !== 4) throw Error('Incomplete diagnostic animation/contact evidence');
    let overlaySegments = 0;
    if (this.overlay) {
      const positions = this.overlay.geometry.getAttribute('position');
      this.parent.forEach((parent, index) => {
        if (!parent) return;
        const from = points[this.bones.indexOf(parent)]!, to = points[index]!;
        positions.setXYZ(overlaySegments * 2, from.x, from.y, from.z);
        positions.setXYZ(overlaySegments * 2 + 1, to.x, to.y, to.z);
        overlaySegments++;
      });
      positions.needsUpdate = true;
    }
    return { mode: this.mode, overlaySegments, joints, limbs, clips: blend.clips.map(clip => ({ ...clip })),
      pawContacts: pawContacts.map(paw => ({ ...paw })) };
  }
}
