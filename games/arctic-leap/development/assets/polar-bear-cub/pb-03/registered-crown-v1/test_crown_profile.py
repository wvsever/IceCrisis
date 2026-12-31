import unittest
import numpy as np
from crown_profile import displacement,crown_sections,STATIONS,SHIFT,STRETCH,NAPE,SCALE,EYE,EAR


def export(q):
    return SCALE*np.asarray(q)+SHIFT+STRETCH-(SCALE-1.)*NAPE


class CrownTests(unittest.TestCase):
    def test_symmetric_dorsal_only(self):
        p=export([[.015,.78,.44],[-.015,.78,.44],[0.,.78,.44]])
        d=displacement(p)
        self.assertTrue(np.all(d[:,1]<0))
        np.testing.assert_array_equal(d[:,[0,2]],0.)
        np.testing.assert_array_equal(d[0],d[1])
        np.testing.assert_array_equal(displacement(p,0.),0.)
        np.testing.assert_allclose(displacement(p,.5),d*.5)

    def test_guards(self):
        p=export([EYE,EAR,[0.,.65,.60],[0.,.70,.44],[0.,.78,.35],
                  [.08,.78,.44],[0.,.78,.56]])
        np.testing.assert_array_equal(displacement(p),0.)

    def test_stations(self):
        p=export([[0.,.78,z] for z in STATIONS])
        a=crown_sections(p)
        b=crown_sections(p+displacement(p))
        self.assertEqual(len(a),9)
        self.assertTrue(all(x["vertexSamples"]==1 for x in a))
        self.assertTrue(all(y["authorYMaxMetres"]<=x["authorYMaxMetres"]+1e-12
                            for x,y in zip(a,b)))
        with self.assertRaises(ValueError):
            crown_sections(p[:1])

    def test_invalid(self):
        with self.assertRaises(ValueError):
            displacement([[0.,0.,float("nan")]])
        with self.assertRaises(ValueError):
            displacement([[0.,0.,0.]],1.1)


if __name__=="__main__":
    unittest.main()
