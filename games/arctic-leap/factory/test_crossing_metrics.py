import unittest
from crossing_metrics import diagnose, new_budget, proper_crossing, coplanar_overlap
from anatomical_regions import parse_anatomy, vertex_region, triangle_region
from containment_boundary import separation, concave_fixture_geometry

A = ((-1.,-1.,0.), (1.,-1.,0.), (0.,1.,0.))
B = ((0.,-.5,-1.), (0.,-.5,1.), (0.,.5,0.))

def tri(name, index, pts, ids=(0,1,2)):
    return name, index, ids, pts

class CrossingTests(unittest.TestCase):
    def test_known_transverse_length(self):
        self.assertAlmostEqual(proper_crossing(A,B,1e-8),1.0)
        self.assertAlmostEqual(proper_crossing(B,A,1e-8),1.0)
        result = diagnose([tri("body",0,A),tri("paw",0,B)],new_budget(),2)
        self.assertEqual(result["crossingPairs"],1)
        self.assertEqual(result["differentObjectPairs"],1)
        self.assertEqual(len(result["witnesses"]),1)

    def test_same_mesh_nonadjacent_and_adjacent(self):
        result = diagnose([tri("body",0,A),tri("body",1,B,(3,4,5))],new_budget(),2)
        self.assertEqual(result["sameObjectPairs"],1)
        result = diagnose([tri("body",0,A),tri("body",1,B,(0,3,4))],new_budget(),2)
        self.assertEqual(result["crossingPairs"],0)
        self.assertEqual(result["adjacentPairsExcluded"],1)

    def test_separated_coplanar_touching(self):
        for other in (tuple((x+3,y,z) for x,y,z in B), A,
                      ((0.,-.5,0.),(0.,-.5,1.),(0.,.5,1.))):
            self.assertEqual(proper_crossing(A,other,1e-8),0)
            self.assertEqual(diagnose([tri("a",0,A),tri("b",0,other)],new_budget(),2)["crossingPairs"],0)

    def test_overlapping_aabb_not_crossing(self):
        a=((0.,0.,0.),(2.,0.,0.),(0.,2.,0.))
        b=((1.5,1.5,-1.),(1.5,1.5,1.),(2.,2.,0.))
        result=diagnose([tri("a",0,a),tri("b",0,b)],new_budget(),2)
        self.assertEqual(result["narrowPhasePairs"],1)
        self.assertEqual(result["crossingPairs"],0)

    def test_budget_and_degenerate(self):
        budget={"trianglesRemaining":1,"sweepStepsRemaining":10}
        self.assertEqual(diagnose([tri("a",0,A),tri("b",0,B)],budget,2)["status"],
                         "unmeasured-triangle-budget")
        budget={"trianglesRemaining":10,"sweepStepsRemaining":1}
        result=diagnose([tri("a",0,A),tri("b",0,B),tri("c",0,B)],budget,2)
        self.assertEqual(result["status"],"partial-sweep-budget")
        self.assertEqual(result["sweepSteps"],1)
        self.assertEqual(budget["sweepStepsRemaining"],0)
        result=diagnose([tri("a",0,((0.,0.,0.),)*3)],new_budget(),2)
        self.assertEqual(result["degenerateTrianglesExcluded"],1)
        self.assertEqual(result["status"],"unmeasured-no-nondegenerate-triangles")

    def test_order_and_witness_cap(self):
        items=[tri(str(i),0,A if i%2 else B) for i in range(10)]
        x=diagnose(items,new_budget(),2)
        y=diagnose(list(reversed(items)),new_budget(),2)
        self.assertEqual(x["crossingPairs"],25)
        self.assertEqual(x["witnesses"],y["witnesses"])
        self.assertEqual(len(x["witnesses"]),12)

    def test_coplanar_area_not_boundary_contact(self):
        a=((0.,0.,0.),(2.,0.,0.),(0.,2.,0.))
        b=((0.,0.,0.),(1.,0.,0.),(0.,1.,0.))
        edge=((0.,0.,0.),(2.,0.,0.),(0.,-2.,0.))
        self.assertAlmostEqual(coplanar_overlap(a,b,1e-8),.5)
        self.assertAlmostEqual(coplanar_overlap(a,b[::-1],1e-8),.5)
        self.assertEqual(coplanar_overlap(a,edge,1e-8),0)
        self.assertEqual(coplanar_overlap(a,tuple((x,y,z+.01) for x,y,z in b),1e-8),0)
        result=diagnose([tri("a",0,a),tri("b",0,b)],new_budget(),2)
        self.assertEqual(result["crossingPairs"],0)
        self.assertEqual(result["coplanarDifferentObjectPairs"],1)
        self.assertAlmostEqual(result["coplanarWitnesses"][0]["overlapSquareMetres"],.5)
        # Oblique plane: surface area is not the projected area.
        tilted=lambda t:tuple((x,y,x) for x,y,z in t)
        self.assertAlmostEqual(coplanar_overlap(tilted(a),tilted(b),1e-8),.5*2**.5)

    def test_sampled_solid_occupancy_and_open_shell(self):
        vertices=((0.,0.,0.),(4.,0.,0.),(0.,4.,0.),(0.,0.,4.))
        ids=((0,2,1),(0,1,3),(1,2,3),(2,0,3))
        shell=[tri("shell",i,tuple(vertices[j] for j in face),face) for i,face in enumerate(ids)]
        inside=tri("probe",0,((.5,.5,.5),(.7,.5,.5),(.5,.7,.5)))
        outside=tri("probe",1,((2.,2.,2.),(2.2,2.,2.),(2.,2.2,2.)),(3,4,5))
        report=diagnose(shell+[inside],new_budget(),4)["solidOccupancy"]
        self.assertEqual(report["insideProbes"],3)
        self.assertEqual(report["eligibleTargets"],1)
        self.assertEqual(diagnose(shell+[outside],new_budget(),4)["solidOccupancy"]["outsideProbes"],3)
        self.assertEqual(diagnose(shell[:-1]+[inside],new_budget(),4)["solidOccupancy"]["status"],
                         "unmeasured-no-index-closed-oriented-target")
        reversed_face=tri("shell",0,tuple(vertices[j] for j in ids[0][::-1]),ids[0][::-1])
        self.assertEqual(diagnose([reversed_face]+shell[1:]+[inside],new_budget(),4)["solidOccupancy"]["eligibleTargets"],0)
        budget=new_budget();budget["solidFaceTestsRemaining"]=3
        self.assertEqual(diagnose(shell+[inside],budget,4)["solidOccupancy"]["status"],"partial-solid-face-budget")

