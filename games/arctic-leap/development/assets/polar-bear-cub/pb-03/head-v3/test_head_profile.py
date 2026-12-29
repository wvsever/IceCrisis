import unittest
import numpy as np
from head_profile import sculpt, mesh_audit, audited_sculpt

SHIFT=np.array([0.,0.,-.10])
EYE=np.array([.0452,.6899,.4960])+SHIFT

def mouth(z):
    return np.full_like(z,.624)

class HeadV3Tests(unittest.TestCase):
    def delta(self,p):
        p=np.asarray(p,dtype=float)+SHIFT
        return sculpt(p,SHIFT,EYE,mouth)-p

    def test_protected(self):
        points=[EYE-SHIFT,[-.0452,.6899,.4960],[.089,.726,.346],
                [-.089,.726,.346],[0,.6695,.608],[.045,.624,.55],
                [.08,.74,.365],[.05,.555,.44],[.08,.40,.10]]
        np.testing.assert_array_equal(self.delta(points),np.zeros((len(points),3)))

    def test_direction(self):
        self.assertLess(self.delta([0,.752,.45])[1],-.009)
        self.assertLess(self.delta([.08,.65,.445])[0],-.008)
        self.assertGreater(self.delta([.035,.590,.445])[1],.005)

    def test_symmetry_and_order(self):
        rng=np.random.default_rng(42)
        p=rng.uniform([0,.54,.34],[.13,.80,.63],(1000,3))+SHIFT
        original=p.copy()
        changed=sculpt(p,SHIFT,EYE,mouth)
        mirror=np.array([-1,1,1])
        np.testing.assert_allclose(sculpt(p*mirror,SHIFT,EYE,mouth),changed*mirror,atol=1e-14)
        np.testing.assert_array_equal(p,original)
        np.testing.assert_array_equal(changed[:,2],p[:,2])
        self.assertLess(np.linalg.norm(changed-p,axis=1).max(),.03)

    def test_lip_boundary_continuity(self):
        a=self.delta([.075,.624,.483-1e-7])
        b=self.delta([.075,.624,.483+1e-7])
        self.assertLess(np.linalg.norm(a-b),1e-6)

    def test_audit_and_negative_cases(self):
        a=np.array([[0,0,0],[1,0,0],[1,1,0],[0,1,0]],float)
        q=np.array([[0,1,2,3]])
        b=a.copy(); b[:,0]*=.9
        result=mesh_audit(a,b,q)
        self.assertEqual(result["new_collapsed_triangles"],0)
        self.assertAlmostEqual(result["edge_length_ratio_min"],.9)
        self.assertAlmostEqual(result["area_ratio_min"],.9)
        with self.assertRaisesRegex(ValueError,"collapsed"):
            mesh_audit(a,np.zeros_like(a),q)
        with self.assertRaisesRegex(ValueError,"reversed"):
            mesh_audit(a,a*[-1,1,1],q)

    def test_audited_sculpt_preserves_full_safe_displacement(self):
        a=np.array([[0,0,0],[1,0,0],[1,1,0],[0,1,0]],float)
        q=np.array([[0,1,2,3]])
        b=a.copy(); b[:,0]*=.9
        candidate, report=audited_sculpt(a,b,q)
        np.testing.assert_array_equal(candidate,b)
        self.assertEqual(report["applied_sculpt_fraction"],1.)
        self.assertIsNone(report["full_strength_rejection"])

    def test_audited_sculpt_repairs_reversal_without_relaxing_gate(self):
        a=np.array([[0,0,0],[1,0,0],[1,1,0],[0,1,0]],float)
        q=np.array([[0,1,2,3]])
        b=a*[-1,1,1]
        candidate, report=audited_sculpt(a,b,q)
        self.assertEqual(report["applied_sculpt_fraction"],.375)
        self.assertIn("reversed",report["full_strength_rejection"])
        np.testing.assert_array_equal(candidate,a+.375*(b-a))
        self.assertEqual(mesh_audit(a,candidate,q)["reversed_triangles"],0)
        self.assertGreater(report["max_displacement_m"],0.)
        np.testing.assert_array_equal(candidate[[0,3]],a[[0,3]])

    def test_audited_sculpt_fails_closed(self):
        a=np.array([[0,0,0],[1,0,0],[1,1,0],[0,1,0]],float)
        q=np.array([[0,1,2,3]])
        with self.assertRaisesRegex(ValueError,"attenuation budget"):
            audited_sculpt(a,a*[-1000,1,1],q)
        with self.assertRaisesRegex(ValueError,"no measurable displacement"):
            audited_sculpt(a,a,q)
        with self.assertRaisesRegex(ValueError,"Invalid matched mesh"):
            audited_sculpt(a,a,np.array([[0,1,2,4]]))

if __name__=="__main__":
    unittest.main()
