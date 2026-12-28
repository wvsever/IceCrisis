"""Catch evidence regression tests, executed by the existing scene QA test entrypoint."""
import copy
import unittest

from runtime_preview import canonical, sha
from scene_catch import evaluate
from scene_landmarks import BEAR, FISH, PAWS, fixture_mapping, relative
from scene_capture import SAMPLES, translation
from scene_sequence import plan
from scene_render_profile import profile as render_profile
from scene_catch_motion import METHOD, dense_plan, baseline_probe, validate_dense, sweep

HEAD="a"*40

def fixture(mapped=True):
    ids=[BEAR,FISH,"ice-floe-a","ice-floe-b","iceberg","snow","ice","water","splash","foam","snow-particles"]
    assets=[{"id":k,"revision":"b"*64,"runtime":[{"sha256":"c"*64}]} for k in ids]
    mapping=fixture_mapping(assets) if mapped else None
    digest=sha(canonical(mapping))
    frames=[]
    for s in plan(3.8,3.,.6):
        d=.2 if s["name"]=="03-catch-01" else .4
        mouth=[0.,0.,0.]
        anchor=[d,0.,0.]
        bounds=[[0.,0.,0.],[1.,1.,1.]]
        f=dict(s,file=s["name"]+".png",bearBounds=bounds,fishBounds=bounds)
        if mapped:
            f["landmarkDiagnostics"]={"status":"SYNTHETIC_PROBES",
                "positionsMetres":{BEAR:{k:mouth for k in PAWS+("mouth",)},FISH:{"captureAnchor":anchor}},
                "pawFloeClearance":{k:{"ice-floe-a":None,"ice-floe-b":None} for k in PAWS},
                "mouthToFishSurface":{"sourceVertexMetres":mouth,
                                      "targetSurfaceMetres":[d/2,0.,0.],"distanceMetres":d/2},
                "captureAnchorRelation":relative(mouth,anchor)}
            if s["name"] in SAMPLES:
                f["captureReview"]={"status":"PRESCRIBED_TRANSLATION_ONLY",
                    "file":s["name"]+"-attached.png","sha256":"d"*64,"renderSeconds":.2,
                    "appliedTranslationMetres":translation(mouth,anchor),"attachedAnchorMetres":mouth,
                    "attachedFishBounds":[[-d,0.,0.],[1-d,1.,1.]],
                    "freeAnchorDistanceMetres":d,"attachmentResidualMetres":0.}
        else:
            f["landmarkDiagnostics"]={"status":"UNSUPPORTED_NO_MAPPING"}
        frames.append(f)
    report={"version":10,"head":HEAD,"synthetic":True,"artisticAcceptance":False,
        "runtimeAcceptance":False,"releaseReady":False,"assets":assets,"landmarkMapping":mapping,
        "landmarkMappingSHA256":digest,"render":{"synthetic":True,"artisticAcceptance":False,
        "runtimeAcceptance":False,"frames":frames,"restDimensionsMetres":{
            "ice-floe-a":[3.,1.,1.],"ice-floe-b":[3.,1.,1.],BEAR:[.6,1.,1.]}}}
    profile={"version":1,"landmarkMappingSHA256":digest,"maxAnchorDistanceMetres":.25,
             "maxMouthSurfaceDistanceMetres":.15}
    return report,profile

def review(r,p):
    raw=canonical(r)
    return evaluate(raw,HEAD,sha(raw),canonical(p))

