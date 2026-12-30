"""Generate editable, zero-default corrective shape keys for exact pose review."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import bpy
import numpy as np

HERE=Path(__file__).resolve().parent
REPO=next(p for p in HERE.parents if (p/".git").exists())
sys.path.insert(0,str(REPO/"games/arctic-leap/factory/producer"))
import bear
import bear_rig
import bear_motion
import blender_io
from corrective_shapes import correction,peak_frames,skin_points


def mesh_arrays(obj,names):
    positions=np.empty(len(obj.data.vertices)*3,np.float32)
    obj.data.vertices.foreach_get("co",positions)
    weights=np.zeros((len(obj.data.vertices),len(names)))
    for vertex in obj.data.vertices:
        for group in vertex.groups:
            name=obj.vertex_groups[group.group].name
            weights[vertex.index,names.index(name)]=group.weight
    return positions.reshape(-1,3).astype(float)@blender_io.AXES,weights


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--clip",choices=("walk","run","crouch","launch","land","climb"),required=True)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head=subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    if head!=args.expected_head or subprocess.check_output(
            ["git","-C",str(REPO),"status","--porcelain"],text=True).strip():
        parser.error("Exact clean checkout required")
    if bpy.app.version!=(4,5,14):
        parser.error("Use pinned Blender 4.5.14")
    out=args.out.resolve()
    if out==REPO or REPO in out.parents:
        parser.error("Generate review outside repository")
    out.mkdir(parents=True,exist_ok=False)
    facts=bear.build()
    bones=bear_rig.export_skeleton()
    names=list(bones)
    motions=bear_motion.clips(bones)
    peaks=peak_frames(bones,motions)
    # Choose the exact unique peak frames for this requested clip.
    indices=sorted({x["frame"] for x in peaks[args.clip].values()})
    rig=bpy.data.objects["Bear rig"]
    rig.data.pose_position="REST"
    # Local corrective experiment only: no export, no drivers or animation
    # mutation. Detail mesh (claws, eyes, mouth) is deliberately untouched.
    report={}
    for obj in [bpy.data.objects[n] for n in ("Bear body","Bear fur cards")]:
        if obj.data.shape_keys is not None:
            raise ValueError("unexpected existing shape keys")
        v,w=mesh_arrays(obj,names)
        obj.shape_key_add(name="Basis")
        stats={}
        for frame in indices:
            pose=motions[args.clip][frame]
            delta,details=correction(v,names,w,bones,pose,np.ones(len(v),bool))
            key=obj.shape_key_add(name=f"PB06_{args.clip}_{frame}")
            key.data.foreach_set("co",((v+delta)@blender_io.AXES.T).astype(np.float32).ravel())
            key.value=0.
            length=np.linalg.norm(delta,axis=1)
            posed_before=skin_points(v,names,w,bones,pose)
            posed_after=skin_points(v+delta,names,w,bones,pose)
            stats[str(frame)]={"changed_vertices":int(np.count_nonzero(length>1e-10)),
                               "max_rest_offset_m":float(length.max(initial=0.)),
                               "max_cpu_posed_offset_m":float(np.linalg.norm(posed_after-posed_before,axis=1).max(initial=0.)),
                               "joints":details}
        report[obj.name]=stats
    blender_io.save(out/"correctives-review.blend")
    evidence={"head":head,"clip":args.clip,"facts":facts,"selected_frames":indices,
              "peak_rotation_witnesses":peaks,"shape_diagnostics":report,
              "hashes":{"correctives-review.blend":hashlib.sha256((out/"correctives-review.blend").read_bytes()).hexdigest()},
              "scope":"original regenerated DEV review master; zero-default keys; no GLB or runtime correction"}
    (out/"pb06-correctives-report.json").write_text(json.dumps(evidence,indent=2,allow_nan=False)+"\n")


if __name__=="__main__":
    main()
