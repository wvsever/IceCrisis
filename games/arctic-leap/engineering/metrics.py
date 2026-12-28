"""Bounded engineering telemetry, no session IDs or credential-bearing labels."""
import json
import math
import time
from collections import Counter
from threading import Lock
from uuid import uuid4

BUCKET_MS=(1,5,10,25,50,100,250,500,1000,2500,5000,10000,30000,60000)
BUCKET_NS=tuple(x*1000000 for x in BUCKET_MS)
HISTOGRAMS=("request","discovery","api","dbBegin","dbTransaction","discoveryLeader","discoveryJoin")
COUNTERS=("requestCompleted","requestReplay","requestFailed","discoveryFailed","apiCalls",
          "apiFailed","authRejected","admissionRejected","dbCommitted","dbRolledBack","dbContention",
          "discoveryLeaders","discoveryJoined","discoveryFlightFailed","discoveryJoinTimeout",
          "discoveryStale")
BLOCK_REASONS=("ineligible","openPR","dependencies","prScope","activeScope")
STATUSES=("claimed","no-eligible-work","session-busy","renewed","released",
          "registration-intent","registration-observed","ci-observed","merge-observed",
          "engineering-accepted","accepted-lease-released")
def elapsed_ns(start):
    return max(0,time.perf_counter_ns()-start)

class Metrics:
    """Fixed-cardinality process-local counters and latency histograms."""
    def __init__(self):
        self.lock=Lock()
        self.epoch=uuid4().hex
        self.counters={key:0 for key in COUNTERS}
        self.hist={key:[0]*(len(BUCKET_NS)+1) for key in HISTOGRAMS}
        self.maxima={key:0 for key in HISTOGRAMS}
    def increment(self,key):
        with self.lock:
            self.counters[key]+=1
    def observe(self,key,ns):
        from bisect import bisect_left
        with self.lock:
            self.hist[key][bisect_left(BUCKET_NS,ns)]+=1
            self.maxima[key]=max(self.maxima[key],ns)
    def report(self):
        with self.lock:
            counts=dict(self.counters)
            hist={k:list(v) for k,v in self.hist.items()}
            maxima=dict(self.maxima)
        def percentile(bins,fraction):
            total=sum(bins)
            if not total:
                return None
            target=math.ceil(total*fraction)
            seen=0
            for i,n in enumerate(bins):
                seen+=n
                if seen>=target:
                    return BUCKET_MS[i] if i<len(BUCKET_MS) else None
        return dict(scope="process-since-construction",epoch=self.epoch,counters=counts,
                    bucketUpperMs=list(BUCKET_MS),latencies={
                        key:dict(count=sum(bins),buckets=bins,
                                 p50UpperMs=percentile(bins,.5),p95UpperMs=percentile(bins,.95),
                                 p99UpperMs=percentile(bins,.99),
                                 maxMs=maxima[key]/1000000 if sum(bins) else None,
                                 overflowCount=bins[-1])
                        for key,bins in hist.items()})

class MeteredAPI:
    def __init__(self,api,metrics):
        self.api=api
        self.metrics=metrics
    def get(self,path):
        started=time.perf_counter_ns()
        self.metrics.increment("apiCalls")
        try:
            return self.api.get(path)
        except BaseException:
            self.metrics.increment("apiFailed")
            raise
        finally:
            self.metrics.observe("api",elapsed_ns(started))

def ledger_report(rows,limit):
    """The caller supplies at most limit+1 newest rows in descending seq order."""
    sample=rows[:limit]
    decisions=Counter()
    blocked=Counter()
    examined=eligible=recovered=successful_ci=0
    accepted=set()
    allocation_samples=0
    weighted_claims=priority_overrides=0
    for seq,at,value in sample:
        result=json.loads(value)
        status=result.get("status")
        decisions[status if status in STATUSES else "other"]+=1
        if status=="claimed" and result.get("recoveredExpired") is True:
            recovered+=1
        if status=="ci-observed" and result.get("ciVerified") is True:
            successful_ci+=1
        if status=="engineering-accepted" and result.get("closureVerified") is True:
            issue=result.get("issue")
            if type(issue) is int:
                accepted.add(issue)
        scheduling=result.get("scheduling")
        if status=="claimed" and isinstance(scheduling,dict):
            weighted_claims+=1
            if scheduling.get("differedFromStaticPriority") is True:
                priority_overrides+=1
        diagnostics=result.get("allocationDiagnostics")
        if isinstance(diagnostics,dict):
            allocation_samples+=1
            examined+=diagnostics["examined"]
            eligible+=diagnostics["eligible"]
            for key in BLOCK_REASONS:
                blocked[key]+=diagnostics["blocked"][key]
    return dict(scope="recent-engineering-ledger-events",sampleSize=len(sample),limit=limit,
                hasOlderEvents=len(rows)>limit,firstSeq=sample[-1][0] if sample else None,
                lastSeq=sample[0][0] if sample else None,
                firstAt=sample[-1][1] if sample else None,lastAt=sample[0][1] if sample else None,
                decisions=dict(decisions),expiredLeaseRecoveries=recovered,
                historicalSuccessfulCIReceipts=successful_ci,
                historicalAcceptedDistinctIssues=len(accepted),
                allocation=dict(samples=allocation_samples,examined=examined,eligible=eligible,
                                blocked={k:blocked[k] for k in BLOCK_REASONS}),
                scheduling=dict(weightedClaims=weighted_claims,priorityOverrides=priority_overrides),
                externalCI=None,verifiedClosures=None)
