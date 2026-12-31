"""Read-only paired attachment audit of the exact #790 Frost masters."""
import argparse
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
sys.dont_write_bytecode=True
sys.path[:0]=[str(HERE.parent/"pad-attachment-v1"),str(HERE.parent/"paw-review-v2"),str(HERE.parent/"hindpaw-diagnostics-v1")]
from review_metrics import claw_groups
from render_diagnostics import MODELS, SOURCE_HEAD, sha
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


def main(rebind=None):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-head",required=True)
    parser.add_argument("--artifact",type=Path,required=True)
    parser.add_argument("--variant",choices=("baseline","hindpaw"),required=True)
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
    revision,digest,glb_hash=MODELS[args.variant]
    folder=args.artifact.resolve()/args.variant/revision
    report=json.loads((folder.parent/"qualification.json").read_text())
    master=folder/"master.blend"
    if (report["head"]!=SOURCE_HEAD or report["revision"]!=revision or
            report["sourceSha256"]!=digest or report["runtimeSha256"]!=glb_hash or
            sha(master)!=digest or sha(folder/"model.glb")!=glb_hash):
        raise ValueError("Original model identity mismatch")
    assembly_hash={"baseline":"eabd3882577dbc125e9323c6f679ae27bccccd790cf21db0e7c3cd5a66287d11",
                   "hindpaw":"40184e178c9d59a3e7f431b90b4b1a2e432b22cc9c618f548c1e023674972973"}
    assembly_path=folder.parent/"assembly.json"
    if sha(assembly_path)!=assembly_hash[args.variant]:
        raise ValueError("Historical assembly receipt mismatch")
    sources={x["path"]:x["sha256"] for x in json.loads(assembly_path.read_text())["producerInputs"]}
    for name in ("bear_face.py","bear_rig.py","bear_distal.py","blender_io.py","core.py","rig.py"):
        path="games/arctic-leap/factory/producer/"+name
        if sha(REPO/path)!=sources[path]:
            raise ValueError("Historical attachment source changed: "+name)
    bpy.ops.wm.open_mainfile(filepath=str(master),load_ui=False,use_scripts=False)
    obj=bpy.data.objects["Bear body"]
    rig=bpy.data.objects["Bear rig"]
    detail=bpy.data.objects["Bear eyes and claws"]
    if not np.allclose(np.array(obj.matrix_world),np.array(detail.matrix_world),rtol=0,atol=1e-8):
        raise ValueError("Body and claw coordinate frames differ")
    if obj.data.shape_keys or detail.data.shape_keys:
        raise ValueError("Unexpected morph controls on original Frost master")
    if detail.data.materials[1].name!="bear-claw":
        raise ValueError("Unexpected claw material layout")
    claw_ids=sorted({i for p in detail.data.polygons if p.material_index==1 for i in p.vertices})
    claws=claw_groups(coords(detail.data) @ blender_io.AXES,claw_ids,bear_face.claws())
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
    binding = None if rebind is None else rebind(obj,source,components,indices,paw_data)
    tracks={t.name:t for t in rig.animation_data.nla_tracks}
    scene=bpy.context.scene
    result=[]
    def capture(clip,frame):
        scene.frame_set(frame)
        points=evaluated(obj)
        claw_points=evaluated(detail)
        rows=[]
        claw_rows=[]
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
            joint=("fingers." if name.startswith("fore") else "toes.")+name[-1]
            for k,(ids,owner,_) in enumerate(claws):
                if owner!=joint:
                    continue
                d,s=[],[]
                for i in ids[:6]:
                    point=Vector(claw_points[i])
                    nearest,normal,_,distance=bvh.find_nearest(point)
                    if nearest is None:
                        raise ValueError("No claw-root proximity result")
                    d.append(distance)
                    s.append((point-nearest).dot(normal))
                claw_rows.append({"paw":name,"claw":k,**summarize(d,s)})
        if len(rows)!=26 or len(claw_rows)!=20:
            raise ValueError("Incomplete attachment inventory")
        result.append({"clip":clip,"frame":frame,"pads":rows,"claws":claw_rows})
    rig.data.pose_position="REST"
    capture("rest",0)
    rig.data.pose_position="POSE"
    for clip in ("walk","run","crouch","launch","land"):
        track=tracks.get(clip)
        if track is None or len(track.strips)!=1:
            raise ValueError("Missing or ambiguous action "+clip)
        for t in tracks.values():
            t.mute=t.name!=clip
        strip=track.strips[0]
        start,end=int(strip.frame_start),int(strip.frame_end)
        for frame in sorted({start,(start+end)//2,end}):
            capture(clip,frame)
    if sha(master)!=digest or sha(folder/"model.glb")!=glb_hash:
        raise ValueError("Master changed during read-only audit")
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(json.dumps({"head":head,"sourceHead":SOURCE_HEAD,"variant":args.variant,"revision":revision,"masterSha256":digest,"glbSha256":glb_hash,"coverage":coverage,"bindingExperiment":binding,
                  "observations":result,"scope":"local nearest-skin distance and oriented normal projection; not penetration, attachment proof, or contact force",
                  "loadPolicy":"Original authored animation only; no synthetic load or contact force","contactQualification":False},indent=2,allow_nan=False)+"\n")

if __name__=="__main__":
    main()
