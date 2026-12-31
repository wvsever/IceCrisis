"""Deterministic scene review samples; not a physics model."""
import math
STAGES=("crouch","launch","airborne","catch","land","swim","climb")

def plan(distance,b_width,bear_width,top=.25):
    if not all(math.isfinite(x) and x>0 for x in (distance,b_width,bear_width,top)):
        raise ValueError("Invalid scene dimensions")
    edge=distance+b_width/2
    safe=edge-min(b_width/4,bear_width/2)
    outside=edge+bear_width/2+.35
    bear=[(0,0,top),(0,0,top),(distance*.32,0,top+.95),
          (distance*.65,0,top+1.25),(distance*.82,0,top+.65),
          (safe,0,top),(outside,0,-.35),(safe,0,top)]
    fish=[(distance*.35,-.3,-.25),(distance*.4,-.3,-.2),
          (distance*.48,-.25,top+.5),(distance*.65,-.2,top+1.5),
          (distance*.82,-.2,top+.9),(distance*.95,-.3,-.15),
          (outside,-.5,-.3),(outside,-.7,-.3)]
    result=[]
    for i,clip in enumerate(STAGES):
        for j,t in enumerate((0.,.5,1.)):
            b=[(1-t)*x+t*y for x,y in zip(bear[i],bear[i+1])]
            if clip in ("swim","climb") and t==.5:
                b=[outside,0,top]
            result.append(dict(name=f"{i:02d}-{clip}-{j:02d}",reviewTimeSeconds=i+t,
                bearClip=clip,bearPhase=t,bearPlacement=b,
                fishClip="leap" if clip in ("launch","airborne","catch","land") else "swim",
                fishPhase=t,fishPlacement=[(1-t)*x+t*y for x,y in zip(fish[i],fish[i+1])]))
    return result

def bounds(value):
    if (len(value)!=2 or any(len(p)!=3 for p in value)
            or any(not math.isfinite(x) for p in value for x in p)
            or any(lo>hi for lo,hi in zip(*value))):
        raise ValueError("Invalid AABB")
    return value

def relation(a,b):
    a,b=bounds(a),bounds(b)
    overlap=[min(a[1][i],b[1][i])-max(a[0][i],b[0][i]) for i in range(3)]
    return dict(axisSignedOverlapMetres=overlap,
        aabbDistanceMetres=math.sqrt(sum(min(0,x)**2 for x in overlap)),
        aabbIntersectionCubicMetres=math.prod(max(0,x) for x in overlap))

def transition(a,b):
    a,b=bounds(a),bounds(b)
    return max(abs(a[j][i]-b[j][i]) for j in range(2) for i in range(3))

def validate_schedule(frames,expected):
    if len(frames)!=len(expected):
        raise ValueError("Incomplete sequence")
    for frame,sample in zip(frames,expected):
        if any(frame.get(k)!=v for k,v in sample.items()) or frame.get("file")!=sample["name"]+".png":
            raise ValueError("Sequence identity mismatch")
        bounds(frame["bearBounds"])
        bounds(frame["fishBounds"])


MAX_TRANSITION_VERTICES = 1_000_000

def vertex_transition(before, after):
    """Corresponding world-space vertices from the same evaluated mesh order."""
    if len(before)!=len(after) or not 0<len(before)<=3*MAX_TRANSITION_VERTICES or len(before)%3:
        raise ValueError("Invalid transition vertex correspondence")
    count=len(before)//3
    maximum=total=0.
    for i in range(0,len(before),3):
        a,b=before[i:i+3],after[i:i+3]
        if not all(math.isfinite(x) for x in (*a,*b)):
            raise ValueError("Nonfinite transition coordinates")
        distance=math.dist(a,b)
        total+=distance*distance
        maximum=max(maximum,distance)
    rms=math.sqrt(total/count)
    if not math.isfinite(rms):
        raise ValueError("Transition displacement overflow")
    return dict(vertexCount=count,maxDisplacementMetres=maximum,rmsDisplacementMetres=rms)

def validate_boundaries(frames, evidence):
    """Recompute boundary identities and AABB metrics from accepted frames."""
    pairs=[(a,b) for a,b in zip(frames,frames[1:])
           if a["reviewTimeSeconds"]==b["reviewTimeSeconds"]]
    if len(evidence)!=len(pairs) or len(pairs)!=len(STAGES)-1:
        raise ValueError("Missing or extra boundary evidence")
    counts={}
    for (a,b),row in zip(pairs,evidence):
        if (row.get("from"),row.get("to"),row.get("reviewTimeSeconds")) != (
                a["name"],b["name"],b["reviewTimeSeconds"]):
            raise ValueError("Boundary identity mismatch")
        for model in ("bear","fish"):
            if row.get(model+"MaxAABBEndpointDeltaMetres")!=transition(a[model+"Bounds"],b[model+"Bounds"]):
                raise ValueError("Boundary AABB evidence mismatch")
            m=row[model+"VertexDisplacement"]
            n=m["vertexCount"]
            maximum,rms=m["maxDisplacementMetres"],m["rmsDisplacementMetres"]
            if (type(n) is not int or not 0<n<=MAX_TRANSITION_VERTICES or
                not all(type(v) in (float,int) and math.isfinite(v) for v in (maximum,rms)) or
                not 0<=rms<=maximum+1e-12 or maximum>rms*math.sqrt(n)+1e-12):
                raise ValueError("Invalid vertex displacement evidence")
            if counts.setdefault(model,n)!=n:
                raise ValueError("Changed boundary vertex count")
