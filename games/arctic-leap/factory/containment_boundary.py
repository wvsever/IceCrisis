"""Conservative triangle separation evidence for all-vertices-inside component pairs.

No solid simplicity, manifold-at-vertex, enclosed volume or collision certificate.
"""
import math
import time
import resource

MAX_PAIR_TESTS_POSE=200000
MAX_PAIR_TESTS_MODEL=1200000
MAX_PROBE_FACE_TESTS_POSE=100000
MAX_PROBE_FACE_TESTS_MODEL=600000
MAX_WITNESSES=12


def budget():
    return {"boundaryPairTestsRemaining":MAX_PAIR_TESTS_MODEL,
            "boundaryProbeFaceTestsRemaining":MAX_PROBE_FACE_TESTS_MODEL}


def sub(a,b):
    return tuple(x-y for x,y in zip(a,b))


def dot(a,b):
    return math.fsum(x*y for x,y in zip(a,b))


def cross(a,b):
    return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])


def unit(v):
    size=math.hypot(*v)
    return tuple(x/size for x in v) if math.isfinite(size) and size>1e-14 else None


def separation(a,b,eps):
    """Return positive separating projection gap, or None (possible contact).

    All axes are valid separation tests, including extra in-plane axes for
    coplanar triangles. Near-degenerate axes are skipped conservatively.
    Recenter before projection; require a floating-point safety margin.
    None never asserts an intersection.
    """
    origin=a[0]
    x=[sub(v,origin) for v in a]
    y=[sub(v,origin) for v in b]
    scale=max(math.hypot(*v) for v in x+y)
    world_scale=max(abs(c) for v in (*a,*b) for c in v)
    margin=eps+64*math.ulp(max(1.,scale,world_scale))
    # Axis-aligned projection is also a separating axis.
    for k in range(3):
        gap=max(min(v[k] for v in x)-max(v[k] for v in y),
                min(v[k] for v in y)-max(v[k] for v in x))
        if gap>margin:
            return gap
    e=[unit(sub(x[(i+1)%3],x[i])) for i in range(3)]
    f=[unit(sub(y[(i+1)%3],y[i])) for i in range(3)]
    if None in e or None in f:
        return None
    n=unit(cross(e[0],e[1]))
    m=unit(cross(f[0],f[1]))
    if n is None or m is None:
        return None
    axes=[n,m]+[cross(u,v) for u in e for v in f]
    axes += [cross(n,u) for u in e]+[cross(m,v) for v in f]
    for axis in axes:
        axis=unit(axis)
        if axis is None:
            continue
        pa=[dot(v,axis) for v in x]
        pb=[dot(v,axis) for v in y]
        gap=max(min(pa)-max(pb),min(pb)-max(pa))
        if gap>margin:
            return gap
    return None


