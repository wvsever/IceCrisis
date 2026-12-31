"""Bounded camera-to-surface probe evidence; not pixel coverage or optical visibility."""
import math
from scene_contacts import require, number
from scene_landmarks import BEAR, FISH, point

MAX_PROBES=256
ASSETS=(BEAR,FISH,"ice-floe-a","ice-floe-b","iceberg")
EPSILON_METRES=1e-4

def probe_indices(n):
    require(type(n) is int and 0<n<=2048,"Invalid visibility sample count")
    count=min(n,MAX_PROBES)
    return [i*n//count for i in range(count)]

def in_frustum(ndc, near, far):
    p=point(ndc)
    require(number(near) and number(far) and 0<near<far,"Invalid camera clip range")
    return 0<=p[0]<=1 and 0<=p[1]<=1 and near<=p[2]<=far

def first_blocker(origin, direction, limit, trees):
    """Nearest geometric blocker on the finite ray segment, stable asset tie-break."""
    require(number(limit) and limit>=0,"Invalid ray limit")
    if limit==0:
        return None
    best=None
    for asset in ASSETS:
        tree=trees.get(asset)
        if tree is None:
            continue
        _,_,_,distance=tree.ray_cast(origin,direction,limit)
        if distance is not None:
            require(number(distance) and 0<=distance<=limit+EPSILON_METRES,"Invalid ray hit")
            if distance<=limit and (best is None or distance<best[1]):
                best=(asset,distance)
    return best

def validate_visibility(row, expected_counts=None, camera=None):
    require(set(row)=={"method","cameraMetres","clipMetres","actors","elapsedSeconds"},
            "Incomplete visibility evidence")
    require(row["method"]=="SAMPLED_OPAQUE_GEOMETRY_RAYS","Incorrect visibility method")
    origin=point(row["cameraMetres"])
    if camera is not None:
        require(origin==camera,"Visibility camera mismatch")
    clip=row["clipMetres"]
    require(isinstance(clip,list) and len(clip)==2 and all(number(x) for x in clip)
            and 0<clip[0]<clip[1],"Invalid visibility clip range")
    require(number(row["elapsedSeconds"]) and row["elapsedSeconds"]>=0,"Invalid visibility timing")
    require(set(row["actors"])=={BEAR,FISH},"Missing visibility actors")
    for actor,m in row["actors"].items():
        require(set(m)=={"probeCount","outsideFrustum","unobstructed","blockedBy","firstBlockedWitness"},
                "Incomplete actor visibility evidence")
        n=m["probeCount"]
        require(type(n) is int and 0<n<=MAX_PROBES,"Invalid probe count")
        if expected_counts is not None:
            require(n==min(expected_counts[actor],MAX_PROBES),"Unexpected visibility probe count")
        blocked=m["blockedBy"]
        require(set(blocked)==set(ASSETS),"Incomplete blocker categories")
        values=[m["outsideFrustum"],m["unobstructed"],*blocked.values()]
        require(all(type(v) is int and 0<=v<=n for v in values) and sum(values)==n,
                "Invalid visibility partition")
        w=m["firstBlockedWitness"]
        if sum(blocked.values())==0:
            require(w is None,"Unexpected blocker witness")
            continue
        require(isinstance(w,dict) and set(w)=={"asset","targetMetres","targetNDC","blockerMetres",
                                                "targetDistanceMetres","blockerDistanceMetres"},
                "Missing blocker witness")
        require(w["asset"] in blocked and blocked[w["asset"]]>0,"Invalid blocker identity")
        target=point(w["targetMetres"])
        hit=point(w["blockerMetres"])
        require(in_frustum(w["targetNDC"],*clip),"Blocked target outside frustum")
        td,hd=w["targetDistanceMetres"],w["blockerDistanceMetres"]
        require(number(td) and number(hd) and 0<=hd<td and td-hd>=EPSILON_METRES-1e-6,
                "Invalid blocking depth")
        require(math.isclose(td,math.dist(origin,target),rel_tol=1e-5,abs_tol=1e-5)
                and math.isclose(hd,math.dist(origin,hit),rel_tol=1e-5,abs_tol=1e-5),
                "Incorrect visibility distances")
        expected=[a+(b-a)*hd/td for a,b in zip(origin,target)]
        require(math.dist(expected,hit)<=max(1e-5,td*1e-6),"Blocker not on camera ray")