class ComponentOccupancyTests(unittest.TestCase):
    def shell(self,name,offset=0,base=0,origin=(0.,0.,0.),scale=4.):
        vertices=tuple(tuple(origin[k]+scale*v[k] for k in range(3)) for v in
                       ((0.,0.,0.),(1.,0.,0.),(0.,1.,0.),(0.,0.,1.)))
        faces=((0,2,1),(0,1,3),(1,2,3),(2,0,3))
        return [tri(name,base+i,tuple(vertices[j] for j in face),tuple(offset+j for j in face))
                for i,face in enumerate(faces)]

    def test_nested_disconnected_same_object_components(self):
        outer=self.shell("body")
        inner=self.shell("body",4,4,(.5,.5,.5),.3)
        report=diagnose(outer+inner,new_budget(),4)["componentOccupancy"]
        self.assertEqual(report["componentCount"],2)
        self.assertEqual(report["eligibleTargets"],2)
        self.assertEqual(report["completedPairs"],2)
        self.assertEqual(report["sameObjectAllVerticesInsidePairs"],1)
        self.assertEqual(report["witnesses"][0]["sourceVertexCount"],4)
        self.assertEqual(report["witnesses"][0]["insideVertices"],4)
        self.assertEqual(report["outsideVertices"],4)

    def test_all_vertices_not_three_probes_and_open_targets(self):
        shell=self.shell("shell")
        source=[tri("probe",0,((.5,.5,.5),(.7,.5,.5),(.5,.7,.5))),
                tri("probe",1,((.5,.5,.5),(.5,.7,.5),(6.,6.,6.)),(0,2,3))]
        report=diagnose(shell+source,new_budget(),6)["componentOccupancy"]
        self.assertEqual(report["eligibleTargets"],1)
        self.assertEqual(report["insideVertices"],3)
        self.assertEqual(report["outsideVertices"],1)
        self.assertEqual(report["allVerticesInsidePairs"],0)
        self.assertEqual(report["mixedInsideOutsidePairs"],1)
        report=diagnose(shell[:-1]+source,new_budget(),6)["componentOccupancy"]
        self.assertEqual(report["status"],"unmeasured-no-eligible-component")

    def test_budget_does_not_publish_incomplete_pair_as_contained(self):
        shell=self.shell("shell")
        inner=self.shell("inside",origin=(.5,.5,.5),scale=.3)
        budget=new_budget()
        budget["componentFaceTestsRemaining"]=3
        report=diagnose(shell+inner,budget,4)["componentOccupancy"]
        self.assertEqual(report["status"],"partial-component-face-budget")
        self.assertEqual(report["allVerticesInsidePairs"],0)
        self.assertEqual(report["completedPairs"],0)
        budget=new_budget()
        budget["componentVertexTestsRemaining"]=2
        report=diagnose(shell+inner,budget,4)["componentOccupancy"]
        self.assertEqual(report["status"],"partial-component-vertex-budget")
        self.assertEqual(report["completedPairs"],0)
        self.assertEqual(budget["componentVertexTestsRemaining"],0)


