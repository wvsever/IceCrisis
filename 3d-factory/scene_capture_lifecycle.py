"""Deterministic single-fish conditional translation review, not runtime capture."""
import math

from runtime_preview import canonical, sha
from scene_contacts import require
from scene_landmarks import FISH, BEAR, point
from scene_capture import translation, shifted, near
from scene_catch_motion import baseline_probe

METHOD="CONDITIONAL_TRANSLATION_LIFECYCLE_V1"
RELEASE_SAMPLES=tuple(f"{i:02d}-{clip}-{j:02d}" for i,clip in
                      ((4,"land"),(5,"swim"),(6,"climb")) for j in (1,2))
INSTANCE="scene-fish-0"

def check_release(sample):
    require(isinstance(sample,str) and sample in RELEASE_SAMPLES,
            "Release must name an explicit landing, swimming or climbing midpoint/end sample")

def lifecycle(report,motion,release_sample,report_digest,profile_digest):
    """Call only after exact report, profile and dense witnesses have been validated."""
    check_release(release_sample)
    scenario=sha(canonical({"method":METHOD,"head":report["head"],"sceneReportSHA256":report_digest,
                            "profileSHA256":profile_digest,"releaseSample":release_sample,
                            "instance":INSTANCE}))
    output={"method":METHOD,"scenarioSHA256":scenario,"fishInstance":INSTANCE,
            "releaseSample":release_sample,"status":"UNSUPPORTED_LEGACY_REPORT","events":[],
            "samples":[],"captureCount":0,"releaseCount":0,
            "repeatedEligibleSamplesSuppressed":0,"releasePositionResidualMetres":None,
            "releaseWithoutCorrectionJumpMetres":None,
            "maxRetainedAnchorResidualMetres":None,"captureApplied":False,
            "artisticAcceptance":False,"runtimeAcceptance":False,"releaseReady":False}
    if report["version"]<12:
        return output
    if report["landmarkMapping"] is None:
        output["status"]="UNSUPPORTED_NO_MAPPING"
        return output
    render=report["render"]
    frames=render["frames"]
    by_name={f["name"]:f for f in frames}
    samples=render["catchMotion"]["samples"]
    decisions=motion["samples"]
    require(len(samples)==len(decisions)==17,"Incomplete lifecycle eligibility")
    # Keep both sides of the equal-time clip boundaries. The order is
    # significant; a boundary is not elapsed motion.
    timeline=[]
    for s,d in zip(samples,decisions):
        require(d["sample"]==s["name"] and d["reviewTimeSeconds"]==s["reviewTimeSeconds"],
                "Lifecycle decision identity mismatch")
        timeline.append((s,by_name.get(s["baselineSample"]),d["status"]=="ELIGIBLE_REVIEW_SAMPLE"))
    for f in frames:
        if f["bearClip"] not in ("land","swim","climb"):
            continue
        timeline.append((dict(baseline_probe(f),name=f["name"],
                              reviewTimeSeconds=f["reviewTimeSeconds"]),f,False))
    require(len(timeline)==26 and sum(s["name"]==release_sample for s,_,_ in timeline)==1,
            "Incomplete lifecycle timeline")
    state="FREE"
    release_offset=None
    capture_id=None
    previous=None
    max_residual=0.
    asset=next(a for a in report["assets"] if a["id"]==FISH)
    output["fishRevision"]=asset["revision"]
    output["fishRuntimeSHA256"]=asset["runtime"][0]["sha256"]

    def event(kind,s,anchor,delta):
        identity={"scenarioSHA256":scenario,"kind":kind,"sample":s["name"],
                  "fishInstance":INSTANCE}
        row=dict(identity,eventId=sha(canonical(identity)),reviewTimeSeconds=s["reviewTimeSeconds"],
                 anchorMetres=anchor,translationMetres=delta)
        if kind=="RELEASE":
            row["captureEventId"]=capture_id
        output["events"].append(row)
        return row

    for s,baseline,eligible in timeline:
        mouth,free=point(s["mouthMetres"]),point(s["anchorMetres"])
        name=s["name"]
        before=state
        if eligible and state=="FREE":
            delta=translation(mouth,free)
            capture_id=event("CAPTURE",s,mouth,delta)["eventId"]
            output["captureCount"]+=1
            state="RETAINED"
        elif eligible and state!="FREE":
            output["repeatedEligibleSamplesSuppressed"]+=1

        # A retained fish follows the mouth even if its uncorrected authored
        # free trajectory would now fail eligibility. No re-capture is needed.
        retained_at_pose=state=="RETAINED"
        delta=translation(mouth,free) if retained_at_pose else (
            release_offset if state=="RELEASED" else [0.,0.,0.])
        anchor=shifted(free,delta)
        residual=math.dist(anchor,mouth) if retained_at_pose else None
        if retained_at_pose:
            require(near(anchor,mouth),"Conditional retained anchor residual exceeded")
            max_residual=max(max_residual,residual)
        comparison=None
        if retained_at_pose and baseline is not None and "captureReview" in baseline:
            control=baseline["captureReview"]
            require(near(delta,control["appliedTranslationMetres"]) and
                    near(anchor,control["attachedAnchorMetres"]),
                    "Conditional translation disagrees with prescribed control")
            comparison={"file":control["file"],"sha256":control["sha256"],
                        "anchorDifferenceMetres":math.dist(anchor,control["attachedAnchorMetres"])}
        if name==release_sample and state=="RETAINED":
            # Preserve the attached anchor at this very pose. After release,
            # retain this fixed offset on the authored free path; no ballistic
            # motion, collision response or velocity continuity is implied.
            release_offset=list(delta)
            detached=shifted(free,release_offset)
            output["releasePositionResidualMetres"]=math.dist(anchor,detached)
            output["releaseWithoutCorrectionJumpMetres"]=math.dist(anchor,free)
            event("RELEASE",s,detached,release_offset)
            output["releaseCount"]+=1
            state="RELEASED"
            anchor=detached

        row={"sample":name,"reviewTimeSeconds":s["reviewTimeSeconds"],
             "stateBefore":before,"stateAfter":state,"eligibleCatchSample":eligible,
             "freeAnchorMetres":free,"mouthMetres":mouth,
             "reviewAnchorMetres":anchor,"translationMetres":delta,
             "retainedAnchorResidualMetres":residual,
             "prescribedControlComparison":comparison,
             "translatedFishBoundsMetres":None,
             "previousSampleDisplacementMetres":None,"equalTimeBoundary":False}
        if baseline is not None:
            row["translatedFishBoundsMetres"]=[shifted(p,delta) for p in baseline["fishBounds"]]
            if comparison is not None:
                require(all(near(x,y) for x,y in zip(row["translatedFishBoundsMetres"],
                        baseline["captureReview"]["attachedFishBounds"])),
                        "Conditional translated bounds disagree with prescribed control")
        if previous is not None:
            require(row["reviewTimeSeconds"]>=previous["reviewTimeSeconds"],"Reordered lifecycle timeline")
            row["equalTimeBoundary"]=row["reviewTimeSeconds"]==previous["reviewTimeSeconds"]
            row["previousSampleDisplacementMetres"]=math.dist(anchor,previous["reviewAnchorMetres"])
        previous=row
        output["samples"].append(row)
    events=output["events"]
    require(output["captureCount"]==output["releaseCount"]<=1 and
            len({e["eventId"] for e in events})==len(events)==2*output["captureCount"],
            "Invalid conditional lifecycle event cardinality")
    if events:
        require([e["kind"] for e in events]==["CAPTURE","RELEASE"] and
                events[1]["captureEventId"]==events[0]["eventId"] and
                output["releasePositionResidualMetres"]<=1e-5,
                "Invalid conditional release identity or continuity")
        output["maxRetainedAnchorResidualMetres"]=max_residual
        output["status"]="CONDITIONAL_CAPTURE_AND_RELEASE_REVIEWED"
    else:
        output["status"]="NO_ELIGIBLE_SAMPLE_OBSERVED"
    return output
