"""Geometric intersection with the prescribed horizontal water plane, not fluid physics."""
import math
import time

from scene_contacts import MAX_VERTICES, MAX_TRIANGLES, number, require
from scene_landmarks import BEAR, FISH, point
from scene_sequence import bounds
from scene_effects import WATER_ENTRY

MAX_WATER_TRIANGLES=4096
PLANE_Z=0.
ACTORS=(BEAR,FISH)

def triangle_indices(n):
    require(type(n) is int and 0<n<=MAX_TRIANGLES,"Invalid water triangle count")
    count=min(n,MAX_WATER_TRIANGLES)
    return [i*n//count for i in range(count)]

def area(a,b,c):
    u=[b[i]-a[i] for i in range(3)]
    v=[c[i]-a[i] for i in range(3)]
    return .5*math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])

def intersection(a,b):
    t=-a[2]/(b[2]-a[2])
    return [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),PLANE_Z]

def triangle_water(a,b,c):
    """Clip a triangle at z=0. Coplanar surface is neither strictly wet nor dry."""
    tri=[a,b,c]
    total=area(*tri)
    lo,hi=min(p[2] for p in tri),max(p[2] for p in tri)
    if lo>=0 or total==0:
        return total,0.,None
    if hi<=0:
        return total,total,None
    polygon=[]
    cut=[]
    for p,q in zip(tri,tri[1:]+tri[:1]):
        if p[2]<=0:
            polygon.append(p)
        if p[2]==0:
            cut.append(list(p))
        if (p[2]<0<q[2]) or (q[2]<0<p[2]):
            hit=intersection(p,q)
            polygon.append(hit)
            cut.append(hit)
    wet=sum(area(polygon[0],polygon[i],polygon[i+1]) for i in range(1,len(polygon)-1))
    require(len(cut)==2,"Invalid triangle-plane intersection")
    segment=cut if math.dist(*cut)>0 else None
    return total,min(total,max(0.,wet)),segment

def water_state(counts):
    if counts["below"]:
        return "PARTLY_SUBMERGED" if counts["above"] else "SUBMERGED"
    return "TOUCHING" if counts["onPlane"] else "ABOVE"

def measure_water(vertices,triangles):
    started=time.monotonic()
    require(0<len(vertices)<=MAX_VERTICES,"Invalid water vertex count")
    lo=float("inf")
    hi=-float("inf")
    counts={"above":0,"onPlane":0,"below":0}
    for v in vertices:
        z=v[2]
        require(number(z),"Invalid water vertex")
        counts["above" if z>0 else "below" if z<0 else "onPlane"]+=1
        lo=min(lo,z)
        hi=max(hi,z)
    total=wet=line=0.
    crossing=0
    witness=None
    indices=triangle_indices(len(triangles))
    for i in indices:
        a,b,c=(vertices[j] for j in triangles[i])
        ta,wa,segment=triangle_water(a,b,c)
        total+=ta
        wet+=wa
        if segment is not None:
            crossing+=1
            line+=math.dist(*segment)
            if witness is None:
                witness=segment
    return {"state":water_state(counts),"vertexCount":len(vertices),"vertexSides":counts,
            "verticalExtentMetres":[lo,hi],"triangleCount":len(triangles),
            "sampledTriangleCount":len(indices),"sampledSurfaceAreaSquareMetres":total,
            "sampledSubmergedAreaSquareMetres":wet,"sampledSubmergedAreaFraction":wet/total if total else None,
            "crossingTriangleCount":crossing,"sampledWaterlineLengthMetres":line,
            "firstCrossingSegmentMetres":witness,"elapsedSeconds":time.monotonic()-started}

