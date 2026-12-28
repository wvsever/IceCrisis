"""Bounded transverse crossings, coplanar area and sampled solid occupancy.

Geometric review evidence, not collision certification or artistic acceptance.
All coordinates are evaluated world-space metres.
"""
import math
import time
import resource
from anatomical_regions import RegionPairs, new_region_budget
from containment_boundary import budget as boundary_budget, separation
from shell_topology import inspect_shell
from winding_cache import WindingCache
from component_occupancy import (component_occupancy, MAX_VERTEX_TESTS_MODEL, MAX_FACE_TESTS_MODEL)

MAX_TRIANGLES_POSE = 100000
MAX_TRIANGLES_MODEL = 800000
MAX_SWEEP_POSE = 500000
MAX_SWEEP_MODEL = 4000000
MAX_WITNESSES = 12
MAX_SOLID_FACE_TESTS_POSE = 200000
MAX_SOLID_FACE_TESTS_MODEL = 1200000
MAX_SOLID_OBJECTS = 64


def sub(a, b):
    return tuple(x-y for x, y in zip(a, b))


def dot(a, b):
    return sum(x*y for x, y in zip(a, b))


def cross(a, b):
    return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2],
            a[0]*b[1]-a[1]*b[0])


def unit(v):
    n = math.hypot(*v)
    return tuple(x/n for x in v) if n else None


def section(tri, origin, normal, eps):
    distances = [dot(sub(p, origin), normal) for p in tri]
    if min(distances) >= -eps or max(distances) <= eps:
        return None
    points = [p for p, d in zip(tri, distances) if abs(d) <= eps]
    for i, j in ((0, 1), (1, 2), (2, 0)):
        a, b = distances[i], distances[j]
        if (a < -eps and b > eps) or (b < -eps and a > eps):
            t = a/(a-b)
            points.append(tuple(x+t*(y-x) for x, y in zip(tri[i], tri[j])))
    return points if len(points) == 2 else None


def proper_crossing(a, b, eps):
    """Return length of a shared transverse interior segment, or zero.

    Both faces must strictly straddle the other's plane. Excludes contact
    solely on a boundary and nearly parallel/coplanar configurations.
    """
    na = unit(cross(sub(a[1], a[0]), sub(a[2], a[0])))
    nb = unit(cross(sub(b[1], b[0]), sub(b[2], b[0])))
    if na is None or nb is None:
        return 0.0
    direction = cross(na, nb)
    if math.hypot(*direction) <= 1e-8:
        return 0.0
    direction = unit(direction)
    sa = section(a, b[0], nb, eps)
    sb = section(b, a[0], na, eps)
    if sa is None or sb is None:
        return 0.0
    x = sorted(dot(sub(p, a[0]), direction) for p in sa)
    y = sorted(dot(sub(p, a[0]), direction) for p in sb)
    overlap = min(x[1], y[1])-max(x[0], y[0])
    return overlap if overlap > eps else 0.0


def coplanar_overlap(a, b, eps):
    """Positive common area of nearly coplanar triangles, in square metres.

    Project to the dominant normal plane, clip convex polygons, then
    convert projected area back to surface area. Boundary-only contact
    is excluded. No coplanarity or artwork verdict for near misses.
    """
    na = unit(cross(sub(a[1],a[0]),sub(a[2],a[0])))
    nb = unit(cross(sub(b[1],b[0]),sub(b[2],b[0])))
    if na is None or nb is None or math.hypot(*cross(na,nb)) > 1e-8:
        return 0.0
    if any(abs(dot(sub(p,a[0]),na)) > eps for p in b):
        return 0.0
    drop = max(range(3),key=lambda k:abs(na[k]))
    keep = [k for k in range(3) if k != drop]
    def project(p):
        return tuple(p[k]-a[0][k] for k in keep)
    def side(p,q,x):
        return (q[0]-p[0])*(x[1]-p[1])-(q[1]-p[1])*(x[0]-p[0])
    polygon = list(map(project,a))
    clip = list(map(project,b))
    sign = 1 if side(*clip)>0 else -1
    for p,q in zip(clip,clip[1:]+clip[:1]):
        if not polygon:
            return 0.0
        output = []
        previous = polygon[-1]
        dprev = sign*side(p,q,previous)
        for point in polygon:
            d = sign*side(p,q,point)
            if (d>=0)!=(dprev>=0):
                t=dprev/(dprev-d)
                output.append(tuple(x+t*(y-x) for x,y in zip(previous,point)))
            if d>=0:
                output.append(point)
            previous,dprev=point,d
        polygon=output
    if len(polygon)<3:
        return 0.0
    origin=polygon[0]
    area=abs(sum(side(origin,polygon[i],polygon[i+1])
                 for i in range(1,len(polygon)-1)))/2/abs(na[drop])
    return area if area>eps**2 else 0.0


