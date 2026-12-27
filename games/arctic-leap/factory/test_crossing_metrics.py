import unittest
from crossing_metrics import diagnose, new_budget, proper_crossing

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

if __name__ == "__main__":
    unittest.main()
