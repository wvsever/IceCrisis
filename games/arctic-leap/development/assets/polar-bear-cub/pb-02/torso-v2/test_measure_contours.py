"""Numerical section tests independent of Blender."""
import unittest
from unittest.mock import patch
from pathlib import Path
from tempfile import TemporaryDirectory
import measure_contours as m


class Contours(unittest.TestCase):
    def test_intersection(self):
        self.assertEqual(m.intersection((-1,0,-1),(1,2,1),2,0),(0,1,0))
        self.assertIsNone(m.intersection((0,0,0),(1,1,0),2,0))

    def test_box_section(self):
        # Four longitudinal faces of a unit-width rectangular prism.
        ring = [(-.5,.2),(.5,.2),(.5,.7),(-.5,.7)]
        triangles = []
        for a,b in zip(ring,ring[1:]+ring[:1]):
            p,q,r,s = (*a,-1),(*b,-1),(*b,1),(*a,1)
            triangles.extend([(p,q,r),(p,r,s)])
        measured = m.section(triangles,0.)
        self.assertAlmostEqual(measured['dorsal_y_m'],.7)
        self.assertAlmostEqual(measured['upper_width_m'],1.)
        self.assertAlmostEqual(measured['midline_low_y_m'],.2)

    def test_missing_section(self):
        with self.assertRaises(ValueError):
            m.section([],0.)

    def test_bad_glb(self):
        with TemporaryDirectory() as d:
            p = Path(d)/'invalid.glb'
            p.write_bytes(b'bad')
            with self.assertRaises(ValueError):
                m.load_body(p)

    def test_unchanged_geometry_is_not_improvement(self):
        sample = {'sections': {f'{z:.2f}': {'dorsal_y_m': .7, 'upper_width_m': .4,
                                             'midline_low_y_m': .3} for z in m.STATIONS}}
        with patch.object(m,'measure',return_value=sample):
            result = m.compare(None,None)
        self.assertFalse(any(result['directional_witnesses'].values()))


if __name__ == '__main__':
    unittest.main()