class BoundaryReview:
    def __init__(self,remaining,eps,solid_angle):
        self.started=time.perf_counter()
        self.remaining=remaining
        self.eps=eps
        self.solid_angle=solid_angle
        self.limit=min(MAX_PAIR_TESTS_POSE,remaining.get("boundaryPairTestsRemaining",MAX_PAIR_TESTS_MODEL))
        self.probe_limit=min(MAX_PROBE_FACE_TESTS_POSE,remaining.get("boundaryProbeFaceTestsRemaining",MAX_PROBE_FACE_TESTS_MODEL))
        self.result={"status":"measured-scope-only","candidatePairs":0,"separatedSurfacePairs":0,
                     "possibleBoundaryContactPairs":0,"unmeasuredBoundaryPairs":0,
                     "trianglePairTests":0,"exteriorWitnessPairs":0,"probeFaceTests":0,
                     "probeBudgetExhaustedPairs":0,"witnesses":[]}

    def identity(self,p):
        return {"object":p["object"],"firstTriangle":p["firstTriangle"]}

    def exterior_probe(self,face,target):
        pts=face[5]
        probes=[("edge-midpoint", [i,(i+1)%3],
                 tuple((a+b)/2 for a,b in zip(pts[i],pts[(i+1)%3]))) for i in range(3)]
        probes.append(("face-centroid", [0,1,2],tuple(math.fsum(p[k] for p in pts)/3 for k in range(3))))
        for kind,indices,point in probes:
            if self.result["probeFaceTests"]+len(target["faces"])>self.probe_limit:
                self.result["probeBudgetExhaustedPairs"]+=1
                return None
            angles=[]
            for other in target["faces"]:
                self.result["probeFaceTests"]+=1
                angle=self.solid_angle(point,other[5],self.eps)
                if angle is None:
                    break
                angles.append(angle)
            if len(angles)==len(target["faces"]) and abs(math.fsum(angles))/(4*math.pi)<=1e-5:
                return {"kind":kind,"sourceVertexIndices":[face[4][i] for i in indices],
                        "pointMetres":list(point),"absoluteWinding":abs(math.fsum(angles))/(4*math.pi)}
        return None

    def observe(self,source,target):
        r=self.result
        r["candidatePairs"]+=1
        minimum=None
        for a in source["faces"]:
            for b in target["faces"]:
                if r["trianglePairTests"]>=self.limit:
                    r["unmeasuredBoundaryPairs"]+=1
                    return
                r["trianglePairTests"]+=1
                gap=separation(a[5],b[5],self.eps)
                if gap is None:
                    r["possibleBoundaryContactPairs"]+=1
                    outside=self.exterior_probe(a,target)
                    if outside is not None:
                        r["exteriorWitnessPairs"]+=1
                    if len(r["witnesses"])<MAX_WITNESSES:
                        r["witnesses"].append({"source":self.identity(source),"target":self.identity(target),
                            "status":"possible-boundary-contact","sourceTriangle":a[3],"targetTriangle":b[3],
                            "exteriorProbe":outside})
                    return
                minimum=gap if minimum is None else min(minimum,gap)
        r["separatedSurfacePairs"]+=1
        if len(r["witnesses"])<MAX_WITNESSES:
            r["witnesses"].append({"source":self.identity(source),"target":self.identity(target),
                "status":"all-tested-triangle-pairs-separated","minimumWitnessProjectionGapMetres":minimum})

    def finish(self,component_status):
        r=self.result
        self.remaining["boundaryPairTestsRemaining"]=self.remaining.get("boundaryPairTestsRemaining",MAX_PAIR_TESTS_MODEL)-r["trianglePairTests"]
        self.remaining["boundaryProbeFaceTestsRemaining"]=self.remaining.get("boundaryProbeFaceTestsRemaining",MAX_PROBE_FACE_TESTS_MODEL)-r["probeFaceTests"]
        if component_status!="measured-scope-only":
            r["status"]="partial-or-unmeasured-component-occupancy"
        elif not r["candidatePairs"]:
            r["status"]="unmeasured-no-all-vertices-inside-pair"
        elif r["unmeasuredBoundaryPairs"] or r["probeBudgetExhaustedPairs"]:
            r["status"]="partial-boundary-budget"
        r.update(elapsedSeconds=time.perf_counter()-self.started,
                 processPeakRssKiB=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                 interpretation="All vertices inside plus pairwise triangle separation is stronger surface evidence, not proof of simple closed solids or full volume containment. Possible contact is not confirmed penetration; exterior probes are winding witnesses only.")
        return r


def concave_fixture_geometry():
    """Closed L-shaped prism and a triangle with interior vertices bridging its notch."""
    polygon=[(0.,0.),(4.,0.),(4.,1.),(1.,1.),(1.,4.),(0.,4.)]
    vertices=[(x,y,z) for z in (0.,2.) for x,y in polygon]
    cap=[(0,1,3),(1,2,3),(0,3,5),(3,4,5)]
    faces=[tuple(reversed(f)) for f in cap]+[tuple(i+6 for i in f) for f in cap]
    for i in range(6):
        j=(i+1)%6
        faces.extend([(i,j,j+6),(i,j+6,i+6)])
    bridge=[(3.,.4,.4),(.4,3.,.6),(.6,2.7,.7)]
    return vertices,faces,bridge
