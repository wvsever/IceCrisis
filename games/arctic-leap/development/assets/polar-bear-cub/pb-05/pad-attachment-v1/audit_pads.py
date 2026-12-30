"""Measure pad-rim proximity on the existing exact-head PB-05 review master.

Evaluates the existing Blender armature and shape keys; does not edit or save
the source, change the clip, or infer physical contact from unsigned proximity.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE=Path(__file__).resolve().parent
REPO=next(p for p in HERE.parents if (p/".git").exists())
sys.path.insert(0,str(HERE))
sys.path.insert(0,str(REPO/"games/arctic-leap/factory/producer"))
from attachment_metrics import pad_components, match_source, summarize
import bear_face
import bear_rig
import blender_io


def coords(mesh):
    raw=np.empty(len(mesh.vertices)*3,np.float32)
    mesh.vertices.foreach_get("co",raw)
    return raw.reshape(-1,3)


def evaluated(obj):
    bpy.context.view_layer.update()
    ev=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh=ev.to_mesh()
    try:
        # The same object's local coordinate frame is shared by skin and pads.
        result=coords(mesh).astype(float)
        if len(result)!=len(obj.data.vertices):
            raise ValueError("Evaluated topology differs from source")
        return result
    finally:
        ev.to_mesh_clear()


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--review",type=Path,required=True)
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head=subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    if head!=args.expected_head or bpy.app.version!=(4,5,14):
        parser.error("Exact checkout and pinned Blender required")
    if subprocess.check_output(["git","-C",str(REPO),"status","--porcelain"],text=True).strip():
        parser.error("Clean checkout required")
    out=args.out.resolve()
    if out==REPO or REPO in out.parents or out.exists():
        parser.error("Use a new report path outside repository")
    report=json.loads((args.review/"report.json").read_text())
    master=args.review/"paw-load-review.blend"
    digest=hashlib.sha256(master.read_bytes()).hexdigest()
    if report["head"]!=head or report["renderLoad"]!=0 or report["hashes"][master.name]!=digest:
        raise ValueError("Review master identity mismatch")
    bpy.ops.wm.open_mainfile(filepath=str(master),load_ui=False,use_scripts=False)
    obj=bpy.data.objects["Bear body"]
    rig=bpy.data.objects["Bear rig"]
    base=coords(obj.data) @ blender_io.AXES
    source,source_tri=bear_face.pads()
    components=pad_components(source,source_tri)
    if len(components)!=26:
        raise ValueError("Unexpected pad component inventory")
    indices=match_source(bear_rig.reach(source),base)
    pad_ids=set(indices[indices>=0].tolist())
    obj.data.calc_loop_triangles()
    triangles=np.array([tuple(t.vertices) for t in obj.data.loop_triangles],dtype=int)
    skin=triangles[~np.isin(triangles,list(pad_ids)).any(axis=1)]
    # Select a compact rest-space region for each paw once; reuse the same
    # triangles in each evaluated pose, even if the bear is upside down.
    paw_data={}
    split=(bear_rig.WRIST[2]+bear_rig.ANKLE[2])/2
    for front in (True,False):
        for side,label in ((1,"L"),(-1,"R")):
            name=("fore" if front else "hind")+"."+label
            near=(side*base[:,0]>.025)&(base[:,1]<.19)&((base[:,2]>split)==front)
            faces=skin[near[skin].all(axis=1)]
            if not len(faces):
                raise ValueError("No local skin triangles")
            paw_data[name]={"faces":faces,"pads":[]}
    coverage=[]
    for k,(ids,rim) in enumerate(components):
        centre=source[ids].mean(axis=0)
        front=centre[2]>split
        name=("fore" if front else "hind")+("."+"L" if centre[0]>0 else ".R")
        kept=indices[rim]
        kept=kept[kept>=0]
        if len(kept)==0:
            raise ValueError("No surviving rim sample for pad "+str(k))
        paw_data[name]["pads"].append((k,kept))
        coverage.append({"pad":k,"paw":name,"sourceRim":len(rim),"matchedRim":len(kept),
                         "sourceVertices":len(ids),"matchedVertices":int(np.count_nonzero(indices[ids]>=0))})
    for name,paw in paw_data.items():
        expected=6 if name.startswith("fore") else 7
        if len(paw["pads"])!=expected:
            raise ValueError("Incorrect per-paw pad inventory")
    tracks={t.name:t for t in rig.animation_data.nla_tracks}
    scene=bpy.context.scene
    result=[]
    def capture(clip,frame,load):
        for mesh in ("Bear body","Bear fur cards","Bear eyes and claws"):
            for key in bpy.data.objects[mesh].data.shape_keys.key_blocks:
                if key.name!="Basis":
                    key.value=load
        scene.frame_set(frame)
        points=evaluated(obj)
        rows=[]
        for name,paw in paw_data.items():
            bvh=BVHTree.FromPolygons(points.tolist(),paw["faces"].tolist(),all_triangles=True)
            for k,ids in paw["pads"]:
                d,s=[],[]
                for i in ids:
                    point=Vector(points[i])
                    nearest,normal,_,distance=bvh.find_nearest(point)
                    if nearest is None:
                        raise ValueError("No skin proximity result")
                    d.append(distance)
                    s.append((point-nearest).dot(normal))
                rows.append({"paw":name,"pad":k,**summarize(d,s)})
        result.append({"clip":clip,"frame":frame,"load":load,"pads":rows})
    rig.data.pose_position="REST"
    for load in (0.,1.):
        capture("rest",0,load)
    rig.data.pose_position="POSE"
    for clip in ("crouch","launch","land"):
        track=tracks.get(clip)
        if track is None or len(track.strips)!=1:
            raise ValueError("Missing or ambiguous action "+clip)
        for t in tracks.values():
            t.mute=t.name!=clip
        strip=track.strips[0]
        start,end=int(strip.frame_start),int(strip.frame_end)
        for frame in sorted({start,(start+end)//2,end}):
            for load in (0.,1.):
                capture(clip,frame,load)
    if hashlib.sha256(master.read_bytes()).hexdigest()!=digest:
        raise ValueError("Master changed during read-only audit")
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps({"head":head,"masterSha256":digest,"coverage":coverage,
                  "observations":result,"scope":"local nearest-skin distance and oriented normal projection; not penetration, attachment proof, or contact force",
                  "loadPolicy":"uniform artificial full load stress versus neutral; no authored per-paw contact schedule"},indent=2,allow_nan=False)+"\n")

if __name__=="__main__":
    main()
