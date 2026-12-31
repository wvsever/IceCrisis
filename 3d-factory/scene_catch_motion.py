"""Bounded evaluated catch samples and linear anchor-only motion diagnostics."""
import math
from scene_contacts import number, require, witness
from scene_landmarks import BEAR, FISH, point, relative

STEPS=16
METHOD="EVALUATED_CATCH_POSE_GRID_V1"

def dense_plan(frames):
    base=[f for f in frames if f["bearClip"]=="catch"]
    require(len(base)==3 and [f["bearPhase"] for f in base]==[0.,.5,1.] and
            [f["reviewTimeSeconds"] for f in base]==[3.,3.5,4.],
            "Unexpected baseline catch schedule")
    a,b=base[0],base[-1]
    result=[]
    for i in range(STEPS+1):
        phase=i/STEPS
        baseline=base[i//(STEPS//2)] if i%(STEPS//2)==0 else None
        row={"name":f"catch-probe-{i:02d}","reviewTimeSeconds":3.+phase,
             "bearClip":"catch","bearPhase":phase,"fishClip":"leap","fishPhase":phase,
             "bearPlacement":[(1-phase)*x+phase*y for x,y in zip(a["bearPlacement"],b["bearPlacement"])],
             "fishPlacement":[(1-phase)*x+phase*y for x,y in zip(a["fishPlacement"],b["fishPlacement"])],
             "baselineSample":baseline["name"] if baseline else None}
        if baseline:
            for k in ("bearPlacement","fishPlacement"):
                row[k]=baseline[k]
        result.append(row)
    return result

def baseline_probe(frame):
    l=frame["landmarkDiagnostics"]
    p=l["positionsMetres"]
    return {"mouthMetres":p[BEAR]["mouth"],"anchorMetres":p[FISH]["captureAnchor"],
            "mouthToFishSurface":l["mouthToFishSurface"],
            "anchorRelation":l["captureAnchorRelation"]}

def validate_dense(evidence,frames,mapped):
    require(set(evidence)=={"method","status","samples","elapsedSeconds"} and
            evidence["method"]==METHOD and number(evidence["elapsedSeconds"]) and evidence["elapsedSeconds"]>=0,
            "Invalid dense catch evidence")
    if not mapped:
        require(evidence["status"]=="UNSUPPORTED_NO_MAPPING" and evidence["samples"]==[],
                "Unmapped dense catch claim")
        return
    require(evidence["status"]=="EVALUATED_POSE_SAMPLES","Invalid dense catch status")
    expected=dense_plan(frames)
    samples=evidence["samples"]
    require(len(samples)==len(expected),"Incomplete dense catch samples")
    by_name={f["name"]:f for f in frames}
    for row,sample in zip(samples,expected):
        require(set(row)==set(sample)|{"mouthMetres","anchorMetres","mouthToFishSurface","anchorRelation"} and
                all(row[k]==v for k,v in sample.items()),"Dense catch sample identity mismatch")
        mouth,anchor=point(row["mouthMetres"]),point(row["anchorMetres"])
        require(row["anchorRelation"]==relative(mouth,anchor),"Dense anchor relation mismatch")
        w=row["mouthToFishSurface"]
        require(w["sourceVertexMetres"]==mouth and witness(w,"distanceMetres")>=0,
                "Invalid dense surface witness")
        if sample["baselineSample"]:
            require(all(row[k]==v for k,v in baseline_probe(by_name[sample["baselineSample"]]).items()),
                    "Dense baseline evidence mismatch")

def sweep(a,b,limit):
    """Minimum distance on a linear relative-anchor segment; never a surface test."""
    point(a)
    point(b)
    require(number(limit) and limit>=0,"Invalid sweep radius")
    v=[y-x for x,y in zip(a,b)]
    speed2=sum(x*x for x in v)
    require(math.isfinite(speed2),"Sweep overflow")
    t=max(0.,min(1.,-sum(x*y for x,y in zip(a,v))/speed2)) if speed2 else 0.
    p=[x+t*y for x,y in zip(a,v)]
    d=math.hypot(*p)
    require(math.isfinite(d),"Sweep overflow")
    return {"closestParameter":t,"minimumAnchorDistanceMetres":d,
            "anchorThresholdReached":d<=limit}

def motion_review(evidence,profile):
    samples=evidence["samples"]
    if not samples:
        return {"status":"UNSUPPORTED_NO_MAPPING","samples":[],"anchorSegments":[],
                "firstEligibleSample":None}
    amax=profile["maxAnchorDistanceMetres"]
    smax=profile["maxMouthSurfaceDistanceMetres"]
    rows=[]
    for s in samples:
        a=s["anchorRelation"]["distanceMetres"]
        m=s["mouthToFishSurface"]["distanceMetres"]
        failed=[k for k,v,limit in (("ANCHOR_DISTANCE",a,amax),("MOUTH_SURFACE_DISTANCE",m,smax)) if v>limit]
        rows.append({"sample":s["name"],"reviewTimeSeconds":s["reviewTimeSeconds"],
                     "baselineSample":s["baselineSample"],"anchorDistanceMetres":a,
                     "mouthSurfaceDistanceMetres":m,"failedCriteria":failed,
                     "status":"INELIGIBLE" if failed else "ELIGIBLE_REVIEW_SAMPLE"})
    segments=[]
    for a,b in zip(samples,samples[1:]):
        result=sweep(a["anchorRelation"]["fishMinusMouthMetres"],b["anchorRelation"]["fishMinusMouthMetres"],amax)
        start,end=a["reviewTimeSeconds"],b["reviewTimeSeconds"]
        segments.append(dict(result,fromSample=a["name"],toSample=b["name"],
            intervalSeconds=[start,end],closestReviewTimeSeconds=start+(end-start)*result["closestParameter"],
            surfaceContact="NOT_EVALUATED_BETWEEN_SAMPLES"))
    first=next((x for x in rows if x["status"]=="ELIGIBLE_REVIEW_SAMPLE"),None)
    return {"status":"ELIGIBLE_SAMPLE_OBSERVED" if first else "NO_ELIGIBLE_SAMPLE_OBSERVED",
            "samples":rows,"anchorSegments":segments,"firstEligibleSample":first["sample"] if first else None}
