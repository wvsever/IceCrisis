#!/usr/bin/env python3
"""Evaluate sampled catch candidates from an exact, previously generated scene report."""
import argparse
import math
import sys
from pathlib import Path

from runtime_preview import canonical, parse, sha, SHA, HEX
from scene_contacts import number, require
from scene_landmarks import BEAR, FISH, validate_mapping, validate_evidence
from scene_capture import validate_capture
from scene_sequence import plan, validate_schedule
from scene_render_profile import profile as render_profile, validate_profile
from scene_catch_motion import validate_dense, motion_review
from scene_capture_lifecycle import check_release, lifecycle

MAX_REPORT_BYTES=16*1024*1024
MAX_PROFILE_BYTES=65536
MAX_REVIEW_DISTANCE_METRES=5.
METHOD="SAMPLED_LANDMARK_AND_SURFACE_DISTANCE_V1"

def read_bounded(path,limit):
    with path.open("rb") as f:
        data=f.read(limit+1)
    require(0<len(data)<=limit,"Invalid catch input size")
    return data

def evaluate(report_bytes, expected_head, expected_digest, profile_bytes, *, release_sample=None):
    if release_sample is not None:
        check_release(release_sample)
    require(len(report_bytes)<=MAX_REPORT_BYTES and len(profile_bytes)<=MAX_PROFILE_BYTES,
            "Catch input byte budget exceeded")
    require(isinstance(expected_head,str) and SHA.fullmatch(expected_head) and
            isinstance(expected_digest,str) and HEX.fullmatch(expected_digest),
            "Invalid expected report identity")
    require(sha(report_bytes)==expected_digest,"Scene report digest mismatch")
    report=parse(report_bytes)
    profile=parse(profile_bytes)
    require(type(report.get("version")) is int and report["version"] in (10,11,12) and
            report["head"]==expected_head,"Unsupported scene report version or head")
    require(type(report["synthetic"]) is bool and report["artisticAcceptance"] is False and
            report["runtimeAcceptance"] is False and report["releaseReady"] is False,
            "Invalid scene review status")
    render=report["render"]
    require(render["synthetic"] is report["synthetic"] and render["artisticAcceptance"] is False and
            render["runtimeAcceptance"] is False,"Invalid worker review identity")
    if report["version"]>=11:
        expected_profile=render_profile(report["renderProfile"]["name"],report["synthetic"])
        validate_profile(report["renderProfile"],expected_profile)
        validate_profile(render["renderProfile"],expected_profile)
    require(isinstance(profile,dict) and set(profile)=={"version","landmarkMappingSHA256",
            "maxAnchorDistanceMetres","maxMouthSurfaceDistanceMetres"} and
            type(profile["version"]) is int and profile["version"]==1,"Invalid catch profile")
    for k in ("maxAnchorDistanceMetres","maxMouthSurfaceDistanceMetres"):
        require(number(profile[k]) and 0<=profile[k]<=MAX_REVIEW_DISTANCE_METRES,
                "Invalid explicit review distance: "+k)
    mapping=report["landmarkMapping"]
    mapping_digest=sha(canonical(mapping))
    require(mapping_digest==report["landmarkMappingSHA256"]==profile["landmarkMappingSHA256"],
            "Catch profile does not bind exact landmark mapping")
    assets=report["assets"]
    require(isinstance(assets,list) and len(assets)==11 and len({a["id"] for a in assets})==11,
            "Incomplete or duplicate scene assets")
    for actor in (BEAR,FISH):
        a=next((x for x in assets if x["id"]==actor),None)
        require(a is not None and HEX.fullmatch(a["revision"]) and len(a["runtime"])==1 and
                HEX.fullmatch(a["runtime"][0]["sha256"]),"Invalid actor revision identity")
    validate_mapping(mapping,assets)
    dims=render["restDimensionsMetres"]
    expected=plan(dims["ice-floe-a"][0]/2+dims["ice-floe-b"][0]/2+.8,
                  dims["ice-floe-b"][0],dims[BEAR][0])
    frames=render["frames"]
    validate_schedule(frames,expected)
    results=[]
    for frame in frames:
        landmarks=frame["landmarkDiagnostics"]
        validate_evidence(landmarks,mapping,report["synthetic"])
        validate_capture(frame,mapping is not None)
        if frame["bearClip"]!="catch":
            continue
        row={"sample":frame["name"],"reviewTimeSeconds":frame["reviewTimeSeconds"],
             "anchorDistanceMetres":None,"mouthSurfaceDistanceMetres":None,
             "prescribedAlternativePresent":"captureReview" in frame}
        if mapping is None:
            row.update(status="UNSUPPORTED_NO_MAPPING",failedCriteria=[])
        else:
            anchor=landmarks["captureAnchorRelation"]["distanceMetres"]
            surface=landmarks["mouthToFishSurface"]["distanceMetres"]
            failed=[]
            if anchor>profile["maxAnchorDistanceMetres"]:
                failed.append("ANCHOR_DISTANCE")
            if surface>profile["maxMouthSurfaceDistanceMetres"]:
                failed.append("MOUTH_SURFACE_DISTANCE")
            row.update(anchorDistanceMetres=anchor,mouthSurfaceDistanceMetres=surface,
                       status="INELIGIBLE" if failed else "ELIGIBLE_REVIEW_SAMPLE",
                       failedCriteria=failed)
        results.append(row)
    require(len(results)==3,"Incomplete catch sample inventory")
    first=next((row for row in results if row["status"]=="ELIGIBLE_REVIEW_SAMPLE"),None)
    motion={"status":"UNSUPPORTED_LEGACY_REPORT","samples":[],"anchorSegments":[],
            "firstEligibleSample":None}
    if report["version"]==12:
        validate_dense(render["catchMotion"],frames,mapping is not None)
        motion=motion_review(render["catchMotion"],profile)
    result={"version":2,"method":METHOD,"denseMotion":motion,"sceneHead":expected_head,
            "sceneReportSHA256":expected_digest,"profileSHA256":sha(profile_bytes),
            "profile":profile,"synthetic":report["synthetic"],
            "status":"UNSUPPORTED_NO_MAPPING" if mapping is None else
                     "ELIGIBLE_SAMPLE_OBSERVED" if first else "NO_ELIGIBLE_SAMPLE_OBSERVED",
            "firstEligibleSample":first["sample"] if first else None,
            "samples":results,"captureApplied":False,"artisticAcceptance":False,
            "runtimeAcceptance":False,"releaseReady":False,
            "limitations":["Explicit unverified review thresholds, not a gameplay policy",
                "Baseline decisions use three poses; v12 separately evaluates 17 poses and linear anchor-only segments",
                "No between-sample surface contact is established by the linear anchor approximation",
                "No mouth orientation, bite volume, collision response, or capture ownership",
                "Prescribed attachment alternatives are controls, not evidence of eligibility",
                "Report digest must be obtained independently; no producer or reviewer authentication"]}
    if release_sample is not None:
        result["version"]=3
        result["captureLifecycle"]=lifecycle(report,motion,release_sample,expected_digest,sha(profile_bytes))
        result["limitations"].extend([
            "Conditional lifecycle is a single-fish translation-only analytical review, not an applied capture",
            "Release is an explicit review sample; constant post-release offset preserves position at that pose only",
            "No orientation, velocity, collision, scoring, authenticated event delivery or multi-fish ownership"])
    return result

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report",type=Path,required=True)
    parser.add_argument("--report-sha256",required=True)
    parser.add_argument("--head",required=True)
    parser.add_argument("--profile",type=Path,required=True)
    parser.add_argument("--release-sample",help="Optional explicit post-catch baseline release sample for conditional lifecycle review")
    args=parser.parse_args()
    result=evaluate(read_bounded(args.report,MAX_REPORT_BYTES),args.head,args.report_sha256,
                    read_bounded(args.profile,MAX_PROFILE_BYTES),release_sample=args.release_sample)
    sys.stdout.buffer.write(canonical(result))

if __name__=="__main__":
    main()
