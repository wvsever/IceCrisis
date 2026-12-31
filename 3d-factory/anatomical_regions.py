"""Authored skin-joint region hints; never infer or suppress anatomical defects."""
import json
import math
import re
import struct
import time
import resource
from contact_metrics import strict_pairs, require

MAX_JOINTS=256
MAX_REGIONS=24
MAX_PAIRS=128
MAX_VERTICES_POSE=200000
MAX_INFLUENCES_POSE=1600000
MAX_VERTICES_MODEL=1000000
MAX_INFLUENCES_MODEL=8000000
LABEL=re.compile(r"[a-z][a-z0-9-]{0,47}")
EXTRA="arcticLeapAnatomy"


def read_anatomy(path):
    with path.open("rb") as stream:
        header=stream.read(20)
        require(len(header)==20,"Truncated GLB anatomy header")
        magic,version,total,length,kind=struct.unpack("<4sIII4s",header)
        require(magic==b"glTF" and version==2 and kind==b"JSON"
                and total==path.stat().st_size and 0<length<=8*1024*1024
                and 20+length<=total,"Invalid GLB anatomy metadata envelope")
        raw=stream.read(length)
        require(len(raw)==length,"Truncated GLB anatomy JSON")
    doc=json.loads(raw,object_pairs_hook=strict_pairs)
    return parse_anatomy(doc)


def parse_anatomy(doc):
    extras=doc.get("extras")
    if not isinstance(extras,dict) or EXTRA not in extras:
        return None
    data=extras[EXTRA]
    require(isinstance(data,dict) and set(data)=={"version","jointRegions","declaredOverlapPairs"}
            and type(data["version"]) is int and data["version"]==1,"Invalid anatomy metadata")
    nodes=doc.get("nodes",[])
    joints={idx for skin in doc.get("skins",[]) for idx in skin["joints"]}
    names={}
    for i,node in enumerate(nodes):
        name=node.get("name")
        if isinstance(name,str):
            names.setdefault(name,[]).append(i)
    mapping=data["jointRegions"]
    require(isinstance(mapping,dict) and 0<len(mapping)<=MAX_JOINTS,"Invalid anatomy joint mapping")
    for name,region in mapping.items():
        require(isinstance(name,str) and 0<len(name)<=128 and not any(ord(c)<32 for c in name)
                and len(names.get(name,[]))==1 and names[name][0] in joints,
                "Anatomy mapping must identify one unique skin joint")
        require(isinstance(region,str) and LABEL.fullmatch(region) and region not in {"mixed","unmapped"},
                "Invalid anatomy region label")
    labels=set(mapping.values())
    require(len(labels)<=MAX_REGIONS,"Anatomy region budget exceeded")
    declared=data["declaredOverlapPairs"]
    require(isinstance(declared,list) and len(declared)<=MAX_PAIRS,"Invalid anatomy overlap declarations")
    checked=[]
    for pair in declared:
        require(isinstance(pair,list) and len(pair)==2 and all(isinstance(v,str) and v in labels for v in pair),
                "Unknown anatomy overlap region")
        canonical=sorted(pair)
        require(canonical not in checked,"Duplicate anatomy overlap declaration")
        checked.append(canonical)
    return {"version":1,"jointRegions":mapping,"declaredOverlapPairs":sorted(checked)}


def new_region_budget():
    return {"regionVerticesRemaining":MAX_VERTICES_MODEL,"regionInfluencesRemaining":MAX_INFLUENCES_MODEL}


def vertex_region(influences,groups):
    """Only unanimous positive mapped deform influences support one label."""
    regions=set()
    for index,weight in influences:
        if not math.isfinite(weight) or weight<0:
            return "unmapped"
        if weight==0:
            continue
        label=groups.get(index)
        if label is None:
            return "unmapped"
        regions.add(label)
    if not regions:
        return "unmapped"
    return next(iter(regions)) if len(regions)==1 else "mixed"


def triangle_region(labels):
    if "unmapped" in labels:
        return "unmapped"
    if "mixed" in labels or len(set(labels))!=1:
        return "mixed"
    return labels[0]


