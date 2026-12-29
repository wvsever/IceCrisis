"""Generate a review-only rest-pose Blender shape-key experiment.

No runtime export, physics integration, canonical asset mutation or acceptance.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
REPO = next(p for p in HERE.parents if (p / ".git").exists())
sys.path.insert(0,str(REPO/"games/arctic-leap/factory/producer"))
import bear
import bear_rig
import blender_io
from paw_load import deform
sys.path.insert(0,str(HERE.parent/"limb-v1"))
from limb_profile import review_field
from build_review import render


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--load",type=float,choices=(0.,.5,1.),required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head = subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    if head != args.expected_head or subprocess.check_output(
            ["git","-C",str(REPO),"status","--porcelain"],text=True).strip():
        parser.error("Exact clean checkout required")
    if bpy.app.version != (4,5,14):
        parser.error("Use pinned Blender 4.5.14")
    out = args.out.resolve()
    if out == REPO or REPO in out.parents:
        parser.error("Generate review outside repository")
    out.mkdir(parents=True,exist_ok=False)
    bear.field = review_field(bear.field,bear_rig.SHIFT)
    facts = bear.build()
    rig = bpy.data.objects["Bear rig"]
    rig.data.pose_position = "REST"
    # The detail mesh combines claws and facial parts. Do not bend claws in
    # this experiment: per-claw rigid attachment grouping is not yet exposed.
    objects = [bpy.data.objects[n] for n in ("Bear body","Bear fur cards")]
    keys = []
    stats = {}
    for obj in objects:
        if obj.data.shape_keys is not None:
            raise ValueError("Unexpected existing shape keys")
        obj.shape_key_add(name="Basis")
        raw = np.empty(len(obj.data.vertices)*3,np.float32)
        obj.data.vertices.foreach_get("co",raw)
        p = raw.reshape(-1,3) @ blender_io.AXES
        stats[obj.name] = {}
        for front,pivot,angle in ((True,bear_rig.WRIST,bear_rig.FORE_OUT),
                                   (False,bear_rig.ANKLE,bear_rig.HIND_OUT)):
            for side,label in ((1,"L"),(-1,"R")):
                name = ("fore" if front else "hind")+"."+label
                changed = deform(p,pivot,angle,side,front,1.)
                delta = np.linalg.norm(changed-p,axis=1)
                key = obj.shape_key_add(name=name)
                key.data.foreach_set("co",(changed @ blender_io.AXES.T).astype(np.float32).ravel())
                keys.append((name,key))
                stats[obj.name][name] = {"affected":int(np.count_nonzero(delta)),
                                         "maximumOffsetMetres":float(delta.max())}
    # Avoid duplicated cameras/lights from the limb-v1 renderer by building
    # one matched camera set ourselves through its single render call.
    # Save the editable rest experiment before adding diagnostic cameras.
    blender_io.save(out/"paw-load-review.blend")
    # Each invocation uses the same fixed cameras and an explicit review load.
    # The saved master always defaults to zero.
    for _,key in keys:
        key.value = args.load
    bpy.context.view_layer.update()
    render(out)
    report = {"head":head,"facts":facts,"meshDisplacement":stats,
              "renderLoad":args.load,"renderState":"all four paw loads equal; claws unchanged",
              "scope":"rest-only DEV shape experiment; no runtime export",
              "hashes":{p.name:hashlib.sha256(p.read_bytes()).hexdigest()
                        for p in sorted(out.iterdir()) if p.is_file()}}
    (out/"report.json").write_text(json.dumps(report,indent=2)+"\n")


if __name__ == "__main__":
    main()