class AnatomyTests(unittest.TestCase):
    def metadata(self):
        return {"nodes":[{"name":"root"},{"name":"tip"}],"skins":[{"joints":[0,1]}],
                "extras":{"arcticLeapAnatomy":{"version":1,
                    "jointRegions":{"root":"torso","tip":"paw"},
                    "declaredOverlapPairs":[["torso","paw"]]}}}

    def test_authored_map_validation(self):
        self.assertIsNone(parse_anatomy({}))
        data=self.metadata()
        self.assertEqual(parse_anatomy(data)["declaredOverlapPairs"],[["paw","torso"]])
        data["nodes"].append({"name":"tip"})
        with self.assertRaises(ValueError):
            parse_anatomy(data)
        data=self.metadata()
        data["extras"]["arcticLeapAnatomy"]["declaredOverlapPairs"].append(["paw","torso"])
        with self.assertRaises(ValueError):
            parse_anatomy(data)

    def test_unanimous_influences_not_guessed_anatomy(self):
        groups={0:"torso",1:"paw",2:"torso"}
        self.assertEqual(vertex_region([(0,.5),(2,.5),(1,0)],groups),"torso")
        self.assertEqual(vertex_region([(0,.99),(1,.01)],groups),"mixed")
        self.assertEqual(vertex_region([(0,.9),(3,.1)],groups),"unmapped")
        self.assertEqual(triangle_region(["torso","torso","paw"]),"mixed")
        self.assertEqual(triangle_region(["torso","torso","unmapped"]),"unmapped")

    def test_pair_hints_never_suppress_and_unresolved_counted(self):
        labels={("body",0):"torso",("paw",0):"paw"}
        for declared in ([],[["paw","torso"]]):
            result=diagnose([tri("body",0,A),tri("paw",0,B)],new_budget(),2,labels,declared)
            row=result["anatomicalRegionPairs"]["regionPairs"][0]
            self.assertEqual(result["crossingPairs"],1)
            self.assertEqual(row["transversePairs"],1)
            self.assertEqual(row["declaredOverlap"],bool(declared))
        labels[("paw",0)]="mixed"
        result=diagnose([tri("body",0,A),tri("paw",0,B)],new_budget(),2,labels)
        self.assertEqual(result["anatomicalRegionPairs"]["unresolvedPairs"]["transverse"],1)
        self.assertEqual(result["crossingPairs"],1)
        result=diagnose([tri("body",0,A),tri("paw",0,A)],new_budget(),2,
                        {("body",0):"torso",("paw",0):"paw"})
        self.assertEqual(result["anatomicalRegionPairs"]["regionPairs"][0]["coplanarPairs"],1)
        budget=new_budget();budget["sweepStepsRemaining"]=1
        result=diagnose([tri("body",0,A),tri("paw",0,B),tri("third",0,B)],budget,2,labels)
        self.assertEqual(result["anatomicalRegionPairs"]["status"],"partial-geometric-sweep")