class RegionExtraction:
    def __init__(self,mapping,budget):
        self.mapping=mapping
        self.budget=budget
        self.started=time.perf_counter()
        self.vertex_count=0
        self.influence_count=0
        self.labels={}
        self.reason=None

    def add(self,obj,evaluated,mesh):
        if self.mapping is None or self.reason:
            return
        n=len(mesh.vertices)
        if self.vertex_count+n>MAX_VERTICES_POSE or n>self.budget["regionVerticesRemaining"]:
            self.reason="vertex-budget"
            self.labels.clear()
            return
        self.vertex_count+=n
        self.budget["regionVerticesRemaining"]-=n
        # Do not assume object or group names imply a rig relationship.
        armatures=[m.object for m in evaluated.modifiers if m.type=="ARMATURE" and m.show_viewport
                   and m.object is not None and m.object.type=="ARMATURE" and m.use_vertex_groups]
        groups={}
        if len(armatures)==1:
            rig=armatures[0]
            deform={b.name for b in rig.data.bones if b.use_deform}
            groups={g.index:self.mapping["jointRegions"][g.name] for g in obj.vertex_groups
                    if g.name in deform and g.name in self.mapping["jointRegions"]}
        vertices=[]
        for vertex in mesh.vertices:
            count=len(vertex.groups)
            if self.influence_count+count>MAX_INFLUENCES_POSE or count>self.budget["regionInfluencesRemaining"]:
                self.reason="influence-budget"
                self.labels.clear()
                return
            self.influence_count+=count
            self.budget["regionInfluencesRemaining"]-=count
            vertices.append(vertex_region(((g.group,g.weight) for g in vertex.groups),groups))
        for t in mesh.loop_triangles:
            self.labels[(obj.name,t.index)]=triangle_region([vertices[i] for i in t.vertices])

    def report(self):
        if self.mapping is None:
            return {"status":"unmeasured-no-authored-region-map"}
        status="unmeasured-"+self.reason if self.reason else "measured-skin-influence-proxy"
        return {"status":status,"verticesProcessed":self.vertex_count,"influencesProcessed":self.influence_count,
                "elapsedSeconds":time.perf_counter()-self.started,
                "processPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                "interpretation":"Authored joint labels plus evaluated positive skin influences; not a surface segmentation or artistic verdict."}


class RegionPairs:
    def __init__(self,labels,declared):
        self.labels=labels
        self.declared={tuple(sorted(p)) for p in declared}
        self.counts={}
        self.unresolved={"transverse":0,"coplanar":0}
        self.coverage={"mapped":0,"mixed":0,"unmapped":0}
        for label in labels.values():
            self.coverage[label if label in {"mixed","unmapped"} else "mapped"]+=1

    def observe(self,a,b,kind,value):
        x=self.labels.get((a[2],a[3]),"unmapped")
        y=self.labels.get((b[2],b[3]),"unmapped")
        if x in {"mixed","unmapped"} or y in {"mixed","unmapped"}:
            self.unresolved[kind]+=1
            return
        pair=tuple(sorted((x,y)))
        row=self.counts.setdefault(pair,{"regions":list(pair),"declaredOverlap":pair in self.declared,
            "transversePairs":0,"coplanarPairs":0,"maxIntersectionLengthMetres":0.0,
            "maxCoplanarOverlapSquareMetres":0.0})
        if kind=="transverse":
            row["transversePairs"]+=1
            row["maxIntersectionLengthMetres"]=max(row["maxIntersectionLengthMetres"],value)
        else:
            row["coplanarPairs"]+=1
            row["maxCoplanarOverlapSquareMetres"]=max(row["maxCoplanarOverlapSquareMetres"],value)

    def report(self,complete):
        return {"status":"measured-skin-influence-proxy" if complete else "partial-geometric-sweep",
                "triangleCoverage":self.coverage,"unresolvedPairs":self.unresolved,
                "regionPairs":[self.counts[p] for p in sorted(self.counts)],
                "interpretation":"All measured intersections remain counted. Author-declared overlap is a review hint, never permission or acceptance."}
