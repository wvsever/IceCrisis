"""Streaming dense object-local shading motion, not proof of authored tangent fidelity."""
import math
import time
import resource
import numpy as np
from animated_surface_metrics import angular_difference, EPS

MAX_DENSE_CORNER_SAMPLES=3000000


def budget():
    return {"cornerSamplesRemaining":MAX_DENSE_CORNER_SAMPLES}


def compare(a,b):
    if len(a)!=len(b):
        return None,"changed-object-inventory"
    output=[]
    for old,new in zip(a,b):
        name,ids,polys,uv_name,uv,n,t,s=old
        name2,ids2,polys2,uv_name2,uv2,n2,t2,s2=new
        if name!=name2 or not np.array_equal(ids,ids2) or not np.array_equal(polys,polys2):
            return None,"changed-corner-correspondence"
        normal=angular_difference(n,n2)
        if normal is None:
            return None,"invalid-normal-correspondence"
        tangent=None
        sign_changes=None
        if (uv_name is not None and uv_name==uv_name2 and uv is not None and uv2 is not None
                and np.array_equal(uv,uv2) and t is not None and t2 is not None
                and s is not None and s2 is not None
                and np.all(np.abs(np.abs(s)-1)<=1e-6) and np.all(np.abs(np.abs(s2)-1)<=1e-6)):
            tangent=angular_difference(t,t2)
            if tangent is not None:
                sign_changes=int(np.count_nonzero(s!=s2))
        output.append((name,normal,tangent,sign_changes))
    return output,None


class DenseSurfaceMotion:
    def __init__(self,count,duration):
        self.count=count
        self.duration=duration
        self.first=self.previous=None
        self.observed=0
        self.previous_time=None
        self.reason=None
        self.tangent_complete=True
        self.maxima={}
        self.sign_changes=0
        self.extraction_seconds=0.
        self.comparison_seconds=0.
        self.corner_samples=0
        self.peak_rss=0

    @property
    def enabled(self):
        return self.reason is None

    def update_max(self,key,value,index,name,t):
        old=self.maxima.get(key)
        if old is None or value>old["value"]:
            self.maxima[key]={"value":value,"object":name,"corner":index,"timeSeconds":t}

    def observe(self,snapshots,t,report):
        started=time.perf_counter()
        self.extraction_seconds+=report["elapsedSeconds"]
        self.corner_samples+=report["cornerSamplesProcessed"]
        self.peak_rss=max(self.peak_rss,report["processPeakRssKiB"])
        try:
            if not snapshots:
                self.reason=report.get("reason") or "unmeasured-pose"
                return
            if not math.isfinite(t) or (self.previous_time is not None and t<=self.previous_time):
                self.reason="invalid-sample-time"
                return
            if self.first is None:
                self.first=snapshots
            else:
                rows,self.reason=compare(self.previous,snapshots)
                if self.reason:
                    return
                dt=t-self.previous_time
                for name,normal,tangent,sign_changes in rows:
                    self.update_max("normalStepRadians",*normal,name,t)
                    self.update_max("normalSpeedRadiansPerSecond",normal[0]/dt,normal[1],name,t)
                    if tangent is None:
                        self.tangent_complete=False
                    else:
                        self.update_max("tangentStepRadians",*tangent,name,t)
                        self.update_max("tangentSpeedRadiansPerSecond",tangent[0]/dt,tangent[1],name,t)
                        self.sign_changes+=sign_changes
            self.previous=snapshots
            self.previous_time=t
            self.observed+=1
        finally:
            if self.reason:
                self.first=self.previous=None
            self.comparison_seconds+=time.perf_counter()-started

    def finish(self):
        common={"sampleCount":self.observed,"expectedSampleCount":self.count,
                "cornerSamplesProcessed":self.corner_samples,
                "extractionElapsedSeconds":self.extraction_seconds,
                "comparisonElapsedSeconds":self.comparison_seconds,
                "processPeakRssKiB":max(self.peak_rss,resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)}
        if self.reason or self.observed!=self.count or self.count<2:
            return {**common,"status":"unmeasured","reason":self.reason or "incomplete-samples"}
        rows,reason=compare(self.first,self.previous)
        if reason:
            return {**common,"status":"unmeasured","reason":reason}
        loop_signs=0
        for name,normal,tangent,sign_changes in rows:
            self.update_max("loopNormalDeltaRadians",*normal,name,self.duration)
            if tangent is None:
                self.tangent_complete=False
            else:
                self.update_max("loopTangentDeltaRadians",*tangent,name,self.duration)
                loop_signs+=sign_changes
        if not self.tangent_complete:
            self.maxima={k:v for k,v in self.maxima.items() if "tangent" not in k.lower()}
        return {**common,"status":"measured-native-cadence-object-local",
                "tangentStatus":"measured-recomputed-fixed-active-uv" if self.tangent_complete else "unmeasured-incomplete-or-changed-uv-basis",
                "sampleRateHz":(self.count-1)/self.duration,"maxima":self.maxima,
                "adjacentBitangentSignChanges":self.sign_changes if self.tangent_complete else None,
                "loopBitangentSignChanges":loop_signs if self.tangent_complete else None,
                "interpretation":"Sampled shortest angular steps, not continuous-time bounds, world-space shading, authored tangent preservation or acceptance."}


def verify_dense_fixtures():
    ids=np.array([0,1,2]);polys=np.array([3])
    uv=np.array([[0.,0.],[1.,0.],[0.,1.]])
    n=np.tile([0.,0.,1.],(3,1))
    t=np.tile([1.,0.,0.],(3,1))
    u=np.tile([0.,1.,0.],(3,1))
    signs=np.ones(3)
    report={"elapsedSeconds":0.,"cornerSamplesProcessed":3,"processPeakRssKiB":0}
    def snap(tangent=t,sign=signs,coords=uv,indices=ids):
        return [("fixture",indices,polys,"UV",coords,n,tangent,sign)]
    m=DenseSurfaceMotion(3,1.)
    m.observe(snap(),0.,report)
    m.observe(snap(u,-signs),.5,report)
    m.observe(snap(),1.,report)
    good=m.finish()
    assert math.isclose(good["maxima"]["tangentStepRadians"]["value"],math.pi/2)
    assert good["maxima"]["normalStepRadians"]["value"]==0
    assert good["maxima"]["loopTangentDeltaRadians"]["value"]==0
    assert good["adjacentBitangentSignChanges"]==6 and good["loopBitangentSignChanges"]==0
    changed=DenseSurfaceMotion(2,1.)
    changed.observe(snap(),0.,report)
    changed.observe(snap(coords=uv+1),1.,report)
    assert changed.finish()["tangentStatus"]=="unmeasured-incomplete-or-changed-uv-basis"
    assert "tangentStepRadians" not in changed.finish()["maxima"]
    invalid=DenseSurfaceMotion(2,1.)
    invalid.observe(snap(),0.,report)
    invalid.observe(snap(indices=ids[::-1]),1.,report)
    assert invalid.finish()["status"]=="unmeasured"
    exhausted=DenseSurfaceMotion(2,1.)
    exhausted.observe(snap(),0.,report)
    exhausted.observe(None,1.,dict(report,reason="corner-sample-budget"))
    assert exhausted.finish()["status"]=="unmeasured"
    return {"syntheticNotArtwork":True,"returningTangent":good,
            "changedUV":changed.finish(),"changedCorrespondence":invalid.finish(),"exhausted":exhausted.finish()}
