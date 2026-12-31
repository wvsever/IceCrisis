"""Replay selected original strain witnesses; report physical location and absolute change."""
import argparse
import json
import math
from pathlib import Path
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "torso-v3-pose-v1"))
from pose_pair import EXPECTED, SOURCE_HEAD, REPO, sha, verified_model, require
from review_deformation import WINDOWS, region_indices, frames

POSE_HEAD = "0ae7959854be7f0c11fa7287dc3752b6faa198c8"
POSE_RUN = 52934457111
POSE_ARTIFACT = 18317511937
REPORT_HASHES = {
    "control": "4809de814461cf084cf4f317f7b346130e74f01843867a98f8d232dd02017c5c",
    "torso-v3": "08c2460d22fdff025cfc78554f009772d28f2521b108484c062bf0feda5db146",
}
PAIR_HASH = "1804e9f713c2a81e44b91645c0c6a2081d1f8f4e253b60781c2892e4a151f113"
CASES = (("walk","shoulder"), ("run","shoulder"), ("crouch","shoulder"),
         ("walk","thorax"), ("crouch","thorax"), ("land","thorax"),
         ("walk","pelvis"))
EDGE_METRICS = ("maxRestEdgeStretchRatio", "minRestEdgeLengthRatio",
                "maxRestEdgeLengthChangeMetres")
AREA_METRICS = ("minTriangleAreaRatio", "maxTriangleAreaRatio")


def targets(report, clip, region):
    row = report["clips"][clip][region]
    surface, = row["surfaceStrain"]["objects"]
    require(row["status"] == "measured-scope-only" and
            surface["object"] == region and surface["areaStatus"] == "measured",
            "Incomplete original measurement")
    return ([(k, row[k], row["witnesses"][k]) for k in EDGE_METRICS] +
            [(k, surface[k], surface[k+"Witness"]) for k in AREA_METRICS])


def witness_geometry(rest, posed, ids, local, metric):
    import numpy as np
    count = 3 if metric in AREA_METRICS else 2
    require(len(local) == count and len(set(local)) == count and
            all(isinstance(i,int) and 0 <= i < len(ids) for i in local), "Invalid witness indices")
    r, p = rest[ids[local]], posed[ids[local]]
    if count == 2:
        before, after = [float(np.linalg.norm(q[1]-q[0])) for q in (r,p)]
        units = "m"
    else:
        before, after = [float(np.linalg.norm(np.cross(q[1]-q[0], q[2]-q[0]))/2)
                         for q in (r,p)]
        units = "m2"
    require(math.isfinite(before) and before > 0 and math.isfinite(after), "Invalid witness measure")
    observed = abs(after-before) if metric == "maxRestEdgeLengthChangeMetres" else after/before
    return {"restVertices": r.tolist(), "posedVertices": p.tolist(),
            "restCentroid": r.mean(axis=0).tolist(), "posedCentroid": p.mean(axis=0).tolist(),
            "restMeasure": before, "posedMeasure": after, "units": units,
            "ratio": after/before, "absoluteDelta": after-before, "replayedMetric": observed}


def replay(path, report):
    import bpy
    import numpy as np
    sys.path.insert(0,str(REPO/"games/arctic-leap/factory"))
    from visual_render import world_geometry, animation_sources, activate_clip, mute_all
    from deformation_metrics import topology_matches
    require(tuple(bpy.app.version)==(4,5,14), "Unqualified Blender")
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
    regions={name:region_indices(rest,tris,window) for name,window in WINDOWS.items()}
    rig.data.pose_position="POSE"
    results=[]
    for clip,region in CASES:
        reset()
        start,end=activate_clip(sources,clip)
        schedule=frames(start,end)
        row=report["clips"][clip][region]
        ids,faces,edges=regions[region]
        surface,=row["surfaceStrain"]["objects"]
        require(len(schedule)==row["sampleCount"]==row["expectedSampleCount"]
                and len(edges)==row["referenceEdges"] and len(faces)==surface["triangleCount"],
                "Original region/sample inventory mismatch")
        for metric,expected,w in targets(report,clip,region):
            local=w["vertices"]
            if metric in AREA_METRICS:
                require(0<=w["triangle"]<len(faces) and
                        list(faces[w["triangle"]])==local,"Triangle witness identity mismatch")
            else:
                require(any(np.array_equal(e,sorted(local)) for e in edges),"Unknown edge witness")
            times=(schedule-start)/24
            i=int(np.argmin(np.abs(times-w["timeSeconds"])))
            require(abs(times[i]-w["timeSeconds"])<1e-8,"Witness time not in sample schedule")
            frame=float(schedule[i])
            scene.frame_set(math.floor(frame),subframe=frame-math.floor(frame))
            current={}
            _,posed=world_geometry([body],current)
            require(topology_matches(topology,current) and current.get("triangles") is not None
                    and np.array_equal(tris,current["triangles"][body.name]),"Topology changed")
            evidence=witness_geometry(rest,posed,ids,local,metric)
            require(math.isclose(evidence["replayedMetric"],expected,rel_tol=1e-5,abs_tol=1e-7),
                    f"Original witness did not reproduce: {clip}/{region}/{metric}")
            results.append(dict(evidence,clip=clip,region=region,metric=metric,
                                originalMetric=expected,timeSeconds=w["timeSeconds"],
                                regionalVertices=local,bodyVertices=ids[local].tolist()))
    return results


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,required=True)
    parser.add_argument("--pose",type=Path,required=True)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--head",required=True)
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:])
    import subprocess
    require(subprocess.check_output(["git","-C",str(REPO),"rev-parse","HEAD"],text=True).strip()==args.head,
            "Wrong diagnostics checkout")
    require(not args.out.resolve().is_relative_to(REPO) and not args.out.exists(),"New external output required")
    require(sha(args.root/"torso-pair.json")==PAIR_HASH,"Wrong original pair")
    pair=json.loads((args.pose/"pose-pair.json").read_text())
    require(pair["head"]==POSE_HEAD and pair["originalPairSha256"]==PAIR_HASH
            and pair["reports"]==REPORT_HASHES,"Wrong pose pair")
    records={}
    for variant,digest in REPORT_HASHES.items():
        path,revision,model_sha=verified_model(args.root,variant)
        report_path=args.pose/(variant+".json")
        require(sha(report_path)==digest,"Pose report hash mismatch")
        report=json.loads(report_path.read_text())
        require(report["head"]==POSE_HEAD and report["sourceHead"]==SOURCE_HEAD
                and report["variant"]==variant and report["glbSHA256"]==model_sha
                and report["candidateRevision"]==revision,"Pose report identity mismatch")
        records[variant]=replay(path,report)
        require(len(records[variant])==len(CASES)*(len(EDGE_METRICS)+len(AREA_METRICS)),
                "Incomplete witness coverage")
    result={"head":args.head,"sourceHead":SOURCE_HEAD,"poseHead":POSE_HEAD,
            "poseRun":POSE_RUN,"poseArtifact":POSE_ARTIFACT,"reportHashes":REPORT_HASHES,
            "originalPairSha256":PAIR_HASH,"modelHashes":{k:v[1] for k,v in EXPECTED.items()},
            "coordinateFrame":"Blender world metres, Z up, -Y forward",
            "witnesses":records,"scope":"Independent per-model extrema; no shared vertex IDs, no physical volume or artistic verdict"}
    with args.out.open("x") as stream:
        json.dump(result,stream,indent=2,allow_nan=False)


if __name__=="__main__":
    main()
