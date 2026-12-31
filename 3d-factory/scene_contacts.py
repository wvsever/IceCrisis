"""Bounded sampled surface evidence for integrated scene review; not physics."""
import math

MAX_SAMPLES=2048
MAX_TRIANGLES=500_000
MAX_VERTICES=1_000_000
FLOES=("ice-floe-a","ice-floe-b")

def sample_indices(count):
    if type(count) is not int or not 0<count<=MAX_VERTICES:
        raise ValueError("Invalid surface vertex count")
    n=min(count,MAX_SAMPLES)
    return [i*count//n for i in range(n)]

def closest(points, tree):
    best=None
    for p in points:
        q,_,_,distance=tree.find_nearest(p)
        if q is None or distance is None:
            raise ValueError("Missing nearest surface")
        if best is None or distance<best["distanceMetres"]:
            best={"sourceVertexMetres":list(p),"targetSurfaceMetres":list(q),
                  "distanceMetres":float(distance)}
    return {"sampleCount":len(points),"nearest":best}

def support(points, tree, top, bottom):
    # Cast from above BOTH the actor and floe: below-surface vertices must
    # retain negative clearance rather than being silently counted as misses.
    hits=0
    low=high=None
    for p in points:
        origin=(p[0],p[1],max(top,p[2])+1.)
        q,_,_,_=tree.ray_cast(origin,(0.,0.,-1.),origin[2]-bottom+1.)
        if q is None:
            continue
        hits+=1
        delta=float(p[2]-q[2])
        witness={"sourceVertexMetres":list(p),"targetSurfaceMetres":list(q),
                 "verticalClearanceMetres":delta}
        if low is None or delta<low["verticalClearanceMetres"]:
            low=witness
        if high is None or delta>high["verticalClearanceMetres"]:
            high=witness
    return {"sampleCount":len(points),"hitCount":hits,"minimum":low,"maximum":high}

def require(ok, message):
    if not ok:
        raise ValueError(message)

def number(v):
    return type(v) in (int,float) and math.isfinite(v)

def witness(row, key, vertical=False):
    a,b=row["sourceVertexMetres"],row["targetSurfaceMetres"]
    require(len(a)==len(b)==3 and all(number(v) for v in (*a,*b)), "Invalid surface witness")
    d=row[key]
    require(number(d),"Invalid witness distance")
    expected=a[2]-b[2] if vertical else math.dist(a,b)
    # Blender's BVH works in single precision; allow float conversion error.
    require(math.isclose(d,expected,rel_tol=1e-5,abs_tol=1e-5),"Surface witness distance mismatch")
    if vertical:
        require(all(math.isclose(a[i],b[i],rel_tol=1e-5,abs_tol=1e-5) for i in (0,1)),
                "Nonvertical support witness")
    return d

def validate_contacts(row):
    require(set(row)=={"bearToFish","fishToBear","bearFloeSupport","elapsedSeconds"},
            "Missing surface diagnostic")
    require(number(row["elapsedSeconds"]) and row["elapsedSeconds"]>=0,"Invalid surface timing")
    for key in ("bearToFish","fishToBear"):
        m=row[key]
        require(type(m["sampleCount"]) is int and 0<m["sampleCount"]<=MAX_SAMPLES,
                "Invalid nearest sample count")
        require(witness(m["nearest"],"distanceMetres")>=0,"Negative nearest distance")
    require(set(row["bearFloeSupport"])==set(FLOES),"Missing floe evidence")
    for m in row["bearFloeSupport"].values():
        n,h=m["sampleCount"],m["hitCount"]
        require(type(n) is int and n==row["bearToFish"]["sampleCount"] and type(h) is int and 0<=h<=n,
                "Invalid support counts")
        if h:
            lo=witness(m["minimum"],"verticalClearanceMetres",True)
            hi=witness(m["maximum"],"verticalClearanceMetres",True)
            require(lo<=hi,"Reversed support extrema")
        else:
            require(m["minimum"] is None and m["maximum"] is None,"Witness without support hit")
