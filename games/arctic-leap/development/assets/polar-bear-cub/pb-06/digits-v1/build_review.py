"""Generate a neutral-control DEV digit master and GLB; no runtime replacement."""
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
import bear_face
import bear_rig
import worker
from bear_rig_contract import skin_diagnostics
from digit_rig import VERSION,digit_layout,extend,digit_weights,append_controls


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--expected-head",required=True)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head=subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    if head!=args.expected_head or subprocess.check_output(
            ["git","-C",str(REPO),"status","--porcelain"],text=True).strip():
        parser.error("Exact clean checkout required")
    if bpy.app.version!=(4,5,14):
        parser.error("Use pinned Blender 4.5.14")
    out=args.out.resolve()
    if out==REPO or REPO in out.parents:
        parser.error("Generate drafts outside repository")
    out.mkdir(parents=True,exist_ok=False)
    layout=digit_layout(bear_face.toes,bear_face.paw_place)
    old_weigh,old_export,old_clips,old_claws=bear.weigh,bear.export_skeleton,bear.clips,bear_face.claws
    evidence={}

    def weigh(verts,tri,kind,bones):
        names,baseline=old_weigh(verts,tri,kind,bones)
        names,weights,metrics=digit_weights(verts,names,baseline,layout,kind==bear.FUR)
        pads,fur=np.flatnonzero(kind==bear.PAD),np.flatnonzero(kind==bear.FUR)
        source=fur[bear.nearest(verts[pads],verts[fur])]
        changed=np.any(weights[source,len(baseline[0]):]>0,axis=1)
        weights[pads[changed]]=weights[source[changed]]
        evidence["skin"]={"transfers":metrics,"pads_rebound":int(changed.sum()),
                          **skin_diagnostics(names,weights,extend(bones,layout))}
        return names,weights

    def export(bones):
        rest=old_export(bones)
        return extend(rest,{n:(bear_rig.reach(a),bear_rig.reach(b),p)
                            for n,(a,b,p) in layout.items()})

    def claws():
        parts=old_claws()
        if len(parts)!=20:
            raise ValueError("claw inventory changed")
        result=[]
        for (part,parent),(name,(_,_,expected)) in zip(parts,layout.items()):
            if parent!=expected:
                raise ValueError("claw ordering or parent changed")
            result.append((part,name))
        return result

    def clips(bones):
        extra={n:bones[n] for n in layout}
        base={n:b for n,b in bones.items() if n not in layout}
        motions=old_clips(base)
        for frames in motions.values():
            for pose in frames:
                append_controls(pose,bones,extra)
        # Review explicit control endpoints separately; do not alter clips.
        pose=motions["idle"][0]
        names=list(extra)
        evidence["neutral_endpoints"]={n:pose.point(n,extra[n][1]).tolist() for n in names}
        append_controls(pose,bones,extra,{n:(.20,.06*(int(n.split(".")[1][-1])-3)/2)
                                         for n in names})
        evidence["flexed_endpoints"]={n:pose.point(n,extra[n][1]).tolist() for n in names}
        append_controls(pose,bones,extra)
        return motions

    bear.weigh,bear.export_skeleton,bear.clips,bear_face.claws=weigh,export,clips,claws
    try:
        facts=worker.build("polar-bear-cub",out)
    finally:
        bear.weigh,bear.export_skeleton,bear.clips,bear_face.claws=old_weigh,old_export,old_clips,old_claws
    report={"head":head,"interface":VERSION,"facts":facts,"evidence":evidence,
            "hashes":{p.name:hashlib.sha256(p.read_bytes()).hexdigest()
                      for p in sorted(out.iterdir()) if p.is_file()},
            "scope":"regenerated DEV draft; neutral digits in canonical clips; no TST or PRD"}
    (out/"pb06-digit-report.json").write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")


if __name__=="__main__":
    main()
