import unittest
import numpy as np
from head_profile_v4 import sculpt, inverse_field

SHIFT=np.array([0.,0.,-.10])
EYE=np.array([.0452,.6899,.4960])+SHIFT

def mouth(z):
    return np.full_like(z,.624)

class HeadV4Tests(unittest.TestCase):
    def test_exact_interfaces(self):
        points=np.array([[.0452,.6899,.496],[-.0452,.6899,.496],
                         [.089,.726,.346],[-.089,.726,.346],
                         [0,.6695,.608],[.045,.624,.55],
                         [.08,.74,.365],[.05,.555,.44],[.08,.40,.10]])+SHIFT
        np.testing.assert_array_equal(sculpt(points,SHIFT,EYE,mouth),points)

    def test_roundtrip(self):
        rng=np.random.default_rng(42)
        points=rng.uniform([-.16,.52,.33],[.16,.83,.62],(4000,3))+SHIFT
        for strength in (1.,.875):
            moved=points+strength*(sculpt(points,SHIFT,EYE,mouth)-points)
            recovered=inverse_field(lambda p:p,SHIFT,EYE,mouth,strength)(moved)
            np.testing.assert_allclose(recovered,points,atol=1e-7,rtol=0)

    def test_symmetry_and_nonzero(self):
        points=np.array([[0,.77,.44],[.09,.67,.42],[.035,.59,.42]])+SHIFT
        moved=sculpt(points,SHIFT,EYE,mouth)
        mirror=np.array([-1,1,1])
        np.testing.assert_allclose(sculpt(points*mirror,SHIFT,EYE,mouth),moved*mirror,atol=1e-14)
        self.assertLess(moved[0,1],points[0,1])
        self.assertLess(moved[1,0],points[1,0])
        self.assertGreater(moved[2,1],points[2,1])
        np.testing.assert_array_equal(moved[:,2],points[:,2])

    def test_untouched_field_and_shape(self):
        p=np.zeros((3,4,3),dtype=np.float32)
        field=lambda q:np.sum(q,axis=-1)
        result=inverse_field(field,SHIFT,EYE,mouth,1.)(p)
        np.testing.assert_array_equal(result,field(p))
        self.assertEqual(result.dtype,np.float32)
        self.assertEqual(inverse_field(field,SHIFT,EYE,mouth,1.)([0.,.77,.34]).shape,())

    def test_invalid_fraction(self):
        for v in (0.,-1.,1.1,float("nan")):
            with self.assertRaises(ValueError):
                inverse_field(lambda p:p,SHIFT,EYE,mouth,v)

if __name__=="__main__":
    unittest.main()
