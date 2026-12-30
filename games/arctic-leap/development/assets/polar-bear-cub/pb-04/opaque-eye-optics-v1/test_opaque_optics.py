import unittest
from unittest.mock import patch
import numpy as np
from opaque_optics import approximate, eye_mesh
from optics import EYE_R, CAP_ANGLE, outer_point_normal, trace_iris


def cases():
    for theta in np.linspace(0,.45,10):
        for az in np.linspace(0,2*np.pi,8,endpoint=False):
            _,n = outer_point_normal(theta,az)
            tangent = np.array([n[2]*np.cos(az),n[2]*np.sin(az),-np.hypot(n[0],n[1])])
            bitangent = np.cross(n,tangent)
            yield theta,az,-n
            for angle in np.radians([30,60]):
                for phi in np.linspace(0,2*np.pi,4,endpoint=False):
                    yield theta,az,-np.cos(angle)*n+np.sin(angle)*(np.cos(phi)*tangent+np.sin(phi)*bitangent)


def compare():
    errors, reflection_errors = [], []
    missing = 0
    for theta,az,incident in cases():
        exact = trace_iris(theta,az,incident)
        fast = approximate(theta,az,incident,20.)
        if exact is None or not fast["hit"]:
            missing += 1
            continue
        errors.append(np.linalg.norm(exact["uv"]-fast["raw_uv"]))
        reflection_errors.append(abs(exact["front_reflectance"]-fast["reflection"]))
    return np.array(errors),np.array(reflection_errors),missing


class OpaqueEye(unittest.TestCase):
    def test_budget_and_envelope(self):
        v,t,uv = eye_mesh()
        self.assertEqual(len(t),756)
        self.assertLessEqual(len(t),783)
        self.assertAlmostEqual(np.linalg.norm(v[0]),EYE_R*1.045)
        self.assertTrue(np.all(np.linalg.norm(v,axis=1)>=EYE_R-1e-12))
        self.assertTrue(np.isfinite(uv).all())

    def test_reference_comparison(self):
        e,f,missing = compare()
        self.assertEqual(len(e)+missing,720)
        self.assertEqual(missing,0)
        self.assertLess(e.max(),.002)
        self.assertLess(f.max(),1e-12)

    def test_projected_size_fade(self):
        _,n = outer_point_normal(.25,0)
        results = [approximate(.25,0,-n,x) for x in np.linspace(0,25,101)]
        weights = np.array([r["detail_weight"] for r in results])
        self.assertEqual(weights[0],0)
        self.assertEqual(weights[-1],1)
        self.assertTrue(np.all(np.diff(weights)>=0))
        self.assertLess(np.max(np.diff(weights)),.03)

    def test_rim_fade(self):
        _,n = outer_point_normal(CAP_ANGLE-.00001,0)
        before = approximate(CAP_ANGLE-.00001,0,-n,20.)
        after = approximate(CAP_ANGLE,0,-n,20.)
        self.assertLess(np.linalg.norm(before["uv"]-after["uv"]),.00001)
        self.assertEqual(after["detail_weight"],0)
        self.assertAlmostEqual(before["reflection"],after["reflection"],places=7)

    def test_inactive_detail_skips_intersection(self):
        with patch("opaque_optics.sphere_hit",side_effect=AssertionError("inactive ray")):
            tiny = approximate(0,0,[0,0,-1],6.)
            outer = approximate(CAP_ANGLE+.01,0,[-np.sin(CAP_ANGLE+.01),0,-np.cos(CAP_ANGLE+.01)],20.)
        for result in (tiny,outer):
            self.assertFalse(result["hit"])
            self.assertEqual(result["detail_weight"],0)
            self.assertGreater(result["reflection"],0)

    def test_highlight_filter(self):
        values = [approximate(0,0,[0,0,-1],20.,a)["roughness"]
                  for a in np.linspace(0,2,100)]
        self.assertAlmostEqual(values[0],.1)
        self.assertLessEqual(max(values),.26+1e-12)
        self.assertTrue(np.all(np.diff(values)>=0))

    def test_invalid_inputs(self):
        for a in (float("nan"),-1):
            with self.assertRaises(ValueError):
                approximate(0,0,[0,0,-1],a)
        with self.assertRaises(ValueError):
            approximate(0,0,[0,0,1],20.)


if __name__=="__main__":
    unittest.main()
