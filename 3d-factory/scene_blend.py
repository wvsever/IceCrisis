"""Fixed-placement dual-clip crossfade review schedule and evidence validation."""
import math
from scene_contacts import require, number
from scene_sequence import STAGES, bounds
from scene_capture import SAMPLES as CAPTURE_SAMPLES

WEIGHTS=(.25,.5,.75)
METHOD="LOCAL_TRS_SHORTEST_ARC_SMOOTHSTEP"
TOLERANCE=1e-5

# Retain the original hard baseline budget. The full-resolution producer
# failure rendered 41 frames in 420 s (~10 s/frame); allow 15 s per additional
# prescribed view. Inputs cannot expand the schedule or this finite cap.
BASE_RENDER_TIMEOUT_SECONDS=420
EXTRA_RENDER_SECONDS_PER_VIEW=15

def render_timeout_seconds(synthetic, mapped):
    require(type(synthetic) is bool and type(mapped) is bool,"Invalid render budget profile")
    if synthetic:
        return BASE_RENDER_TIMEOUT_SECONDS
    extra=(len(STAGES)-1)*len(WEIGHTS)+(len(CAPTURE_SAMPLES) if mapped else 0)
    return BASE_RENDER_TIMEOUT_SECONDS+EXTRA_RENDER_SECONDS_PER_VIEW*extra

def blend_weight(t):
    require(number(t) and 0<=t<=1,"Invalid blend parameter")
    return t*t*(3-2*t)

def blend_plan(frames):
    pairs=[(a,b) for a,b in zip(frames,frames[1:])
           if a["reviewTimeSeconds"]==b["reviewTimeSeconds"]]
    require(len(pairs)==len(STAGES)-1,"Incomplete blend boundaries")
    result=[]
    for i,(a,b) in enumerate(pairs):
        require(a["bearClip"]==STAGES[i] and b["bearClip"]==STAGES[i+1],
                "Incorrect blend boundary clips")
        require(all(a[k]==b[k] for k in ("bearPlacement","fishPlacement")),
                "Different boundary placements")
        for j,t in enumerate(WEIGHTS):
            result.append({"name":f"blend-{i:02d}-{j:02d}","from":a["name"],"to":b["name"],
                "reviewTimeSeconds":a["reviewTimeSeconds"]-.25+.5*t,
                "parameter":t,"weight":blend_weight(t),"outgoingPhase":.75+.25*t,
                "incomingPhase":.25*t,"bearClips":[a["bearClip"],b["bearClip"]],
                "fishClips":[a["fishClip"],b["fishClip"]],
                "bearPlacement":a["bearPlacement"],"fishPlacement":a["fishPlacement"]})
    return result

def validate_blends(rows,frames):
    expected=blend_plan(frames)
    require(len(rows)==len(expected),"Incomplete blend evidence")
    counts={}
    for row,sample in zip(rows,expected):
        require(all(row.get(k)==v for k,v in sample.items()) and
                row.get("file")==sample["name"]+".png" and row.get("method")==METHOD,
                "Incorrect blend evidence identity")
        require(number(row["blendSeconds"]) and row["blendSeconds"]>=0 and
                number(row["renderSeconds"]) and row["renderSeconds"]>=0,
                "Invalid blend timings")
        for actor in ("bear","fish"):
            bounds(row[actor+"Bounds"])
            m=row[actor+"Blend"]
            require(set(m)=={"transformCount","shapeCount","maxSourceRotationRadians",
                             "maxAppliedMatrixResidual","maxAppliedShapeResidual"},
                    "Incomplete blend measurement")
            for key,limit in (("transformCount",1000000),("shapeCount",1000000)):
                n=m[key]
                require(type(n) is int and 0<=n<=limit and (key!="transformCount" or n>0),
                        "Invalid blend counts")
                require(counts.setdefault((actor,key),n)==n,"Changed blend counts")
            require(number(m["maxSourceRotationRadians"]) and
                    0<=m["maxSourceRotationRadians"]<=math.pi+1e-6,
                    "Invalid source rotation delta")
            for key in ("maxAppliedMatrixResidual","maxAppliedShapeResidual"):
                require(number(m[key]) and 0<=m[key]<=TOLERANCE,"Blend application mismatch")
