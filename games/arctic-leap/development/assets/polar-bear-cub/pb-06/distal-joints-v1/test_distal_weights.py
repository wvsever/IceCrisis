from pathlib import Path
import sys
import unittest
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[7]/"3d-factory"/"producer"))
from bear_rig import skeleton
from distal_weights import correct, regions, skin_points, area_metrics


class DistalWeights(unittest.TestCase):
    def setUp(self):
        self.bones = skeleton()
        self.names = list(self.bones)

    def test_pair_mass_and_toe_preserved_at_joint(self):
        p = np.array([self.bones["paw.L"][0],self.bones["foot.R"][0]])
        w = np.zeros((2,len(self.names)))
        for k, pair in enumerate((("forearm.L","paw.L","fingers.L"),("shin.R","foot.R","toes.R"))):
            w[k,[self.names.index(n) for n in pair]] = [.7,.1,.2]
        out, report = correct(p,self.names,w,self.bones,[True,True])
        self.assertEqual(report["FL"]["changed_vertices"],1)
        self.assertEqual(report["HR"]["changed_vertices"],1)
        for k, pair in enumerate((("forearm.L","paw.L","fingers.L"),("shin.R","foot.R","toes.R"))):
            np.testing.assert_allclose(out[k,[self.names.index(n) for n in pair]],[.4,.4,.2])
        np.testing.assert_allclose(out.sum(axis=1),1.)
        np.testing.assert_array_equal(out,correct(p,self.names,w,self.bones,[True,True])[0])

    def test_protected_rows_and_full_slots(self):
        p = np.array([self.bones["paw.L"][0],self.bones["paw.L"][0],
                      self.bones["fingers.L"][0],self.bones["head"][0]])
        w = np.zeros((4,len(self.names)))
        w[:,self.names.index("forearm.L")] = .7
        for n in ("body","chest","head"):
            w[:,self.names.index(n)] = .1
        out, report = correct(p,self.names,w,self.bones,[True,False,True,True])
        np.testing.assert_array_equal(out,w)
        self.assertEqual(report["FL"]["skipped_export_or_slots"],1)

    def test_mask_mirrors_and_excludes_midline(self):
        p = np.array([self.bones["paw.L"][0],self.bones["paw.R"][0],[0,.09,.05]])
        data = {key:mask for key,_,_,mask,_ in regions(p,self.bones)}
        np.testing.assert_allclose(data["FL"],data["FR"][[1,0,2]])
        self.assertEqual(data["FL"][2],0.)
        self.assertEqual(data["FR"][2],0.)

    def test_area_measurement_identity_and_compression(self):
        from rig import Pose
        v = np.array([[0.,0.,0.],[1.,0.,0.],[0.,1.,0.]])
        w = np.ones((3,1))
        p = Pose(self.bones).finish()
        np.testing.assert_allclose(skin_points(v,["root"],w,self.bones,p),v)
        tri = np.array([[0,1,2]])
        self.assertEqual(area_metrics(v,v,tri)["min_area_ratio"],1.)
        self.assertAlmostEqual(area_metrics(v,v*[.5,1,1],tri)["min_area_ratio"],.5)


if __name__ == "__main__":
    unittest.main()
