"""Pose-local exact-input reuse of the existing scalar winding evaluator.

No approximate multipole sums, quantization, tolerant welding or cross-pose reuse.
"""
import math
import resource
import time

MAX_CACHED_QUERIES=8192


class WindingCache:
    def __init__(self,eps,solid_angle,prepared_angle=None,prepare_vertex=None,max_entries=MAX_CACHED_QUERIES):
        self.eps=eps
        self.solid_angle=solid_angle
        self.prepared_angle=prepared_angle
        self.prepare_vertex=prepare_vertex
        self.max_entries=min(MAX_CACHED_QUERIES,max(0,max_entries))
        self.targets={}
        self.cache={}
        self.stats={"queries":0,"cacheHits":0,"cacheMisses":0,"faceTests":0,
                    "vertexPreparations":0,"vertexPreparationHits":0,"cacheAdmissionRefusals":0,
                    "faceBudgetRefusals":0,"elapsedSeconds":0.0}

    def target(self,faces):
        # The exact ordered immutable boxes are retained for the pose, so
        # object identity cannot be recycled. Never key by name or counts.
        key=tuple(id(f) for f in faces)
        if key not in self.targets:
            self.targets[key]=(len(self.targets),tuple(faces))
        return self.targets[key]

    def evaluate(self,target,point,remaining):
        started=time.perf_counter()
        stats=self.stats
        stats["queries"]+=1
        token,faces=target
        # float.hex distinguishes signed zero as well as exact binary values.
        # Nonfinite input must abstain rather than enter the cache.
        if not all(math.isfinite(x) for x in point):
            return "unmeasured",None,0
        key=(token,tuple(float(x).hex() for x in point))
        try:
            if key in self.cache:
                stats["cacheHits"]+=1
                status,winding=self.cache[key]
                return status,winding,0
            stats["cacheMisses"]+=1
            if len(faces)>remaining:
                stats["faceBudgetRefusals"]+=1
                return "budget",None,0
            # Shared indexed vertex preparation is safe only when the exact
            # coordinate bits agree. A fresh map is used for every query.
            vertices={}
            angles=[]
            used=0
            status="ambiguous"
            winding=None
            for face in faces:
                used+=1
                if self.prepared_angle is None:
                    angle=self.solid_angle(point,face[5],self.eps)
                else:
                    values=[]
                    for index,coord in zip(face[4],face[5]):
                        # The target eligibility checks require consistent
                        # indexed positions; also bind exact coordinate bits
                        # so standalone callers cannot alias signed zeros.
                        k=(index,tuple(float(x).hex() for x in coord))
                        if k not in vertices:
                            vertices[k]=self.prepare_vertex(point,coord)
                            stats["vertexPreparations"]+=1
                        else:
                            stats["vertexPreparationHits"]+=1
                        values.append(vertices[k])
                    angle=self.prepared_angle(values,self.eps)
                if angle is None or not math.isfinite(angle):
                    break
                angles.append(angle)
            stats["faceTests"]+=used
            if len(angles)==len(faces):
                winding=abs(math.fsum(angles))/(4*math.pi)
                if math.isfinite(winding):
                    status="measured"
                else:
                    winding=None
            if len(self.cache)<self.max_entries:
                self.cache[key]=(status,winding)
            else:
                stats["cacheAdmissionRefusals"]+=1
            return status,winding,used
        finally:
            stats["elapsedSeconds"]+=time.perf_counter()-started

    def report(self):
        return {**self.stats,"cachedQueries":len(self.cache),"registeredTargets":len(self.targets),
                "maxCachedQueries":self.max_entries,
                "processPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                "interpretation":"Exact-input scalar reuse within one evaluated pose; no numerical approximation or solid certification."}
