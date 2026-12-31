import unittest
from measure_body import measure_section, compare


def prism(left, right):
    ring = [(-left,.2),(right,.2),(right,.7),(-left,.7)]
    triangles = []
    for a,b in zip(ring, ring[1:]+ring[:1]):
        p,q,r,s = (*a,-1),(*b,-1),(*b,1),(*a,1)
        triangles.extend([(p,q,r),(p,r,s)])
    return triangles


class BodyMeasurements(unittest.TestCase):
    def test_symmetric_prism(self):
        s = measure_section(prism(.5,.5),0.)
        self.assertAlmostEqual(s['dorsal_m'],.7)
        self.assertAlmostEqual(s['ventral_midline_m'],.2)
        self.assertAlmostEqual(s['section_depth_m'],.5)
        self.assertAlmostEqual(s['upper_width_m'],1.)
        self.assertAlmostEqual(s['signed_width_imbalance_m'],0.)

    def test_asymmetry_sign(self):
        self.assertAlmostEqual(measure_section(prism(.3,.5),0.)['signed_width_imbalance_m'],.2)
        self.assertAlmostEqual(measure_section(prism(.5,.3),0.)['signed_width_imbalance_m'],-.2)

    def test_missing_bilateral_geometry(self):
        with self.assertRaises(ValueError):
            measure_section([],0.)
        with self.assertRaises(ValueError):
            measure_section(prism(-.1,.5),0.)

    def test_compare(self):
        a = {'sha256':'a','sections':{'0.00':{'dorsal_m':.7}},'longitudinal_slopes':{}}
        b = {'sha256':'b','sections':{'0.00':{'dorsal_m':.69}},'longitudinal_slopes':{}}
        self.assertAlmostEqual(compare(a,b)['sections']['0.00']['dorsal_m'],-.01)
        with self.assertRaises(ValueError):
            compare(a,a)


if __name__ == '__main__':
    unittest.main()
