"""Optional authored contact diagnostics for glTF skeletal animations.

No inferred contact, automatic artistic approval or engine physics simulation.
"""
import json
import math
import struct

MAX_MARKERS=16
MAX_INTERVALS=32
EXTRA="arcticLeapContacts"

def require(ok,message):
    if not ok:
        raise ValueError(message)

def number(x):
    return type(x) in (int,float) and math.isfinite(x)

def strict_pairs(items):
    result={}
    for key,value in items:
        require(key not in result,"Duplicate GLB JSON key")
        result[key]=value
    return result

def read_contacts(path,clips,origin,fixture=False):
    with path.open("rb") as stream:
        header=stream.read(20)
        require(len(header)==20,"Truncated GLB header")
        magic,version,total,length,kind=struct.unpack("<4sIII4s",header)
        require(magic==b"glTF" and version==2 and kind==b"JSON"
                and total==path.stat().st_size and 0<length<=8*1024*1024
                and 20+length<=total,"Invalid GLB contact metadata envelope")
        raw=stream.read(length)
        require(len(raw)==length,"Truncated GLB JSON")
    doc=json.loads(raw,object_pairs_hook=strict_pairs)
    nodes=doc.get("nodes",[])
    joints={idx for skin in doc.get("skins",[]) for idx in skin["joints"]}
    names={}
    for idx,node in enumerate(nodes):
        name=node.get("name")
        if isinstance(name,str):
            names.setdefault(name,[]).append(idx)
    result={}
    for anim in doc.get("animations",[]):
        extras=anim.get("extras")
        if not isinstance(extras,dict) or EXTRA not in extras:
            continue
        clip=anim.get("name")
        require(clip in clips and clip not in result,"Invalid contact animation name")
        require(origin=="ground-center" or fixture,"Contact metadata requires ground-center origin")
        markers=extras[EXTRA]
        require(isinstance(markers,list) and 0<len(markers)<=MAX_MARKERS,
                "Invalid authored contact marker count")
        checked=[]
        seen=set()
        duration=clips[clip]
        require(number(duration) and duration>0,"Invalid contact clip duration")
        for marker in markers:
            require(isinstance(marker,dict) and set(marker)=={"joint","intervals"},
                    "Invalid contact marker fields")
            name=marker["joint"]
            require(isinstance(name,str) and 0<len(name)<=128 and name not in seen
                    and len(names.get(name,[]))==1 and names[name][0] in joints,
                    "Contact marker must identify one unique skin joint")
            seen.add(name)
            intervals=marker["intervals"]
            require(isinstance(intervals,list) and 0<len(intervals)<=MAX_INTERVALS,
                    "Invalid contact interval count")
            previous=-1
            for interval in intervals:
                require(isinstance(interval,list) and len(interval)==2 and all(number(v) for v in interval)
                        and 0<=interval[0]<interval[1]<=duration and interval[0]>=previous,
                        "Invalid or overlapping authored contact interval")
                previous=interval[1]
            checked.append({"joint":name,"intervals":intervals})
        result[clip]=checked
    return result

def measure_contacts(markers,samples):
    """Samples: (clip seconds, {joint: Blender world-space head xyz metres})."""
    if not markers:
        return {"footContactStatus":"not-measured-no-authored-contact-markers","footContacts":[]}
    require(len(samples)>=2 and all(number(t) for t,_ in samples)
            and all(a[0]<b[0] for a,b in zip(samples,samples[1:])),
            "Invalid contact sample times")
    results=[]
    for marker in markers:
        for start,end in marker["intervals"]:
            points=[coords[marker["joint"]] for t,coords in samples if start-1e-8<=t<=end+1e-8]
            require(all(len(p)==3 and all(number(x) for x in p) for p in points),
                    "Non-finite contact sample")
            row={"joint":marker["joint"],"startSeconds":start,"endSeconds":end,
                 "sampleCount":len(points)}
            if len(points)<2:
                row["status"]="insufficient-samples"
            else:
                first=points[0]
                row.update(status="measured",
                    maxHorizontalExcursionMetres=max(math.dist(first[:2],p[:2]) for p in points),
                    horizontalPathMetres=sum(math.dist(a[:2],b[:2]) for a,b in zip(points,points[1:])),
                    maxHeightAboveGroundMetres=max(0.0,max(p[2] for p in points)),
                    maxPenetrationMetres=max(0.0,max(-p[2] for p in points)),
                    maxAbsoluteHeightMetres=max(abs(p[2]) for p in points))
            results.append(row)
    return {"footContactStatus":("measured-authored-markers" if all(r["status"]=="measured" for r in results)
                                 else "partial-insufficient-contact-samples"),
            "footContacts":results}
