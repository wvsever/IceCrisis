import unittest
import numpy as np
from optics import (CAP_ANGLE, CORNEAL_IOR, EYE_R, IRIS_R, cap, corneal_shell,
                    dielectric, iris_uv, outer_point_normal, outer_radius, trace_iris, unit)


class Optics(unittest.TestCase):
    def test_normal_incidence(self):
        ray, reflection = dielectric([0,0,-1],[0,0,1],1,CORNEAL_IOR)
        np.testing.assert_allclose(ray,[0,0,-1])
        self.assertAlmostEqual(reflection,((CORNEAL_IOR-1)/(CORNEAL_IOR+1))**2)
        hit = trace_iris(0,0,[0,0,-1])
        np.testing.assert_allclose(hit["uv"],[.5,.5])
        self.assertAlmostEqual(np.linalg.norm(hit["iris_hit"]),IRIS_R)
        self.assertGreater(hit["transmission"],.95)

    def test_snell_and_grazing_reflection(self):
        angle = np.radians(60)
        ray, reflection = dielectric([np.sin(angle),0,-np.cos(angle)],[0,0,1],1,CORNEAL_IOR)
        self.assertAlmostEqual(ray[0]*CORNEAL_IOR,np.sin(angle))
        _, grazing = dielectric([1,0,-.00001],[0,0,1],1,CORNEAL_IOR)
        self.assertGreater(grazing,reflection)
        self.assertGreater(grazing,.99)
        ray, reflection = dielectric([np.sin(angle),0,-np.cos(angle)],[0,0,1],CORNEAL_IOR,1)
        self.assertIsNone(ray)
        self.assertEqual(reflection,1)

    def test_view_dependent_iris(self):
        p,n = outer_point_normal(.25,0)
        straight = trace_iris(.25,0,-n)
        oblique = trace_iris(.25,0,unit(-n + np.array([.35,0,0])))
        self.assertIsNotNone(straight)
        self.assertIsNotNone(oblique)
        self.assertGreater(np.linalg.norm(straight["uv"]-oblique["uv"]),.001)
        for hit in (straight,oblique):
            self.assertTrue(np.isfinite(hit["uv"]).all())
            self.assertTrue(0 <= hit["transmission"] <= 1)

    def test_rim_exit_is_rejected(self):
        _, n = outer_point_normal(CAP_ANGLE,0)
        tangent = np.array([n[2],0,-n[0]])
        ray = -np.cos(.6)*n + np.sin(.6)*tangent
        self.assertIsNone(trace_iris(CAP_ANGLE,0,ray))

    def test_envelope_and_normal(self):
        self.assertAlmostEqual(outer_radius(0),EYE_R*1.045)
        self.assertAlmostEqual(outer_radius(CAP_ANGLE),EYE_R)
        for t in (.1,.3,.6):
            p,n = outer_point_normal(t,.4)
            a,_ = outer_point_normal(t-.00001,.4)
            b,_ = outer_point_normal(t+.00001,.4)
            self.assertAlmostEqual(np.dot(n,unit(b-a)),0,places=7)
            self.assertGreater(np.dot(n,p),0)

    def test_closed_oriented_shell(self):
        v,t = corneal_shell()
        self.assertTrue(np.isfinite(v).all())
        cross = np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])
        self.assertTrue((np.linalg.norm(cross,axis=1)>0).all())
        directed = np.concatenate((t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]))
        edges, inv, counts = np.unique(np.sort(directed,axis=1),axis=0,
                                       return_inverse=True,return_counts=True)
        self.assertTrue((counts==2).all())
        balance = np.bincount(inv,weights=np.where(directed[:,0]<directed[:,1],1,-1))
        np.testing.assert_array_equal(balance,0)
        volume = np.sum(v[t[:,0]]*np.cross(v[t[:,1]],v[t[:,2]]))/6
        self.assertGreater(volume,0)
        self.assertLessEqual(np.linalg.norm(v,axis=1).max(),EYE_R*1.045+1e-12)

    def test_iris_uv(self):
        v,t,uv = cap(lambda _:IRIS_R,np.radians(112))
        self.assertEqual(len(v),len(uv))
        self.assertTrue((uv>=.01).all() and (uv<=.99).all())
        np.testing.assert_allclose(uv[0],iris_uv([0,0,1]))


if __name__ == "__main__":
    unittest.main()
