"""Generate a separate rigged PB03 DEV review build, never a stage promotion."""
import argparse
import hashlib
import json
from pathlib import Path
import struct
import subprocess
import sys

import bpy
import numpy as np

HERE=Path(__file__).resolve().parent
REPO=next(p for p in HERE.parents if (p/".git").exists())
sys.path.insert(0,str(REPO/"games/arctic-leap/factory/producer"))
import bear
import bear_face
import bear_rig
import blender_io
import worker
# Blender's -P launcher does not add the script directory to sys.path.
sys.path.insert(0, str(HERE))
from head_profile_v4 import inverse_field


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def inspect_master():
    rig=bpy.data.objects["Bear rig"]
    expected=bear_rig.export_skeleton()
    if set(expected)!=set(b.name for b in rig.data.bones):
        raise ValueError("Unexpected joint inventory")
    for bone in rig.data.bones:
        head,tail,parent=expected[bone.name]
        if (bone.parent.name if bone.parent else None)!=parent:
            raise ValueError("Changed rig parent")
        np.testing.assert_allclose(bone.head_local,blender_io.AXES@head,atol=1e-6,rtol=0)
        np.testing.assert_allclose(bone.tail_local,blender_io.AXES@tail,atol=1e-6,rtol=0)
    clips=sorted(track.name for track in rig.animation_data.nla_tracks)
    if not clips or len(clips)!=len(set(clips)):
        raise ValueError("Missing or duplicate animation tracks")
    meshes={}
    for name in ("Bear body","Bear fur cards","Bear eyes and claws"):
        obj=bpy.data.objects[name]
        if not any(m.type=="ARMATURE" and m.object==rig for m in obj.modifiers):
            raise ValueError("Missing skin binding: "+name)
        if not len(obj.data.vertices) or not len(obj.data.polygons):
            raise ValueError("Empty mesh: "+name)
        sums=[]
        for v in obj.data.vertices:
            weights=[g.weight for g in v.groups if g.weight>0]
            if not 1<=len(weights)<=4 or not np.isfinite(weights).all():
                raise ValueError("Invalid skin weights: "+name)
            sums.append(abs(sum(weights)-1.))
        if max(sums)>1e-4:
            raise ValueError("Unnormalized skin weights: "+name)
        meshes[name]={"vertices":len(obj.data.vertices),"polygons":len(obj.data.polygons),
                      "max_weight_sum_error":max(sums)}
    return {"joints":len(expected),"clips":clips,"meshes":meshes}


def inspect_glb(path, clips):
    data=path.read_bytes()
    magic,version,length=struct.unpack_from("<4sII",data)
    size,kind=struct.unpack_from("<I4s",data,12)
    if magic!=b"glTF" or version!=2 or length!=len(data) or kind!=b"JSON":
        raise ValueError("Invalid GLB header")
    doc=json.loads(data[20:20+size])
    if len(doc.get("skins",[]))!=1 or sorted(a["name"] for a in doc.get("animations",[]))!=clips:
        raise ValueError("GLB skin/animation inventory mismatch")
    if any("uri" in entry for key in ("buffers","images") for entry in doc.get(key,[])):
        raise ValueError("Unexpected external dependency")
    for mesh in doc["meshes"]:
        for primitive in mesh["primitives"]:
            if not {"JOINTS_0","WEIGHTS_0"}<=set(primitive["attributes"]):
                raise ValueError("Unskinned GLB primitive")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--head",required=True)
    parser.add_argument("--review",required=True,type=Path)
    parser.add_argument("--out",required=True,type=Path)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head=subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    if head!=args.head or subprocess.check_output(["git","-C",str(REPO),"status","--porcelain","--untracked-files=no"],text=True).strip():
        parser.error("Expected clean exact-head checkout")
    if bpy.app.version!=(4,5,14):
        parser.error("Use pinned Blender 4.5.14")
    review=json.loads(args.review.read_text())
    if review.get("head")!=head or review.get("component_revision")!="head-v4":
        parser.error("Expected exact-head v4 review")
    audit=review["mesh_audit"]
    fraction=audit["applied_sculpt_fraction"]
    if audit["new_collapsed_triangles"] or audit["reversed_triangles"]:
        parser.error("Review mesh failed audit")
    out=args.out.resolve()
    if out==REPO or REPO in out.parents:
        parser.error("Generate review output outside repository")
    out.mkdir(parents=True,exist_ok=False)
    # Scoped to this isolated process; no shared producer file or rig mutation.
    original=bear.field
    bear.field=inverse_field(original,bear_rig.SHIFT,bear_rig.EYE,bear_face.mouth,fraction)
    try:
        facts=worker.build("polar-bear-cub",out)
    finally:
        bear.field=original
    # worker reopens the actual saved master for the canonical export.
    structure=inspect_master()
    inspect_glb(out/"model.glb",structure["clips"])
    report={"head":head,"revision":"head-v4","blender":bpy.app.version_string,
            "scope":"regenerated isolated PB03 rigged review; not integrated DEV/TST/PRD",
            "source_review_sha256":sha(args.review),"applied_sculpt_fraction":fraction,
            "facts":facts,"structure":structure,
            "files":{p.name:{"bytes":p.stat().st_size,"sha256":sha(p)}
                     for p in (out/"master.blend",out/"model.glb")}}
    (out/"rigged-review.json").write_text(json.dumps(report,indent=2)+"\n")

if __name__=="__main__":
    main()
