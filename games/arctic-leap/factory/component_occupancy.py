"""Bounded exhaustive vertex occupancy for disconnected indexed components.

Not a proof of solid containment, simple topology, collision freedom or intent.
"""
import math
import time
import resource
from containment_boundary import BoundaryReview

MAX_COMPONENTS=64
MAX_VERTEX_TESTS_POSE=250000
MAX_VERTEX_TESTS_MODEL=1500000
MAX_FACE_TESTS_POSE=200000
MAX_FACE_TESTS_MODEL=1200000
MAX_PAIR_WITNESSES=12


def components(boxes):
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
            vertices,edges={},{}
            consistent=True
            for f in shell:
                ids,points=f[4],f[5]
                if len(set(ids))!=3:
                    consistent=False
                for i,point in zip(ids,points):
                    if i in vertices and vertices[i]!=point:
                        consistent=False
                    vertices[i]=point
                for i,j in zip(ids,ids[1:]+ids[:1]):
                    key=(min(i,j),max(i,j))
                    count,direction=edges.get(key,(0,0))
                    edges[key]=(count+1,direction+(1 if i<j else -1))
            eligible=consistent and len(shell)>=4 and all(c==2 and d==0 for c,d in edges.values())
            lo=tuple(min(f[0][k] for f in shell) for k in range(3))
            hi=tuple(max(f[1][k] for f in shell) for k in range(3))
            result.append({"object":name,"firstTriangle":min(f[3] for f in shell),
                "faces":shell,"vertices":vertices,"eligible":eligible,"lo":lo,"hi":hi})
    return result


def component_occupancy(boxes,budget,eps,solid_angle):
    started=time.perf_counter()
    result={"status":"measured-scope-only","componentCount":0,"eligibleTargets":0,
            "ineligibleTargets":0,"completedPairs":0,"sameObjectCompletedPairs":0,
            "insideVertices":0,"outsideVertices":0,"ambiguousVertices":0,
            "vertexTests":0,"faceTests":0,"allVerticesInsidePairs":0,
            "sameObjectAllVerticesInsidePairs":0,"mixedInsideOutsidePairs":0,
            "witnesses":[]}
    boundary=BoundaryReview(budget,eps,solid_angle)
    def finish():
        result["boundaryReview"]=boundary.finish(result["status"])
        for key,cap,used in (("componentVertexTestsRemaining",MAX_VERTEX_TESTS_MODEL,"vertexTests"),
                             ("componentFaceTestsRemaining",MAX_FACE_TESTS_MODEL,"faceTests")):
            budget[key]=budget.get(key,cap)-result[used]
        result["elapsedSeconds"]=time.perf_counter()-started
        result["processPeakRssKiB"]=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return result
    parts=components(boxes)
    if parts is None:
        result["status"]="unmeasured-component-budget"
        return finish()
    result["componentCount"]=len(parts)
    result["eligibleTargets"]=sum(p["eligible"] for p in parts)
    result["ineligibleTargets"]=len(parts)-result["eligibleTargets"]
    if not result["eligibleTargets"]:
        result["status"]="unmeasured-no-eligible-component"
        return finish()
    if len(parts)<2:
        result["status"]="unmeasured-no-distinct-component-pair"
        return finish()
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
                if result["faceTests"]+len(target["faces"])>flimit:
                    result["status"]="partial-component-face-budget"
                    return finish()
                angles=[]
                for face in target["faces"]:
                    result["faceTests"]+=1
                    a=solid_angle(point,face[5],eps)
                    if a is None:
                        break
                    angles.append(a)
                if len(angles)!=len(target["faces"]):
                    ambiguous+=1
                    continue
                winding=abs(math.fsum(angles))/(4*math.pi)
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
