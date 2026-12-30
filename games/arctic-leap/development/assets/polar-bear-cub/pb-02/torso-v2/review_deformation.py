"""Matched exported torso deformation diagnostics; not anatomical acceptance."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
REPO = next(p for p in HERE.parents if (p / ".git").exists())
CLIPS = ("walk", "run", "crouch", "land")
# Fixed review windows, not anatomical segmentation. Blender world Z up, -Y forward.
WINDOWS = {"shoulder": (.02,.18,.38,.72), "thorax": (-.12,.02,.28,.72),
           "pelvis": (-.34,-.16,.33,.72), "neck-root": (.12,.23,.48,.72)}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def region_indices(rest, tris, window):
    low, high, floor, ceiling = window
    center = rest[tris].mean(axis=1)
    forward, height = -center[:,1], center[:,2]
    selected = tris[(forward >= low) & (forward < high) &
                    (height >= floor) & (height < ceiling)]
    require(len(selected)>0, "Empty torso window")
    ids, inverse = np.unique(selected, return_inverse=True)
    faces = inverse.reshape(-1,3).astype(np.int32)
    edges = np.unique(np.sort(np.concatenate([faces[:,[0,1]],faces[:,[1,2]],
                                              faces[:,[2,0]]]),axis=1),axis=0)
    return ids, faces, edges


def frames(start,end):
    count = math.ceil(end-start-1e-8)+1
    require(2 <= count <= 120, "Invalid or excessive clip sample count")
    return np.linspace(start,end,count)


def capture(path, out, identity):
    import bpy
    sys.path.insert(0,str(REPO/"games/arctic-leap/factory"))
    from visual_render import world_geometry, animation_sources, activate_clip, mute_all
    from deformation_metrics import Deformation, new_deformation_budget, topology_matches

    require(tuple(bpy.app.version)==(4,5,14), "Unqualified Blender version")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.fps=24
    scene.render.fps_base=1
    require(bpy.ops.import_scene.gltf(filepath=str(path))=={"FINISHED"}, "GLB import failed")
    rigs=[o for o in scene.objects if o.type=="ARMATURE"]
    bodies=[o for o in scene.objects if o.type=="MESH" and
            {s.material.name for s in o.material_slots if s.material}=={"bear-coat"}]
    require(len(rigs)==len(bodies)==1,"Ambiguous body or rig")
    rig,body=rigs[0],bodies[0]
    sources=animation_sources()
    transforms={o.name:o.matrix_basis.copy() for o in scene.objects}
    poses=[(b,b.matrix_basis.copy()) for b in rig.pose.bones]
    shape_values=[(k,k.value) for o in scene.objects if o.type=="MESH" and o.data.shape_keys
                  for k in o.data.shape_keys.key_blocks]

    def reset():
        mute_all(sources)
        for obj in scene.objects:
            obj.matrix_basis=transforms[obj.name]
        for bone,matrix in poses:
            bone.matrix_basis=matrix
        for key,value in shape_values:
            key.value=value
        scene.frame_set(0)
        bpy.context.view_layer.update()

    reset()
    rig.data.pose_position="REST"
    topology={}
    _,rest=world_geometry([body],topology)
    require(topology.get("status")=="captured" and topology.get("triangles") is not None,
            "Missing rest topology")
    tris=topology["triangles"][body.name]
    require(len(rest)<=100000 and len(tris)<=150000,"Body budget exceeded")
    regions={}
    for name,window in WINDOWS.items():
        ids,faces,edges=region_indices(rest,tris,window)
        regions[name]=(ids,{"status":"captured","objects":[(name,len(ids),edges)],
                           "triangles":{name:faces}})
    rig.data.pose_position="POSE"
    results={}
    for clip in CLIPS:
        reset()
        start,end=activate_clip(sources,clip)
        schedule=frames(start,end)
        duration=(end-start)/24
        measurements={n:Deformation(rest[ids],top,len(schedule),duration,
                                     float(np.ptp(rest,axis=0).max()),new_deformation_budget())
                      for n,(ids,top) in regions.items()}
        for frame in schedule:
            scene.frame_set(math.floor(frame),subframe=float(frame-math.floor(frame)))
            current={}
            _,vertices=world_geometry([body],current)
            require(topology_matches(topology,current) and current.get("triangles") is not None
                    and np.array_equal(tris,current["triangles"][body.name]),
                    "Evaluated body topology changed")
            for name,(ids,top) in regions.items():
                measurements[name].observe(vertices[ids],top,float((frame-start)/24))
        results[clip]={name:m.finish() for name,m in measurements.items()}
        for row in results[clip].values():
            require(row["status"]=="measured-scope-only" and row["edgeStatus"]=="measured"
                    and row["surfaceStrain"]["status"]=="measured-scope-only",
                    "Incomplete regional deformation evidence")
    require(hashlib.sha256(path.read_bytes()).hexdigest()==identity["glbSHA256"],"Input changed")
    report=dict(identity,blender=bpy.app.version_string,windows=WINDOWS,clips=results,
                scope="Rest-space centroid windows, not anatomical segmentation; no cross-model vertex correspondence",
                limitations="Edge and triangle strain in evaluated imported GLB; open windows have no physical volume. No self-intersection, fur, contact or artistic verdict.")
    out.write_text(json.dumps(report,indent=2,allow_nan=False)+"\n")


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,required=True)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--head",required=True)
    parser.add_argument("--variant",choices=("baseline","pb02-v2"),required=True)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    head=subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()
    require(head==args.head,"Wrong checkout")
    report=json.loads((args.root/"report.json").read_text())
    path=args.root/"model.glb"
    digest=hashlib.sha256(path.read_bytes()).hexdigest()
    require(report["head"]==head and report["variant"]==args.variant and
            report["hashes"]["model.glb"]==digest,"Wrong evidence input")
    require(not args.out.resolve().is_relative_to(REPO),"Output must be outside repository")
    capture(path,args.out,{"head":head,"variant":args.variant,"glbSHA256":digest})


if __name__=="__main__":
    main()