class BoundaryReviewTests(unittest.TestCase):
    def fixture(self):
        vertices,faces,bridge=concave_fixture_geometry()
        shell=[tri("shell",i,tuple(vertices[j] for j in face),face) for i,face in enumerate(faces)]
        return shell,tri("bridge",0,tuple(bridge))

    def test_concave_shell_bridge_has_interior_vertices_but_exterior_edge(self):
        shell,bridge=self.fixture()
        report=diagnose(shell+[bridge],new_budget(),4)["componentOccupancy"]
        self.assertEqual(report["allVerticesInsidePairs"],1)
        boundary=report["boundaryReview"]
        self.assertEqual(boundary["possibleBoundaryContactPairs"],1)
        self.assertEqual(boundary["separatedSurfacePairs"],0)
        self.assertEqual(boundary["exteriorWitnessPairs"],1)
        self.assertEqual(boundary["witnesses"][0]["exteriorProbe"]["kind"],"edge-midpoint")

    def test_nested_surface_and_budget_refusal(self):
        shell,_=self.fixture()
        inside=tri("inside",0,((.2,.3,.4),(.4,.3,.6),(.3,.5,.7)))
        report=diagnose(shell+[inside],new_budget(),4)["componentOccupancy"]["boundaryReview"]
        self.assertEqual(report["separatedSurfacePairs"],1)
        self.assertEqual(report["trianglePairTests"],len(shell))
        self.assertGreater(report["witnesses"][0]["minimumWitnessProjectionGapMetres"],0)
        budget=new_budget();budget["boundaryPairTestsRemaining"]=1
        report=diagnose(shell+[inside],budget,4)["componentOccupancy"]["boundaryReview"]
        self.assertEqual(report["status"],"partial-boundary-budget")
        self.assertEqual(report["unmeasuredBoundaryPairs"],1)
        self.assertEqual(report["separatedSurfacePairs"],0)
        self.assertEqual(budget["boundaryPairTestsRemaining"],0)

    def test_coplanar_separation_touching_and_near_margin(self):
        a=((0.,0.,0.),(2.,0.,0.),(0.,2.,0.))
        separated=((1.5,1.5,0.),(2.,1.5,0.),(1.5,2.,0.))
        self.assertGreater(separation(a,separated,1e-8),0)
        self.assertIsNone(separation(a,a,1e-8))
        touching=((2.,0.,0.),(3.,0.,0.),(2.,1.,0.))
        self.assertIsNone(separation(a,touching,1e-8))
        near=tuple((x,y,z+1e-10) for x,y,z in a)
        self.assertIsNone(separation(a,near,1e-8))
        self.assertIsNone(separation(A,B,1e-8))

    def test_possible_contact_retained_when_exterior_probe_budget_exhausted(self):
        shell,bridge=self.fixture()
        budget=new_budget();budget["boundaryProbeFaceTestsRemaining"]=0
        report=diagnose(shell+[bridge],budget,4)["componentOccupancy"]["boundaryReview"]
        self.assertEqual(report["status"],"partial-boundary-budget")
        self.assertEqual(report["possibleBoundaryContactPairs"],1)
        self.assertEqual(report["exteriorWitnessPairs"],0)
        self.assertEqual(report["probeBudgetExhaustedPairs"],1)


