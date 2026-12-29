import unittest
import numpy as np
from whisker_geometry import build, root_on_muzzle, strand

SHIFT = np.array([0., 0., -.10])
CENTRE = np.array([0., .65, .58]) + SHIFT
SPOTS = (((.65,.58,.0018), (.645,.59,.0016)), ((.65,.581,.0017),))


def field(p):
    return np.linalg.norm((p-CENTRE)/[.035,.030,.040], axis=-1)-1


class Whiskers(unittest.TestCase):
    def test_surface_and_normal(self):
        for side in (-1, 1):
            root, n = root_on_muzzle(field, side, .65, .58, SHIFT)
            self.assertAlmostEqual(root[0], side*.035, places=7)
            np.testing.assert_allclose(n, [side,0,0], atol=1e-6)

    def test_closed_tapered_mesh(self):
        v, tri, c = strand(np.zeros(3), np.array([1.,0.,0.]), 1, .018, .00015, .12)
        self.assertEqual(len(tri), 108)
        edges = np.sort(np.concatenate([tri[:,[0,1]],tri[:,[1,2]],tri[:,[2,0]]]), axis=1)
        _, counts = np.unique(edges, axis=0, return_counts=True)
        self.assertTrue((counts == 2).all())
        normals = np.cross(v[tri[:,1]]-v[tri[:,0]],v[tri[:,2]]-v[tri[:,0]])
        self.assertTrue((np.linalg.norm(normals, axis=1)>0).all())
        volume = np.sum(v[tri[:,0]] * np.cross(v[tri[:,1]],v[tri[:,2]]))/6
        self.assertGreater(volume, 0)
        self.assertLess(np.linalg.norm(v[-3]-c[-1]), .1*np.linalg.norm(v[0]-c[0]))

    def test_reach_determinism_and_asymmetry(self):
        args = (field, SPOTS, SHIFT, lambda z: .625)
        raw, rejected = build(*args, lambda p:p)
        moved, rejected2 = build(*args, lambda p:p*1.1 + [.01,0,0])
        self.assertEqual(rejected, [])
        self.assertEqual(rejected2, [])
        self.assertEqual(len(raw), 3)
        for a,b in zip(raw,moved):
            np.testing.assert_allclose(b['vertices'], a['vertices']*1.1+[.01,0,0])
            np.testing.assert_array_equal(a['triangles'], b['triangles'])
            self.assertEqual(a['joint'],'head')
        self.assertNotEqual(raw[0]['length_parameter_m'], raw[-1]['length_parameter_m'])

    def test_reject_bad_surface_and_lip(self):
        none, bad = build(lambda p:np.ones(len(p)), SPOTS, SHIFT, lambda z:.625, lambda p:p)
        self.assertEqual(none, [])
        self.assertEqual(len(bad), 3)
        none, bad = build(field, SPOTS, SHIFT, lambda z:.65, lambda p:p)
        self.assertEqual(none, [])
        self.assertTrue(all(reason=='lip clearance' for _,reason in bad))
        with self.assertRaises(ValueError):
            root_on_muzzle(lambda p:np.full(len(p),np.nan), 1,.65,.58,SHIFT)

if __name__ == '__main__':
    unittest.main()
