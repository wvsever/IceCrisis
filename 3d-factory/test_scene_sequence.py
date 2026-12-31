import copy
import unittest
import struct
from scene_render_profile import profile, validate_profile, validate_png_header
from scene_water import triangle_water, triangle_indices, measure_water, validate_water, water_events
from scene_visibility import ASSETS, probe_indices, in_frustum, validate_visibility
from scene_blend import blend_weight, blend_plan, validate_blends, METHOD, render_timeout_seconds
from scene_capture import SAMPLES as CAPTURE_SAMPLES, scheduled, translation, validate_capture
from scene_landmarks import (BEAR, FISH, PAWS, fixture_mapping, validate_mapping, validate_evidence, relative)
from scene_contacts import sample_indices, validate_contacts, MAX_SAMPLES
from scene_sequence import (plan, relation, transition, validate_schedule, STAGES,
                            vertex_transition, validate_boundaries)

class SequenceTests(unittest.TestCase):
    def test_render_profiles(self):
        for name, synthetic, width, height, samples in (("synthetic", True, 320, 240, 4),
                ("pr-regression", False, 640, 360, 12), ("full-review", False, 960, 540, 12)):
            p = profile(name, synthetic)
            self.assertEqual((p["width"], p["height"], p["samples"]), (width, height, samples))
            validate_profile(p, p)
            validate_png_header(struct.pack(">II5B", width, height, 8, 2, 0, 0, 0), p)
            with self.assertRaises(ValueError):
                validate_png_header(struct.pack(">II5B", width + 1, height, 8, 2, 0, 0, 0), p)
            with self.assertRaises(ValueError):
                validate_profile(dict(p, samples=1), p)
        for name, synthetic in (("synthetic", False), ("pr-regression", True), ("unknown", False)):
            with self.assertRaises(ValueError):
                profile(name, synthetic)

    def test_schedule(self):
        rows=plan(4,3,.6)
        self.assertEqual(len(rows),21)
        self.assertEqual(tuple(rows[i]["bearClip"] for i in range(0,21,3)),STAGES)
        for i in range(2,20,3):
            for k in ("reviewTimeSeconds","bearPlacement","fishPlacement"):
                self.assertEqual(rows[i][k],rows[i+1][k])
        frames=[dict(row,file=row["name"]+".png",bearBounds=[[0,0,0],[1,1,1]],
                     fishBounds=[[0,0,0],[1,1,1]]) for row in rows]
        validate_schedule(frames,rows)
        broken=copy.deepcopy(frames)
        broken[0]["bearPhase"]=.123
        for wrong in (frames[:-1],list(reversed(frames)),broken):
            with self.assertRaises(ValueError):
                validate_schedule(wrong,rows)
        with self.assertRaises(ValueError):
            plan(0,3,.6)

    def test_geometry(self):
        a=[[0,0,0],[1,1,1]]
        self.assertEqual(relation(a,[[1,0,0],[2,1,1]])["aabbDistanceMetres"],0)
        self.assertEqual(relation(a,[[1,0,0],[2,1,1]])["aabbIntersectionCubicMetres"],0)
        self.assertEqual(relation(a,[[.5,.5,.5],[1.5,1.5,1.5]])["aabbIntersectionCubicMetres"],.125)
        self.assertEqual(relation(a,[[4,5,0],[5,6,1]])["aabbDistanceMetres"],5)
        self.assertEqual(transition(a,[[1,0,0],[2,1,1]]),1)
        for wrong in ([[1,0,0],[0,1,1]],[[float("nan"),0,0],[1,1,1]]):
            with self.assertRaises(ValueError):
                relation(a,wrong)
    def test_equal_aabb_different_pose(self):
        # Fixed extrema, moving interior vertex: AABB alone misses this defect.
        before=[0,0,0,1,1,1,.25,.5,.5]
        after=[0,0,0,1,1,1,.75,.5,.5]
        self.assertEqual(transition([[0,0,0],[1,1,1]],[[0,0,0],[1,1,1]]),0)
        self.assertEqual(vertex_transition(before,before)["maxDisplacementMetres"],0)
        metrics=vertex_transition(before,after)
        self.assertEqual(metrics["vertexCount"],3)
        self.assertEqual(metrics["maxDisplacementMetres"],.5)
        self.assertAlmostEqual(metrics["rmsDisplacementMetres"],.5/(3**.5))
        for bad in ([],[0,0,0],[0]*8+[float("nan")]):
            with self.assertRaises(ValueError):
                vertex_transition(before,bad)

    def test_boundary_validation(self):
        frames=[dict(row,bearBounds=[[0,0,0],[1,1,1]],fishBounds=[[0,0,0],[1,1,1]])
                for row in plan(4,3,.6)]
        evidence=[]
        for a,b in zip(frames,frames[1:]):
            if a["reviewTimeSeconds"]==b["reviewTimeSeconds"]:
                row={"from":a["name"],"to":b["name"],"reviewTimeSeconds":b["reviewTimeSeconds"]}
                for model in ("bear","fish"):
                    row[model+"MaxAABBEndpointDeltaMetres"]=0
                    row[model+"VertexDisplacement"]=vertex_transition([0,0,0],[0,0,0])
                evidence.append(row)
        validate_boundaries(frames,evidence)
        for key,value in (("from","wrong"),("bearMaxAABBEndpointDeltaMetres",1),
                          ("bearVertexDisplacement",{"vertexCount":1,"maxDisplacementMetres":1,
                                                    "rmsDisplacementMetres":0})):
            broken=copy.deepcopy(evidence)
            broken[0][key]=value
            with self.assertRaises(ValueError):
                validate_boundaries(frames,broken)
        with self.assertRaises(ValueError):
            validate_boundaries(frames,list(reversed(evidence)))

    def test_surface_evidence(self):
        self.assertEqual(sample_indices(3),[0,1,2])
        indices=sample_indices(1000000)
        self.assertEqual(len(indices),MAX_SAMPLES)
        self.assertEqual(len(set(indices)),MAX_SAMPLES)
        for invalid in (0,1000001,True):
            with self.assertRaises(ValueError):
                sample_indices(invalid)
        nearest={"sampleCount":3,"nearest":{"sourceVertexMetres":[0,0,.5],
                   "targetSurfaceMetres":[0,0,0],"distanceMetres":.5}}
        hit={"sourceVertexMetres":[0,0,-.2],"targetSurfaceMetres":[0,0,0],
             "verticalClearanceMetres":-.2}
        support={"sampleCount":3,"hitCount":1,"minimum":hit,"maximum":hit}
        empty={"sampleCount":3,"hitCount":0,"minimum":None,"maximum":None}
        row={"bearToFish":nearest,"fishToBear":copy.deepcopy(nearest),
             "bearFloeSupport":{"ice-floe-a":support,"ice-floe-b":empty},"elapsedSeconds":.1}
        validate_contacts(row)
        broken=copy.deepcopy(row)
        broken["bearToFish"]["nearest"]["distanceMetres"]=0
        with self.assertRaises(ValueError):
            validate_contacts(broken)
        broken=copy.deepcopy(row)
        broken["bearFloeSupport"]["ice-floe-b"]["hitCount"]=1
        with self.assertRaises((ValueError,TypeError)):
            validate_contacts(broken)
        broken=copy.deepcopy(row)
        broken["bearFloeSupport"]["ice-floe-a"]["minimum"]["targetSurfaceMetres"][0]=1
        with self.assertRaises(ValueError):
            validate_contacts(broken)

    def test_revision_bound_landmark_evidence(self):
        assets=[{"id":k,"revision":"a"*64,"runtime":[{"sha256":"b"*64}]} for k in (BEAR,FISH)]
        mapping=fixture_mapping(assets)
        validate_mapping(mapping,assets)
        validate_mapping(None,assets)
        for key in ("revision","runtimeSHA256"):
            broken=copy.deepcopy(mapping)
            broken[BEAR][key]="c"*64
            with self.assertRaises(ValueError):
                validate_mapping(broken,assets)
        broken=copy.deepcopy(mapping)
        del broken[BEAR]["points"]["mouth"]
        with self.assertRaises(ValueError):
            validate_mapping(broken,assets)
        broken=copy.deepcopy(mapping)
        broken[BEAR]["points"]["mouth"]["offsetMetres"]=[0.,0.,float("nan")]
        with self.assertRaises(ValueError):
            validate_mapping(broken,assets)
        positions={BEAR:{k:[0.,0.,0.] for k in PAWS+("mouth",)},
                   FISH:{"captureAnchor":[0.,0.,1.]}}
        row={"status":"SYNTHETIC_PROBES","positionsMetres":positions,
             "pawFloeClearance":{k:{"ice-floe-a":None,"ice-floe-b":None} for k in PAWS},
             "mouthToFishSurface":{"sourceVertexMetres":[0.,0.,0.],
                                   "targetSurfaceMetres":[0.,0.,.5],"distanceMetres":.5},
             "captureAnchorRelation":relative([0.,0.,0.],[0.,0.,1.])}
        validate_evidence(row,mapping,True)
        validate_evidence({"status":"UNSUPPORTED_NO_MAPPING"},None,False)
        for key in ("status","captureAnchorRelation","mouthToFishSurface"):
            broken=copy.deepcopy(row)
            broken[key]=("REVIEWER_MAPPED_UNVERIFIED" if key=="status" else
                         relative([0.,0.,0.],[0.,0.,2.]) if key=="captureAnchorRelation" else
                         dict(row[key],sourceVertexMetres=[0.,0.,.1]))
            with self.assertRaises(ValueError):
                validate_evidence(broken,mapping,True)
        with self.assertRaises(ValueError):
            validate_evidence(row,None,False)

    def test_prescribed_capture(self):
        rows=plan(4,3,.6)
        self.assertEqual(tuple(r["name"] for r in rows if scheduled(r,True)),CAPTURE_SAMPLES)
        self.assertFalse(any(scheduled(r,False) for r in rows))
        mouth=[1.,2.,3.]
        anchor=[4.,2.,3.]
        self.assertEqual(translation(mouth,anchor),[-3.,0.,0.])
        row={"name":CAPTURE_SAMPLES[0],"fishBounds":[[3.,1.,2.],[5.,3.,4.]],
             "landmarkDiagnostics":{"positionsMetres":{BEAR:{"mouth":mouth},FISH:{"captureAnchor":anchor}}}}
        with self.assertRaises(ValueError):
            validate_capture(row,True)
        validate_capture(row,False)
        row["captureReview"]={"status":"PRESCRIBED_TRANSLATION_ONLY","file":row["name"]+"-attached.png",
            "sha256":"a"*64,"renderSeconds":.2,"appliedTranslationMetres":[-3.,0.,0.],
            "attachedAnchorMetres":mouth,"attachedFishBounds":[[0.,1.,2.],[2.,3.,4.]],
            "freeAnchorDistanceMetres":3.,"attachmentResidualMetres":0.}
        validate_capture(row,True)
        for key,value in (("attachedAnchorMetres",[1.,2.,3.1]),
                          ("appliedTranslationMetres",[-2.,0.,0.]),
                          ("attachedFishBounds",[[0.,1.,2.],[3.,3.,4.]]),
                          ("freeAnchorDistanceMetres",0.),
                          ("attachmentResidualMetres",.1),
                          ("file","other.png")):
            broken=copy.deepcopy(row)
            broken["captureReview"][key]=value
            with self.assertRaises(ValueError):
                validate_capture(broken,True)
        with self.assertRaises(ValueError):
            validate_capture(row,False)
        wrong=copy.deepcopy(row)
        wrong["name"]="00-crouch-00"
        with self.assertRaises(ValueError):
            validate_capture(wrong,True)

    def test_render_budget(self):
        self.assertEqual(render_timeout_seconds(True,False),420)
        self.assertEqual(render_timeout_seconds(True,True),420)
        self.assertEqual(render_timeout_seconds(False,False),690)
        self.assertEqual(render_timeout_seconds(False,True),765)
        for args in ((1,False),(False,1),(False,None)):
            with self.assertRaises(ValueError):
                render_timeout_seconds(*args)

    def test_blend_review(self):
        frames=plan(4,3,.6)
        samples=blend_plan(frames)
        self.assertEqual(len(samples),18)
        self.assertEqual([blend_weight(t) for t in (0,.25,.5,.75,1)],
                         [0,.15625,.5,.84375,1])
        self.assertEqual(samples[0]["bearClips"],["crouch","launch"])
        self.assertEqual(samples[-1]["bearClips"],["swim","climb"])
        self.assertEqual(samples[1]["outgoingPhase"],.875)
        self.assertEqual(samples[1]["incomingPhase"],.125)
        for t in (-1,2,float("nan")):
            with self.assertRaises(ValueError):
                blend_weight(t)
        metrics={"transformCount":3,"shapeCount":0,"maxSourceRotationRadians":.2,
                 "maxAppliedMatrixResidual":0.,"maxAppliedShapeResidual":0.}
        rows=[dict(s,file=s["name"]+".png",method=METHOD,blendSeconds=.1,renderSeconds=.2,
                   bearBounds=[[0,0,0],[1,1,1]],fishBounds=[[0,0,0],[1,1,1]],
                   bearBlend=copy.deepcopy(metrics),fishBlend=copy.deepcopy(metrics)) for s in samples]
        validate_blends(rows,frames)
        for key,value in (("weight",.9),("file","wrong.png"),("blendSeconds",-1)):
            broken=copy.deepcopy(rows)
            broken[0][key]=value
            with self.assertRaises(ValueError):
                validate_blends(broken,frames)
        broken=copy.deepcopy(rows)
        broken[0]["bearBlend"]["maxAppliedMatrixResidual"]=.1
        with self.assertRaises(ValueError):
            validate_blends(broken,frames)
        with self.assertRaises(ValueError):
            validate_blends(rows[:-1],frames)

    def test_visibility_partition_and_witness(self):
        self.assertEqual(probe_indices(3),[0,1,2])
        self.assertEqual(len(set(probe_indices(2048))),256)
        self.assertTrue(in_frustum([.5,.5,2.],.1,10.))
        for p in ([1.1,.5,2.],[.5,.5,.05],[.5,.5,11.]):
            self.assertFalse(in_frustum(p,.1,10.))
        clear={"probeCount":3,"outsideFrustum":1,"unobstructed":2,
               "blockedBy":{k:0 for k in ASSETS},"firstBlockedWitness":None}
        blocked=copy.deepcopy(clear)
        blocked["unobstructed"]=1
        blocked["blockedBy"]["iceberg"]=1
        blocked["firstBlockedWitness"]={"asset":"iceberg","targetMetres":[0.,0.,2.],
            "targetNDC":[.5,.5,2.],"blockerMetres":[0.,0.,1.],
            "targetDistanceMetres":2.,"blockerDistanceMetres":1.}
        row={"method":"SAMPLED_OPAQUE_GEOMETRY_RAYS","cameraMetres":[0.,0.,0.],
             "clipMetres":[.1,10.],"actors":{BEAR:blocked,FISH:clear},"elapsedSeconds":.2}
        validate_visibility(row,{BEAR:3,FISH:3},camera=[0.,0.,0.])
        for key,value in (("blockerDistanceMetres",3.),("blockerMetres",[1.,0.,1.]),
                          ("asset","water"),("targetNDC",[2.,.5,2.])):
            bad=copy.deepcopy(row)
            bad["actors"][BEAR]["firstBlockedWitness"][key]=value
            with self.assertRaises(ValueError):
                validate_visibility(bad)
        bad=copy.deepcopy(row)
        bad["actors"][BEAR]["unobstructed"]=2
        with self.assertRaises(ValueError):
            validate_visibility(bad)
        with self.assertRaises(ValueError):
            validate_visibility(row,{BEAR:4,FISH:3})
        with self.assertRaises(ValueError):
            validate_visibility(row,camera=[1.,0.,0.])

    def test_water_triangle_clipping(self):
        import math
        vertices=[(0.,0.,-1.),(2.,0.,-1.),(0.,0.,1.)]
        total,wet,cut=triangle_water(*vertices)
        self.assertAlmostEqual(total,2.)
        self.assertAlmostEqual(wet,1.5)
        self.assertAlmostEqual(math.dist(*cut),1.)
        self.assertEqual(triangle_water((0.,0.,0.),(1.,0.,0.),(0.,1.,0.)),(.5,0.,None))
        dry=[(x,y,z+2) for x,y,z in vertices]
        wet_all=[(x,y,z-2) for x,y,z in vertices]
        self.assertEqual(triangle_water(*dry),(2.,0.,None))
        self.assertEqual(triangle_water(*wet_all),(2.,2.,None))
        self.assertEqual(len(set(triangle_indices(500000))),4096)
        mixed=measure_water(vertices,[(0,1,2)])
        self.assertEqual(mixed["state"],"PARTLY_SUBMERGED")
        self.assertAlmostEqual(mixed["sampledSubmergedAreaFraction"],.75)
        row={BEAR:mixed,FISH:copy.deepcopy(mixed)}
        bb={"bearBounds":[[0.,0.,-1.],[2.,0.,1.]],"fishBounds":[[0.,0.,-1.],[2.,0.,1.]]}
        validate_water(row,bb)
        for key,value in (("state","ABOVE"),("sampledSubmergedAreaFraction",.2),
                          ("sampledTriangleCount",2),("firstCrossingSegmentMetres",[[0.,0.,1.],[1.,0.,0.]])):
            bad=copy.deepcopy(row)
            bad[BEAR][key]=value
            with self.assertRaises(ValueError):
                validate_water(bad,bb)
        above=measure_water(dry,[(0,1,2)])
        submerged=measure_water(wet_all,[(0,1,2)])
        self.assertEqual(above["state"],"ABOVE")
        self.assertEqual(submerged["state"],"SUBMERGED")
        frames=[{"name":"a","reviewTimeSeconds":5.5,"waterDiagnostics":{BEAR:above,FISH:above}},
                {"name":"b","reviewTimeSeconds":6.,"waterDiagnostics":{BEAR:mixed,FISH:above}},
                {"name":"c","reviewTimeSeconds":6.,"waterDiagnostics":{BEAR:above,FISH:above}},
                {"name":"d","reviewTimeSeconds":6.5,"waterDiagnostics":{BEAR:submerged,FISH:above}},
                {"name":"e","reviewTimeSeconds":7.,"waterDiagnostics":{BEAR:above,FISH:above}}]
        events=water_events(frames)
        self.assertEqual([e["kind"] for e in events["events"]],
                         ["ENTRY_OBSERVED","BOUNDARY_STATE_CHANGE","ENTRY_OBSERVED","EXIT_OBSERVED"])
        self.assertTrue(events["scheduledSplashWithinObservedBearEntryInterval"])

if __name__=="__main__":
    unittest.main()