class ShellTopologyTests(unittest.TestCase):
    def shell(self,name,offset=0,base=0,origin=(0.,0.,0.),scale=4.):
        return ComponentOccupancyTests().shell(name,offset,base,origin,scale)

    def test_vertex_pinch_despite_closed_oriented_edges(self):
        outer=self.shell("pinch")
        other=self.shell("pinch",4,4,scale=-4.)
        other=[tri(n,i,pts,tuple(0 if v==4 else v for v in ids)) for n,i,ids,pts in other]
        probe=tri("probe",0,((.5,.5,.5),(.7,.5,.5),(.5,.7,.5)))
        result=diagnose(outer+other+[probe],new_budget(),8)
        row=next(x for x in result["componentOccupancy"]["shellTopology"] if x["object"]=="pinch")
        self.assertEqual(row["boundaryEdges"],0)
        self.assertEqual(row["nonmanifoldEdges"],0)
        self.assertEqual(row["inconsistentOrientationEdges"],0)
        self.assertEqual(row["nonmanifoldVertexLinks"],1)
        self.assertIn(0,row["nonmanifoldVertexExamples"])
        self.assertFalse(row["eligible"])
        self.assertEqual(result["solidOccupancy"]["insideProbes"],0)

    def test_closed_folded_shell_rejected_despite_index_manifold(self):
        vertices=[(1.,0.,0.),(0.,1.,0.),(-1.,0.,0.),(0.,-1.,0.),(0.,0.,2.),(2.,0.,1.)]
        ids=[(4,i,(i+1)%4) for i in range(4)]+[(5,(i+1)%4,i) for i in range(4)]
        faces=[tri("fold",i,tuple(vertices[j] for j in f),f) for i,f in enumerate(ids)]
        result=diagnose(faces,new_budget(),4)
        row=result["componentOccupancy"]["shellTopology"][0]
        self.assertEqual(row["nonmanifoldVertexLinks"],0)
        self.assertEqual(row["boundaryEdges"],0)
        self.assertGreater(result["shellContactReview"]["affectedFaces"],0)
        self.assertIn("observed-or-possible-self-contact",row["reasons"])
        self.assertFalse(row["eligible"])

    def test_duplicate_and_excluded_degenerate_faces_are_not_clean_shell(self):
        shell=self.shell("shell")
        duplicate=tri("shell",4,shell[0][3],shell[0][2])
        result=diagnose(shell+[duplicate],new_budget(),4)
        row=result["componentOccupancy"]["shellTopology"][0]
        self.assertEqual(row["duplicateIndexedFaces"],1)
        self.assertFalse(row["eligible"])
        degenerate=tri("shell",4,((5.,5.,5.),)*3,(4,5,6))
        row=diagnose(shell+[degenerate],new_budget(),5)["componentOccupancy"]["shellTopology"][0]
        self.assertIn("object-has-excluded-degenerate-face",row["reasons"])
        self.assertFalse(row["eligible"])

    def test_valid_nested_shells_and_incomplete_sweep(self):
        result=diagnose(self.shell("outer")+self.shell("inner",origin=(.5,.5,.5),scale=.3),new_budget(),4)
        self.assertTrue(all(x["eligible"] for x in result["componentOccupancy"]["shellTopology"]))
        self.assertEqual(result["componentOccupancy"]["allVerticesInsidePairs"],1)
        budget=new_budget();budget["sweepStepsRemaining"]=1
        result=diagnose(self.shell("outer"),budget,4)
        self.assertEqual(result["shellContactReview"]["status"],"unmeasured-sweep-incomplete")
        self.assertEqual(result["componentOccupancy"]["status"],"unmeasured-sweep-incomplete")