def validate_water(row,actor_bounds):
    require(set(row)==set(ACTORS),"Incomplete water actors")
    for actor,key in ((BEAR,"bearBounds"),(FISH,"fishBounds")):
        m=row[actor]
        require(set(m)=={"state","vertexCount","vertexSides","verticalExtentMetres","triangleCount",
                         "sampledTriangleCount","sampledSurfaceAreaSquareMetres",
                         "sampledSubmergedAreaSquareMetres","sampledSubmergedAreaFraction",
                         "crossingTriangleCount","sampledWaterlineLengthMetres",
                         "firstCrossingSegmentMetres","elapsedSeconds"},"Incomplete water evidence")
        n=m["vertexCount"]
        require(type(n) is int and 0<n<=MAX_VERTICES,"Invalid water vertices")
        counts=m["vertexSides"]
        require(set(counts)=={"above","onPlane","below"} and
                all(type(v) is int and 0<=v<=n for v in counts.values()) and sum(counts.values())==n,
                "Invalid water partition")
        lo,hi=m["verticalExtentMetres"]
        require(number(lo) and number(hi) and lo<=hi,"Invalid water extent")
        require((lo<0)==bool(counts["below"]) and (hi>0)==bool(counts["above"]) and
                (lo==0 or hi==0)<=bool(counts["onPlane"]),"Inconsistent water vertex sides")
        require(m["state"]==water_state(counts),"Incorrect water state")
        bb=bounds(actor_bounds[key])
        require(all(math.isclose(x,y,rel_tol=1e-5,abs_tol=1e-5)
                    for x,y in ((lo,bb[0][2]),(hi,bb[1][2]))),"Water extent differs from mesh bounds")
        nt=m["triangleCount"]
        require(type(nt) is int and 0<nt<=MAX_TRIANGLES and
                type(m["sampledTriangleCount"]) is int and m["sampledTriangleCount"]==min(nt,MAX_WATER_TRIANGLES),
                "Invalid water triangle sampling")
        total,wet,line=(m[k] for k in ("sampledSurfaceAreaSquareMetres","sampledSubmergedAreaSquareMetres",
                                      "sampledWaterlineLengthMetres"))
        require(all(number(v) and v>=0 for v in (total,wet,line,m["elapsedSeconds"])) and
                wet<=total+max(1e-10,total*1e-10),"Invalid water area or timing")
        f=m["sampledSubmergedAreaFraction"]
        require((f is None if total==0 else number(f) and 0<=f<=1+1e-10 and
                 math.isclose(f,wet/total,abs_tol=1e-10)),"Invalid submerged fraction")
        require(counts["below"] or wet==0,"Wet area without submerged vertices")
        c=m["crossingTriangleCount"]
        require(type(c) is int and 0<=c<=m["sampledTriangleCount"] and (c>0)==(line>0),
                "Invalid waterline count")
        w=m["firstCrossingSegmentMetres"]
        if not c:
            require(w is None,"Unexpected waterline witness")
        else:
            require(counts["above"] and counts["below"] and isinstance(w,list) and len(w)==2,
                    "Missing crossing evidence")
            for p in w:
                point(p)
                require(p[2]==PLANE_Z and all(bb[0][i]-1e-5<=p[i]<=bb[1][i]+1e-5 for i in range(3)),
                        "Waterline witness outside geometry")
            require(0<math.dist(*w)<=line+1e-8,"Invalid crossing segment length")

def water_events(frames):
    """Only observed dry/wet state changes; equal-time endpoints are not motion."""
    events=[]
    for a,b in zip(frames,frames[1:]):
        start,end=a["reviewTimeSeconds"],b["reviewTimeSeconds"]
        for actor in ACTORS:
            before=a["waterDiagnostics"][actor]["vertexSides"]["below"]>0
            after=b["waterDiagnostics"][actor]["vertexSides"]["below"]>0
            if before==after:
                continue
            events.append({"asset":actor,"from":a["name"],"to":b["name"],
                "intervalSeconds":[start,end],"kind":"BOUNDARY_STATE_CHANGE" if start==end
                else "ENTRY_OBSERVED" if after else "EXIT_OBSERVED",
                "fromWet":before,"toWet":after})
    entries=[e for e in events if e["asset"]==BEAR and e["kind"]=="ENTRY_OBSERVED"]
    return {"events":events,"scheduledSplashStartSeconds":WATER_ENTRY,
            "scheduledSplashWithinObservedBearEntryInterval":any(
                e["intervalSeconds"][0]<=WATER_ENTRY<=e["intervalSeconds"][1] for e in entries)}