class CatchTests(unittest.TestCase):
    def test_select_first_eligible(self):
        r,p=fixture()
        result=review(r,p)
        self.assertEqual(result["firstEligibleSample"],"03-catch-01")
        self.assertEqual([s["status"] for s in result["samples"]],
            ["INELIGIBLE","ELIGIBLE_REVIEW_SAMPLE","INELIGIBLE"])
        self.assertFalse(result["captureApplied"])
        self.assertFalse(result["runtimeAcceptance"])
        self.assertTrue(result["samples"][-1]["prescribedAlternativePresent"])
        self.assertEqual(result["samples"][-1]["failedCriteria"],
                         ["ANCHOR_DISTANCE","MOUTH_SURFACE_DISTANCE"])
        p["maxAnchorDistanceMetres"]=.4
        p["maxMouthSurfaceDistanceMetres"]=.2
        self.assertEqual(review(r,p)["firstEligibleSample"],"03-catch-00")

    def test_no_candidate_and_no_mapping(self):
        r,p=fixture()
        p["maxAnchorDistanceMetres"]=.01
        self.assertEqual(review(r,p)["status"],"NO_ELIGIBLE_SAMPLE_OBSERVED")
        self.assertIsNone(review(r,p)["firstEligibleSample"])
        r,p=fixture(False)
        result=review(r,p)
        self.assertEqual(result["status"],"UNSUPPORTED_NO_MAPPING")
        self.assertTrue(all(s["anchorDistanceMetres"] is None for s in result["samples"]))

    def test_surface_gate_independent(self):
        r,p=fixture()
        p["maxAnchorDistanceMetres"]=.5
        p["maxMouthSurfaceDistanceMetres"]=.05
        result=review(r,p)
        self.assertEqual(result["status"],"NO_ELIGIBLE_SAMPLE_OBSERVED")
        self.assertTrue(all(s["failedCriteria"]==["MOUTH_SURFACE_DISTANCE"] for s in result["samples"]))

    def test_exact_identity_and_tampering(self):
        r,p=fixture()
        raw=canonical(r)
        for head,digest in (("e"*40,sha(raw)),(HEAD,"e"*64)):
            with self.assertRaises(ValueError):
                evaluate(raw,head,digest,canonical(p))
        for k,v in (("landmarkMappingSHA256","e"*64),("maxAnchorDistanceMetres",-1),
                    ("maxAnchorDistanceMetres",True),("maxMouthSurfaceDistanceMetres",6.)):
            bad=dict(p,**{k:v})
            with self.assertRaises(ValueError):
                review(r,bad)
        bad=copy.deepcopy(r)
        bad["assets"][0]["revision"]="e"*64
        with self.assertRaises(ValueError):
            review(bad,p)
        bad=copy.deepcopy(r)
        bad["render"]["frames"][10]["landmarkDiagnostics"]["captureAnchorRelation"]["distanceMetres"]=0.
        with self.assertRaises(ValueError):
            review(bad,p)
        bad=copy.deepcopy(r)
        bad["render"]["frames"].pop(9)
        with self.assertRaises(ValueError):
            review(bad,p)
        bad=copy.deepcopy(r)
        bad["render"]["frames"][10]["captureReview"]["freeAnchorDistanceMetres"]=0.
        with self.assertRaises(ValueError):
            review(bad,p)
        bad=copy.deepcopy(r)
        bad["version"]=99
        with self.assertRaises(ValueError):
            review(bad,p)
        with self.assertRaises(ValueError):
            evaluate(raw,HEAD,sha(raw),b'{"version":1,"version":1}')

    def test_v11_v12_dense_motion(self):
        r,p=fixture()
        r["version"]=11
        r["renderProfile"]=r["render"]["renderProfile"]=render_profile("synthetic",True)
        self.assertEqual(review(r,p)["denseMotion"]["status"],"UNSUPPORTED_LEGACY_REPORT")
        bad=copy.deepcopy(r)
        bad["render"]["renderProfile"]["width"]=999
        with self.assertRaises(ValueError):
            review(bad,p)
        r["version"]=12
        frames=r["render"]["frames"]
        by_name={f["name"]:f for f in frames}
        dense=[]
        for s in dense_plan(frames):
            f=by_name[s["baselineSample"] or "03-catch-00"]
            probe=copy.deepcopy(baseline_probe(f))
            if s["name"]=="catch-probe-03":
                mouth=probe["mouthMetres"]
                probe["anchorMetres"]=[.1,0.,0.]
                probe["anchorRelation"]=relative(mouth,probe["anchorMetres"])
                probe["mouthToFishSurface"]={"sourceVertexMetres":mouth,
                    "targetSurfaceMetres":[.05,0.,0.],"distanceMetres":.05}
            dense.append(dict(s,**probe))
        r["render"]["catchMotion"]={"method":METHOD,"status":"EVALUATED_POSE_SAMPLES",
                                   "samples":dense,"elapsedSeconds":.2}
        result=review(r,p)
        self.assertEqual(result["firstEligibleSample"],"03-catch-01")
        motion=result["denseMotion"]
        self.assertEqual(motion["firstEligibleSample"],"catch-probe-03")
        self.assertEqual(len(motion["samples"]),17)
        self.assertEqual(len(motion["anchorSegments"]),16)
        self.assertTrue(all(x["surfaceContact"]=="NOT_EVALUATED_BETWEEN_SAMPLES" for x in motion["anchorSegments"]))
        for key,value in (("reviewTimeSeconds",3.01),("anchorMetres",[9.,0.,0.])):
            bad=copy.deepcopy(r)
            bad["render"]["catchMotion"]["samples"][3][key]=value
            with self.assertRaises(ValueError):
                review(bad,p)
        bad=copy.deepcopy(r)
        bad["render"]["catchMotion"]["samples"].pop()
        with self.assertRaises(ValueError):
            review(bad,p)
        bad=copy.deepcopy(r)
        s=bad["render"]["catchMotion"]["samples"][0]
        s["anchorMetres"]=[.1,0.,0.]
        s["anchorRelation"]=relative(s["mouthMetres"],s["anchorMetres"])
        with self.assertRaises(ValueError):
            review(bad,p)
        unmapped,up=fixture(False)
        unmapped["version"]=12
        unmapped["renderProfile"]=unmapped["render"]["renderProfile"]=render_profile("synthetic",True)
        unmapped["render"]["catchMotion"]={"method":METHOD,"status":"UNSUPPORTED_NO_MAPPING",
                                          "samples":[],"elapsedSeconds":0.}
        self.assertEqual(review(unmapped,up)["denseMotion"]["status"],"UNSUPPORTED_NO_MAPPING")

    def test_linear_anchor_sweep(self):
        crossing=sweep([-1.,0.,0.],[1.,0.,0.],.1)
        self.assertEqual(crossing["closestParameter"],.5)
        self.assertEqual(crossing["minimumAnchorDistanceMetres"],0.)
        self.assertTrue(crossing["anchorThresholdReached"])
        self.assertFalse(sweep([-1.,.2,0.],[1.,.2,0.],.1)["anchorThresholdReached"])
        self.assertEqual(sweep([1.,0.,0.],[2.,0.,0.],.1)["closestParameter"],0.)
        self.assertEqual(sweep([1.,0.,0.],[1.,0.,0.],1.)["closestParameter"],0.)

if __name__=="__main__":
    unittest.main()