class BoundaryHierarchyTests(unittest.TestCase):
    @staticmethod
    def box(name,i,pts):
        return (tuple(min(p[k] for p in pts) for k in range(3)),
                tuple(max(p[k] for p in pts) for k in range(3)),name,i,(3*i,3*i+1,3*i+2),pts)

    def test_large_separated_groups_match_exhaustive_and_reduce_work(self):
        import time
        import resource
        import json
        from containment_boundary import BoundaryReview
        from crossing_metrics import solid_angle
        a=[self.box("a",i,((i*3.,0.,0.),(i*3.+1.,0.,0.),(i*3.,1.,0.))) for i in range(256)]
        b=[self.box("b",i,((i*3.,0.,2.),(i*3.+1.,0.,2.),(i*3.,1.,2.))) for i in range(256)]
        started=time.perf_counter()
        gaps=[separation(x[5],y[5],1e-8) for x in a for y in b]
        exhaustive=time.perf_counter()-started
        self.assertTrue(all(g is not None for g in gaps))
        review=BoundaryReview(new_budget(),1e-8,solid_angle)
        review.observe({"object":"a","firstTriangle":0,"faces":a},{"object":"b","firstTriangle":0,"faces":b})
        report=review.finish("measured-scope-only")
        self.assertEqual(report["separatedSurfacePairs"],1)
        self.assertEqual(report["trianglePairsCoveredInCompletedSearches"],65536)
        self.assertEqual(report["trianglePairsPrunedByHierarchy"],65536)
        self.assertEqual(report["trianglePairTests"],0)
        self.assertLess(report["boundaryWorkUnits"],65536)
        print("BOUNDARY_BVH_BENCHMARK "+json.dumps({"exhaustivePairs":65536,
             "exhaustiveSeconds":exhaustive,"accelerated":report,
             "processPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}),flush=True)

    def test_overlapping_root_boxes_prune_subtrees_and_match_leaf_reference(self):
        from boundary_bvh import build,traverse
        a=[self.box("a",i,((i*3.,0.,0.),(i*3.+.5,0.,0.),(i*3.,.5,0.))) for i in range(24)]
        b=[self.box("b",i,((i*3.+1.,0.,0.),(i*3.+1.5,0.,0.),(i*3.+1.,.5,0.))) for i in range(24)]
        charge=lambda key,n:None
        for offset in (0,1e9):
            def move(rows):
                return [self.box(f[2],f[3],tuple((x+offset,y,z) for x,y,z in f[5])) for f in rows]
            aa,bb=move(a),move(b)
            expected=any(separation(x[5],y[5],1e-8) is None for x in aa for y in bb)
            row=traverse(build(aa,charge),build(bb,charge),1e-8,charge,separation)
            self.assertEqual(row["contact"] is not None,expected)
            self.assertGreater(row["pruned"],0)
            self.assertEqual(row["covered"],576)
            bb[12]=self.box("b",12,aa[12][5])
            row=traverse(build(aa,charge),build(bb,charge),1e-8,charge,separation)
            self.assertIsNotNone(row["contact"])
            x,y=row["contact"]
            self.assertIsNone(separation(x[5],y[5],1e-8))

    def test_build_and_traversal_budget_never_certify_partial_pair(self):
        from containment_boundary import BoundaryReview
        from crossing_metrics import solid_angle
        a=[self.box("a",i,((i*3.,0.,0.),(i*3.+1.,0.,0.),(i*3.,1.,0.))) for i in range(16)]
        b=[self.box("b",i,((i*3.,0.,2.),(i*3.+1.,0.,2.),(i*3.,1.,2.))) for i in range(16)]
        # 16 faces at each of three tree levels, two trees = 96 build units.
        for limit in (1,96):
            remaining=new_budget();remaining["boundaryPairTestsRemaining"]=limit
            review=BoundaryReview(remaining,1e-8,solid_angle)
            review.observe({"object":"a","firstTriangle":0,"faces":a},{"object":"b","firstTriangle":0,"faces":b})
            row=review.finish("measured-scope-only")
            self.assertEqual(row["status"],"partial-boundary-budget")
            self.assertEqual(row["unmeasuredBoundaryPairs"],1)
            self.assertEqual(row["separatedSurfacePairs"],0)
            self.assertLessEqual(row["boundaryWorkUnits"],limit)
            self.assertEqual(remaining["boundaryPairTestsRemaining"],limit-row["boundaryWorkUnits"])

    def test_near_margin_boxes_cannot_prune_contact(self):
        from boundary_bvh import build,traverse
        a=[self.box("a",i,((i*3.,0.,0.),(i*3.+1.,0.,0.),(i*3.,1.,0.))) for i in range(16)]
        b=[self.box("b",i,tuple((x,y,z+1e-10) for x,y,z in f[5])) for i,f in enumerate(a)]
        charge=lambda key,n:None
        row=traverse(build(a,charge),build(b,charge),1e-8,charge,separation)
        self.assertIsNotNone(row["contact"])


class WindingReuseTests(unittest.TestCase):
    def shell(self):
        raw=ComponentOccupancyTests().shell("shell")
        return [BoundaryHierarchyTests.box(n,i,pts)[:4]+(ids,pts) for n,i,ids,pts in raw]

    def cache(self,entries=8192):
        from winding_cache import WindingCache
        from crossing_metrics import solid_angle,prepared_solid_angle,prepare_winding_vertex
        return WindingCache(1e-8,solid_angle,prepared_solid_angle,prepare_winding_vertex,entries)

    def test_exact_scalar_results_and_ambiguous_point_reuse(self):
        import math
        from crossing_metrics import solid_angle
        faces=self.shell()
        cache=self.cache()
        target=cache.target(faces)
        for point in ((.5,.5,.5),(3.,3.,3.),(0.,.5,.5),(0.,0.,0.)):
            angles=[solid_angle(point,f[5],1e-8) for f in faces]
            status,value,used=cache.evaluate(target,point,4)
            if any(a is None for a in angles):
                self.assertEqual((status,value),("ambiguous",None))
            else:
                self.assertEqual(status,"measured")
                self.assertEqual(value.hex(),(abs(math.fsum(angles))/(4*math.pi)).hex())
            self.assertGreater(used,0)
            self.assertEqual(cache.evaluate(target,point,0),(status,value,0))
        self.assertEqual(cache.report()["cacheHits"],4)
        self.assertGreater(cache.report()["vertexPreparationHits"],0)

    def test_target_identity_budget_and_capacity(self):
        faces=self.shell()
        cache=self.cache(1)
        target=cache.target(faces)
        point=(.5,.5,.5)
        self.assertEqual(cache.evaluate(target,point,3),("budget",None,0))
        self.assertEqual(cache.report()["cachedQueries"],0)
        self.assertEqual(cache.evaluate(target,point,4)[0],"measured")
        self.assertIs(cache.target(list(faces)),target)
        self.assertEqual(cache.evaluate(target,point,0)[2],0)
        other=cache.target(list(reversed(faces)))
        self.assertNotEqual(other[0],target[0])
        self.assertEqual(cache.evaluate(other,point,0),("budget",None,0))
        self.assertEqual(cache.evaluate(other,point,4)[2],4)
        self.assertEqual(cache.report()["cacheAdmissionRefusals"],1)
        self.assertEqual(cache.evaluate(other,point,0),("budget",None,0))

    def test_shared_pose_object_component_results_and_budget(self):
        shell=ComponentOccupancyTests().shell("shell")
        inner=ComponentOccupancyTests().shell("inside",origin=(.5,.5,.5),scale=.3)
        result=diagnose(shell+inner,new_budget(),4)
        self.assertEqual(result["solidOccupancy"]["insideProbes"],3)
        self.assertEqual(result["componentOccupancy"]["allVerticesInsidePairs"],1)
        self.assertEqual(result["windingEvaluation"]["cacheHits"],3)
        self.assertEqual(result["solidOccupancy"]["faceTests"],12)
        self.assertEqual(result["componentOccupancy"]["faceTests"],4)
        budget=new_budget();budget["componentFaceTestsRemaining"]=3
        result=diagnose(shell+inner,budget,4)
        self.assertEqual(result["componentOccupancy"]["status"],"partial-component-face-budget")
        self.assertEqual(result["componentOccupancy"]["allVerticesInsidePairs"],0)

    def test_repeat_query_benchmark_and_exact_coordinate_keys(self):
        import json
        import math
        import time
        from crossing_metrics import solid_angle
        # 64 translated tetrahedral face sets, distinct indexed vertices.
        faces=[]
        for i in range(64):
            raw=ComponentOccupancyTests().shell("shell",i*4,i*4,(i*5.,0.,0.))
            faces.extend(BoundaryHierarchyTests.box(n,j,pts)[:4]+(ids,pts) for n,j,ids,pts in raw)
        points=[(.5,.5,.5),(.7,.5,.5),(3.1,3.,3.)]*128
        started=time.perf_counter()
        expected=[abs(math.fsum(solid_angle(point,f[5],1e-8) for f in faces))/(4*math.pi) for point in points]
        baseline=time.perf_counter()-started
        cache=self.cache()
        target=cache.target(faces)
        started=time.perf_counter()
        actual=[cache.evaluate(target,point,len(faces))[1] for point in points]
        elapsed=time.perf_counter()-started
        self.assertEqual([x.hex() for x in actual],[x.hex() for x in expected])
        self.assertEqual(cache.report()["faceTests"],3*len(faces))
        self.assertEqual(cache.report()["cacheHits"],len(points)-3)
        print("WINDING_REUSE_BENCHMARK "+json.dumps({"referenceSeconds":baseline,
              "reuseSeconds":elapsed,"referenceFaceTests":len(points)*len(faces),
              "reuse":cache.report()}),flush=True)
        a=cache.evaluate(target,(0.,.5,.5),len(faces))
        b=cache.evaluate(target,(-0.,.5,.5),len(faces))
        self.assertGreater(a[2],0)
        self.assertGreater(b[2],0)


class GlobalBroadPhaseTests(unittest.TestCase):
    def boxes(self,count):
        # Long triangles overlap along the longest global axis, but occupy
        # disjoint Y intervals. This defeats the legacy one-axis sweep.
        return [BoundaryHierarchyTests.box("strip",i,((0.,i*2.,0.),(10000.,i*2.,0.),(0.,i*2.+.5,0.)))
                for i in range(count)]

    def test_hierarchy_equivalence_and_no_duplicate_pairs(self):
        import random
        from crossing_broadphase import BroadPhase
        rng=random.Random(6523)
        boxes=[]
        for i in range(110):
            x,y,z=(rng.randrange(-5,6)*.5 for _ in range(3))
            boxes.append(BoundaryHierarchyTests.box("obj"+str(i%3),i,
                ((x,y,z),(x+1,y,z),(x,y+1,z+.2))))
        # Include exact coincident and near-margin boxes.
        boxes.append(BoundaryHierarchyTests.box("coincident",110,boxes[0][5]))
        for eps in (1e-8,.1):
            legacy=BroadPhase(boxes,eps,200000,"legacy-sweep")
            hierarchy=BroadPhase(boxes,eps,200000,"hierarchy")
            def keys(pairs):
                return [(a[2],a[3],b[2],b[3]) for a,b in pairs]
            expected=keys(legacy.pairs())
            actual=keys(hierarchy.pairs())
            self.assertTrue(hierarchy.stats["complete"])
            self.assertEqual(len(actual),len(set(actual)))
            self.assertEqual(set(actual),set(expected))
            reverse=BroadPhase(list(reversed(boxes)),eps,200000,"hierarchy")
            self.assertEqual(actual,keys(reverse.pairs()))
            self.assertEqual(hierarchy.stats["coveredUnorderedPairs"],len(boxes)*(len(boxes)-1)//2)

    def test_favorable_strip_benchmark_with_unchanged_budget(self):
        import json
        import time
        import resource
        from crossing_broadphase import BroadPhase
        boxes=self.boxes(512)
        measurements={}
        for mode in ("legacy-sweep","hierarchy"):
            started=time.perf_counter()
            search=BroadPhase(boxes,1e-8,500000,mode)
            self.assertEqual(list(search.pairs()),[])
            self.assertTrue(search.stats["complete"])
            measurements[mode]={**search.stats,"elapsedSeconds":time.perf_counter()-started}
        self.assertLess(measurements["hierarchy"]["workUnits"],measurements["legacy-sweep"]["workUnits"])
        self.assertGreater(measurements["hierarchy"]["hierarchicallyPrunedPairs"],0)
        print("GLOBAL_BROADPHASE_BENCHMARK "+json.dumps({**measurements,
              "processPeakRssKiB":resource.getrusage(resource.RUSAGE_SELF).ru_maxrss}),flush=True)

    def test_partial_build_and_dense_leaf_search_refuse_occupancy(self):
        from crossing_broadphase import BroadPhase
        boxes=self.boxes(128)
        for limit in (1,128,1000):
            search=BroadPhase(boxes,1e-8,limit,"hierarchy")
            list(search.pairs())
            self.assertLessEqual(search.stats["workUnits"],limit)
            self.assertFalse(search.stats["complete"])
        # Many coincident triangles force leaf-pair work after building.
        dense=[tri(str(i),0,A) for i in range(80)]
        budget=new_budget();budget["sweepStepsRemaining"]=600
        row=diagnose(dense,budget,2)
        self.assertEqual(row["status"],"partial-sweep-budget")
        self.assertFalse(row["broadPhase"]["complete"])
        self.assertEqual(row["solidOccupancy"]["status"],"unmeasured-sweep-incomplete")
        self.assertEqual(row["componentOccupancy"]["status"],"unmeasured-sweep-incomplete")
        self.assertGreaterEqual(budget["sweepStepsRemaining"],0)

    def test_large_pose_retains_crossing_coplanar_and_anatomy_evidence(self):
        items=[tri(str(i),0,A if i%2 else B) for i in range(10)]
        baseline=diagnose(items,new_budget(),2)
        # Disjoint extra faces trigger hierarchy without changing crossings.
        padding=[tri("extra"+str(i),0,tuple((x+10+i*4,y,z) for x,y,z in A)) for i in range(65)]
        row=diagnose(items+padding,new_budget(),2)
        self.assertEqual(row["broadPhase"]["mode"],"hierarchy")
        self.assertTrue(row["broadPhase"]["complete"])
        for key in ("crossingPairs","coplanarPairs","narrowPhasePairs","sameObjectPairs","differentObjectPairs"):
            self.assertEqual(row[key],baseline[key])


if __name__ == "__main__":
    unittest.main()
