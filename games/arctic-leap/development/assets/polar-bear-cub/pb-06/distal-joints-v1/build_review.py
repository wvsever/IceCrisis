"""Produce matched DEV baseline/candidate and CPU deformation diagnostics."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
REPO = next(p for p in HERE.parents if (p/".git").exists())
sys.path.insert(0,str(REPO/"games/arctic-leap/factory/producer"))
import bear
import bear_rig
import bear_motion
import worker
from bear_rig_contract import skin_diagnostics
from distal_weights import correct, regions, skin_points, area_metrics


def compare(verts, tri, kind, bones, names, base, candidate):
    # Evaluate the same R-space source mesh and same exact solved poses.
    rest = bear_rig.reach(verts)
    rig = bear_rig.export_skeleton(bones)
    changed = np.any(base != candidate,axis=1)
    selected = {}
    for key,_,_,mask,_ in regions(verts,bones):
        # Include unaffected neighboring skin triangles crossing the joint band.
        select = (kind[tri] == bear.FUR).all(axis=1) & (mask[tri]>0).any(axis=1)
        faces = tri[select]
        if len(faces):
            used, mapped = np.unique(faces,return_inverse=True)
            selected[key] = (used,mapped.reshape(-1,3))
    frames = {}
    for clip, poses in bear_motion.clips(rig).items():
        indices = sorted({0,len(poses)//2,len(poses)-1})
        frames[clip] = {}
        for i in indices:
            pair = {}
            for key,(used,faces) in selected.items():
                points = rest[used]
                pair[key] = {
                    "baseline": area_metrics(points,skin_points(points,names,base[used],rig,poses[i]),faces),
                    "candidate": area_metrics(points,skin_points(points,names,candidate[used],rig,poses[i]),faces)}
            frames[clip][str(i)] = pair
    return {"changed_vertices":int(changed.sum()),"sampled_clip_frames":frames,
            "method":"CPU linear blend, source triangles; not evaluated Blender or GLB evidence"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--variant",choices=("baseline","pb06"),required=True)
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head = subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    if head != args.expected_head or subprocess.check_output(
            ["git","-C",str(REPO),"status","--porcelain"],text=True).strip():
        parser.error("Exact clean checkout required")
    if bpy.app.version != (4,5,14):
        parser.error("Use pinned Blender 4.5.14")
    out = args.out.resolve()
    if out == REPO or REPO in out.parents:
        parser.error("Generate drafts outside repository")
    out.mkdir(parents=True,exist_ok=False)
    original = bear.weigh
    evidence = {}

    def weigh(verts,tri,kind,bones):
        names, baseline = original(verts,tri,kind,bones)
        proposal, report = correct(verts,names,baseline,bones,kind == bear.FUR)
        # Match the producer's pad-to-nearest-skin attachment after correction.
        pads, fur = np.flatnonzero(kind == bear.PAD), np.flatnonzero(kind == bear.FUR)
        source = fur[bear.nearest(verts[pads],verts[fur])]
        changed = np.any(proposal[source] != baseline[source],axis=1)
        proposal[pads[changed]] = proposal[source[changed]]
        evidence.update({"joints":report,"pads_rebound":int(changed.sum()),
                         "baseline":skin_diagnostics(names,baseline,bones),
                         "proposal":skin_diagnostics(names,proposal,bones),
                         "deformation":compare(verts,tri,kind,bones,names,baseline,proposal)})
        return names, proposal if args.variant == "pb06" else baseline

    bear.weigh = weigh
    try:
        facts = worker.build("polar-bear-cub",out)
    finally:
        bear.weigh = original
    report = {"head":head,"variant":args.variant,"facts":facts,
              "weight_space":"A1","deformation_space":"R","evidence":evidence,
              "hashes":{p.name:hashlib.sha256(p.read_bytes()).hexdigest()
                        for p in sorted(out.iterdir()) if p.is_file()},
              "scope":"regenerated DEV draft; not approved master, TST or PRD"}
    (out/"pb06-distal-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")


if __name__ == "__main__":
    main()
