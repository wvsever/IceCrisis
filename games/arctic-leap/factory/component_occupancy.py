"""Bounded exhaustive vertex occupancy for disconnected indexed components.

Not a proof of solid containment, simple topology, collision freedom or intent.
"""
import math
import time
import resource
from containment_boundary import BoundaryReview
from shell_topology import inspect_shell
from winding_cache import WindingCache

MAX_COMPONENTS=64
MAX_VERTEX_TESTS_POSE=250000
MAX_VERTEX_TESTS_MODEL=1500000
MAX_FACE_TESTS_POSE=200000
MAX_FACE_TESTS_MODEL=1200000
MAX_PAIR_WITNESSES=12


def components(boxes,excluded_objects=frozenset(),contact_faces=frozenset(),eps=1e-10):
    """Union faces by shared indices within each evaluated object."""
    groups={}
    for box in boxes:
        groups.setdefault(box[2],[]).append(box)
    # More distinct objects already imply more components.
    if len(groups)>MAX_COMPONENTS:
        return None
    result=[]
    for name,faces in sorted(groups.items()):
        parent=list(range(len(faces)))
        rank=[0]*len(faces)
        def find(i):
            while parent[i]!=i:
                parent[i]=parent[parent[i]]
                i=parent[i]
            return i
        def join(a,b):
            a,b=find(a),find(b)
            if a==b:
                return
            if rank[a]<rank[b]:
                a,b=b,a
            parent[b]=a
            if rank[a]==rank[b]:
                rank[a]+=1
        owner={}
        for i,face in enumerate(faces):
            for v in face[4]:
                if v in owner:
                    join(i,owner[v])
                else:
                    owner[v]=i
        parts={}
        for i,face in enumerate(faces):
            parts.setdefault(find(i),[]).append(face)
            if len(result)+len(parts)>MAX_COMPONENTS:
                return None
        for shell in sorted(parts.values(),key=lambda x:min(f[3] for f in x)):
            vertices={i:point for f in shell for i,point in zip(f[4],f[5])}
            topology=inspect_shell(shell,excluded_objects,contact_faces,eps)
            lo=tuple(min(f[0][k] for f in shell) for k in range(3))
            hi=tuple(max(f[1][k] for f in shell) for k in range(3))
            result.append({"object":name,"firstTriangle":min(f[3] for f in shell),
                "faces":shell,"vertices":vertices,"eligible":topology["eligible"],"topology":topology,"lo":lo,"hi":hi})
    return result


def component_occupancy(boxes,budget,eps,solid_angle,excluded_objects=frozenset(),contact_faces=frozenset(),winding_cache=None):
    started=time.perf_counter()
    result={"status":"measured-scope-only","componentCount":0,"eligibleTargets":0,
            "ineligibleTargets":0,"completedPairs":0,"sameObjectCompletedPairs":0,
            "insideVertices":0,"outsideVertices":0,"ambiguousVertices":0,
            "vertexTests":0,"faceTests":0,"allVerticesInsidePairs":0,
            "sameObjectAllVerticesInsidePairs":0,"mixedInsideOutsidePairs":0,
            "witnesses":[]}
    winding_cache=winding_cache if winding_cache is not None else WindingCache(eps,solid_angle)
    boundary=BoundaryReview(budget,eps,solid_angle,winding_cache)
    def finish():
        result["boundaryReview"]=boundary.finish(result["status"])
        for key,cap,used in (("componentVertexTestsRemaining",MAX_VERTEX_TESTS_MODEL,"vertexTests"),
                             ("componentFaceTestsRemaining",MAX_FACE_TESTS_MODEL,"faceTests")):
            budget[key]=budget.get(key,cap)-result[used]
        result["elapsedSeconds"]=time.perf_counter()-started
        result["processPeakRssKiB"]=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return result
    parts=components(boxes,excluded_objects,contact_faces,eps)
    if parts is None:
        result["status"]="unmeasured-component-budget"
        return finish()
    result["componentCount"]=len(parts)
    result["shellTopology"]=[{"object":p["object"],"firstTriangle":p["firstTriangle"],**p["topology"]} for p in parts]
    result["eligibleTargets"]=sum(p["eligible"] for p in parts)
    result["ineligibleTargets"]=len(parts)-result["eligibleTargets"]
    if not result["eligibleTargets"]:
        result["status"]="unmeasured-no-eligible-component"
        return finish()
    if len(parts)<2:
        result["status"]="unmeasured-no-distinct-component-pair"
        return finish()
    target_refs={id(p):winding_cache.target(p["faces"]) for p in parts if p["eligible"]}
    vlimit=min(MAX_VERTEX_TESTS_POSE,budget.get("componentVertexTestsRemaining",MAX_VERTEX_TESTS_MODEL))
    flimit=min(MAX_FACE_TESTS_POSE,budget.get("componentFaceTestsRemaining",MAX_FACE_TESTS_MODEL))
    def identity(p):
        return {"object":p["object"],"firstTriangle":p["firstTriangle"]}
    for source in parts:
        for target in parts:
            if source is target or not target["eligible"]:
                continue
            inside=outside=ambiguous=0
            witness=None
            for index,point in sorted(source["vertices"].items()):
                if result["vertexTests"]>=vlimit:
                    result["status"]="partial-component-vertex-budget"
                    return finish()
                result["vertexTests"]+=1
                if any(point[k]<target["lo"][k]-eps or point[k]>target["hi"][k]+eps for k in range(3)):
                    outside+=1
                    continue
                if any(point[k]<=target["lo"][k]+eps or point[k]>=target["hi"][k]-eps for k in range(3)):
                    ambiguous+=1
                    continue
                status,winding,used=winding_cache.evaluate(target_refs[id(target)],point,flimit-result["faceTests"])
                result["faceTests"]+=used
                if status=="budget":
                    result["status"]="partial-component-face-budget"
                    return finish()
                if status!="measured":
                    ambiguous+=1
                    continue
                if abs(winding-1)<=1e-5:
                    inside+=1
                    if witness is None:
                        witness={"vertex":index,"pointMetres":list(point),"absoluteWinding":winding}
                elif winding<=1e-5:
                    outside+=1
                else:
                    ambiguous+=1
            # Only completed pairs contribute classification counts.
            result["completedPairs"]+=1
            same=source["object"]==target["object"]
            result["sameObjectCompletedPairs"]+=int(same)
            result["insideVertices"]+=inside
            result["outsideVertices"]+=outside
            result["ambiguousVertices"]+=ambiguous
            if inside and not outside and not ambiguous:
                result["allVerticesInsidePairs"]+=1
                result["sameObjectAllVerticesInsidePairs"]+=int(same)
                boundary.observe(source,target)
            if inside and outside:
                result["mixedInsideOutsidePairs"]+=1
            if inside and len(result["witnesses"])<MAX_PAIR_WITNESSES:
                result["witnesses"].append({"source":identity(source),"target":identity(target),
                    "insideVertices":inside,"outsideVertices":outside,"ambiguousVertices":ambiguous,
                    "sourceVertexCount":len(source["vertices"]),"insideWitness":witness})
    return finish()
