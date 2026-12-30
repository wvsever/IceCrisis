import unittest
import numpy as np
from review_metrics import claw_groups, strain


class ReviewMetrics(unittest.TestCase):
    def fixture(self):
        a = np.linspace(0,2*np.pi,7)
        ring = np.stack([np.cos(a),np.sin(a),np.zeros(7)],1)
        names = ("fingers.L","fingers.R","toes.L","toes.R")
        parts = [((ring+[3*i,0,0],),names[i//5]) for i in range(20)]
        vertices = np.concatenate([p[0][0] for p in parts])
        return vertices,np.arange(len(vertices)),parts

    def test_exact_groups_and_roots(self):
        v,i,p = self.fixture()
        groups = claw_groups(v,i,p)
        self.assertEqual(len(groups),20)
        for k,(g,j,root) in enumerate(groups):
            np.testing.assert_array_equal(g,np.arange(k*7,(k+1)*7))
            np.testing.assert_allclose(root,[3*k,0,0],atol=1e-12)

    def test_rejects_mismatched_geometry_and_unassigned_vertices(self):
        v,i,p = self.fixture()
        changed=v.copy()
        changed[0,0]+=.001
        with self.assertRaises(ValueError):
            claw_groups(changed,i,p)
        with self.assertRaises(ValueError):
            claw_groups(v,i[:-1],p)
        with self.assertRaises(ValueError):
            claw_groups(v,np.r_[i,i[0]],p)

    def test_area_ratio_translation_and_collapse(self):
        v=np.array([[0.,0,0],[1,0,0],[0,1,0],[2,0,0]])
        t=np.array([[0,1,2],[0,1,3]])
        self.assertEqual(strain(v,v,t)["touchedTriangles"],0)
        report=strain(v,v+[1,2,3],t)
        self.assertEqual(report["degenerateBaseline"],1)
        self.assertAlmostEqual(report["minAreaRatio"],1)
        changed=v.copy()
        changed[2]=[0,0,0]
        self.assertEqual(strain(v,changed,t)["collapsedAfter"],1)


if __name__=="__main__":
    unittest.main()