def prepare_winding_vertex(point,vertex):
    v=sub(vertex,point)
    length=math.hypot(*v)
    normalized=tuple(x/length for x in v) if length else None
    return v,length,normalized


def prepared_solid_angle(values,eps):
    (a,la,an),(b,lb,bn),(c,lc,cn)=values
    if min(la,lb,lc)<=eps:
        return None
    normal=unit(cross(sub(b,a),sub(c,a)))
    if normal is None:
        return None
    # Conservatively abstain for points near the plane of any tested face,
    # even outside that face. This avoids unstable boundary classifications.
    if abs(dot(a,normal))<=eps:
        return None
    a,b,c=an,bn,cn
    return 2*math.atan2(dot(a,cross(b,c)),1+dot(a,b)+dot(b,c)+dot(c,a))


def solid_angle(point,triangle,eps):
    """Same scalar predicate, without shared vertex preparation."""
    return prepared_solid_angle([prepare_winding_vertex(point,v) for v in triangle],eps)


def sampled_occupancy(boxes, budget, eps, excluded_objects=frozenset(), contact_faces=frozenset(),winding_cache=None):
    """At most three deterministic vertex probes per ordered object pair.

    A target must be an index-closed consistently oriented triangle shell.
    A winding magnitude near one is a witness of sampled interior occupancy,
    not proof of entire-object containment, shell simplicity or penetration.
    """
    result={"status":"measured-scope-only","faceTests":0,"insideProbes":0,
            "outsideProbes":0,"ambiguousProbes":0,"witnesses":[],
            "eligibleTargets":0,"ineligibleTargets":0,"aabbExcludedProbes":0}
    winding_cache=winding_cache if winding_cache is not None else WindingCache(eps,solid_angle,prepared_solid_angle,prepare_winding_vertex)
    groups={}
    for box in boxes:
        groups.setdefault(box[2],[]).append(box)
    if len(groups)>MAX_SOLID_OBJECTS:
        result["status"]="unmeasured-object-budget"
        return result
    objects={}
    result["shellTopology"]=[]
    for name,faces in sorted(groups.items()):
        vertices={i:p for face in faces for i,p in zip(face[4],face[5])}
        topology=inspect_shell(faces,excluded_objects,contact_faces,eps)
        eligible=topology["eligible"]
        result["shellTopology"].append({"object":name,**topology})
        lo=tuple(min(f[0][k] for f in faces) for k in range(3))
        hi=tuple(max(f[1][k] for f in faces) for k in range(3))
        indices=sorted(vertices)
        probes=[(i,vertices[i]) for i in sorted({indices[0],indices[len(indices)//2],indices[-1]})]
        objects[name]=(winding_cache.target(faces) if eligible else None,eligible,lo,hi,probes)
        result["eligibleTargets" if eligible else "ineligibleTargets"]+=1
    if not result["eligibleTargets"]:
        result["status"]="unmeasured-no-index-closed-oriented-target"
        return result
    limit=min(MAX_SOLID_FACE_TESTS_POSE,budget.get("solidFaceTestsRemaining",MAX_SOLID_FACE_TESTS_MODEL))
    def finish():
        budget["solidFaceTestsRemaining"]=budget.get("solidFaceTestsRemaining",MAX_SOLID_FACE_TESTS_MODEL)-result["faceTests"]
        return result
    for source,(_,_,_,_,probes) in objects.items():
        for target,(target_ref,eligible,lo,hi,_) in objects.items():
            if source==target or not eligible:
                continue
            for index,point in probes:
                if any(point[k]<=lo[k]+eps or point[k]>=hi[k]-eps for k in range(3)):
                    result["aabbExcludedProbes"]+=1
                    continue
                status,winding,used=winding_cache.evaluate(target_ref,point,limit-result["faceTests"])
                result["faceTests"]+=used
                if status=="budget":
                    result["status"]="partial-solid-face-budget"
                    return finish()
                if status!="measured":
                    result["ambiguousProbes"]+=1
                    continue
                if abs(winding-1)<=1e-5:
                    result["insideProbes"]+=1
                    if len(result["witnesses"])<MAX_WITNESSES:
                        result["witnesses"].append({"source":source,"vertex":index,"target":target,
                                                    "pointMetres":list(point),"absoluteWinding":winding})
                elif winding<=1e-5:
                    result["outsideProbes"]+=1
                else:
                    result["ambiguousProbes"]+=1
    return finish()


def new_budget():
    return {"trianglesRemaining": MAX_TRIANGLES_MODEL,
            "sweepStepsRemaining": MAX_SWEEP_MODEL,
            "solidFaceTestsRemaining": MAX_SOLID_FACE_TESTS_MODEL,
            "componentVertexTestsRemaining": MAX_VERTEX_TESTS_MODEL,
            "componentFaceTestsRemaining": MAX_FACE_TESTS_MODEL,
            **new_region_budget(), **boundary_budget()}


def diagnose(triangles, budget, extent, region_labels=None, declared_overlap=()):
    """Input tuples: (object, triangle index, vertex indices, points).

    Caller bounds extraction before allocating. A sweep step includes every
    active-list inspection, even if its AABB is rejected. No pair list is
    materialized. Partial counts are lower bounds, never a clean result.
    """
    started = time.perf_counter()
    eps = max(1e-10, extent * 1e-8)
    result = {"scope": "transverse-crossings-coplanar-area-and-sampled-solid-occupancy",
              "status": "measured-scope-only", "triangleCount": len(triangles),
              "sweepSteps": 0, "narrowPhasePairs": 0, "crossingPairs": 0,
              "sameObjectPairs": 0, "differentObjectPairs": 0,
              "coplanarPairs": 0, "coplanarSameObjectPairs": 0, "coplanarDifferentObjectPairs": 0,
              "maxCoplanarOverlapSquareMetres": 0.0, "coplanarWitnesses": [],
              "solidOccupancy": {"status": "unmeasured-sweep-incomplete"},
              "componentOccupancy": {"status": "unmeasured-sweep-incomplete"},
              "adjacentPairsExcluded": 0, "degenerateTrianglesExcluded": 0,
              "shellContactReview":{"status":"unmeasured-sweep-incomplete","adjacentOverlapPairs":0,"nonadjacentPossibleContactPairs":0,"affectedFaces":0,"witnesses":[]},
              "toleranceMetres": eps, "witnesses": [],
              "unsupported": ["boundary-only touching", "complete containment certification",
                              "interior occupancy within one connected component", "open or inconsistently oriented target shells",
                              "adjacent faces", "intentional-overlap classification",
                              "unsampled poses"]}
    regions=RegionPairs(region_labels,declared_overlap) if region_labels is not None else None
    def finish():
        if regions is not None:
            result["anatomicalRegionPairs"]=regions.report(result["status"]=="measured-scope-only")
        result["elapsedSeconds"] = time.perf_counter()-started
        result["processPeakRssKiB"] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return result

    if len(triangles) > min(MAX_TRIANGLES_POSE, budget["trianglesRemaining"]):
        result["status"] = "unmeasured-triangle-budget"
        return finish()
    budget["trianglesRemaining"] -= len(triangles)
    limit = min(MAX_SWEEP_POSE, budget["sweepStepsRemaining"])
    if limit <= 0:
        result["status"] = "unmeasured-sweep-budget"
        return finish()
    boxes = []
    excluded_objects=set()
    contact_faces=set()
    shell_review=result['shellContactReview']
    def mark_contact(a,b,kind):
        contact_faces.update(((a[2],a[3]),(b[2],b[3])))
        shell_review['affectedFaces']=len(contact_faces)
        shell_review[kind]+=1
        if len(shell_review['witnesses'])<MAX_WITNESSES:
            shell_review['witnesses'].append({'object':a[2],'triangles':[a[3],b[3]],'kind':kind})
    for obj, index, vertices, pts in triangles:
        if not all(math.isfinite(x) for p in pts for x in p):
            raise ValueError("Nonfinite evaluated triangle")
        lo = tuple(min(p[k] for p in pts) for k in range(3))
        hi = tuple(max(p[k] for p in pts) for k in range(3))
        if math.hypot(*cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))) <= eps**2:
            result["degenerateTrianglesExcluded"] += 1
            excluded_objects.add(obj)
            continue
        boxes.append((lo, hi, obj, index, vertices, pts))
    if not boxes:
        result["status"] = "unmeasured-no-nondegenerate-triangles"
        return finish()
    axis = max(range(3), key=lambda k: max(b[1][k] for b in boxes)-min(b[0][k] for b in boxes))
    boxes.sort(key=lambda b: (b[0][axis], b[2], b[3]))
    other = [k for k in range(3) if k != axis]
    active = []
    for box in boxes:
        survivors = []
        for prior in active:
            if result["sweepSteps"] >= limit:
                result["status"] = "partial-sweep-budget"
                budget["sweepStepsRemaining"] -= result["sweepSteps"]
                return finish()
            result["sweepSteps"] += 1
            if prior[1][axis] < box[0][axis]-eps:
                continue
            survivors.append(prior)
            if any(prior[1][k] < box[0][k]-eps or box[1][k] < prior[0][k]-eps for k in other):
                continue
            same=prior[2]==box[2]
            if same and set(prior[4]).intersection(box[4]):
                result["adjacentPairsExcluded"] += 1
                if proper_crossing(prior[5],box[5],eps) or coplanar_overlap(prior[5],box[5],eps):
                    mark_contact(prior,box,"adjacentOverlapPairs")
                continue
            if same and separation(prior[5],box[5],eps) is None:
                mark_contact(prior,box,"nonadjacentPossibleContactPairs")
            result["narrowPhasePairs"] += 1
            length = proper_crossing(prior[5], box[5], eps)
            if length:
                result["crossingPairs"] += 1
                if regions is not None:
                    regions.observe(prior,box,"transverse",length)
                key = "sameObjectPairs" if prior[2] == box[2] else "differentObjectPairs"
                result[key] += 1
                if len(result["witnesses"]) < MAX_WITNESSES:
                    result["witnesses"].append({
                        "a": {"object": prior[2], "triangle": prior[3], "vertices": list(prior[4])},
                        "b": {"object": box[2], "triangle": box[3], "vertices": list(box[4])},
                        "intersectionLengthMetres": length})
            else:
                area=coplanar_overlap(prior[5],box[5],eps)
                if area:
                    result["coplanarPairs"]+=1
                    if regions is not None:
                        regions.observe(prior,box,"coplanar",area)
                    key="coplanarSameObjectPairs" if prior[2]==box[2] else "coplanarDifferentObjectPairs"
                    result[key]+=1
                    result["maxCoplanarOverlapSquareMetres"]=max(result["maxCoplanarOverlapSquareMetres"],area)
                    if len(result["coplanarWitnesses"])<MAX_WITNESSES:
                        result["coplanarWitnesses"].append({
                            "a":{"object":prior[2],"triangle":prior[3],"vertices":list(prior[4])},
                            "b":{"object":box[2],"triangle":box[3],"vertices":list(box[4])},
                            "overlapSquareMetres":area})
        survivors.append(box)
        active = survivors
    budget["sweepStepsRemaining"] -= result["sweepSteps"]
    shell_review["status"]="measured-sweep-scope-only"
    winding_cache=WindingCache(eps,solid_angle,prepared_solid_angle,prepare_winding_vertex)
    result["solidOccupancy"]=sampled_occupancy(boxes,budget,eps,excluded_objects,contact_faces,winding_cache)
    result["componentOccupancy"]=component_occupancy(boxes,budget,eps,solid_angle,excluded_objects,contact_faces,winding_cache)
    result["windingEvaluation"]=winding_cache.report()
    return finish()
