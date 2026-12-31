from pathlib import Path
import sys
import unittest
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[7]/"3d-factory"/"producer"))
from bear_rig import skeleton,export_skeleton
from rig import Pose,rx
from corrective_shapes import correction,skin_points,peak_frames


class CorrectiveShapes(unittest.TestCase):
    def setUp(self):
        self.bones=export_skeleton()
        self.names=list(self.bones)
        self.up,self.down="upperarm.L","forearm.L"
        self.pivot=self.bones[self.down][0]
        self.points=np.array([self.pivot+[0.,0.,.025],self.pivot+[0.,0.,.025],
                              self.bones["head"][0]])
        self.w=np.zeros((3,len(self.names)))
        self.w[:,self.names.index(self.up)]=.5
        self.w[:,self.names.index(self.down)]=.5

    def test_rest_zero_and_protected_vertices(self):
        pose=Pose(self.bones).finish()
        delta,_=correction(self.points,self.names,self.w,self.bones,pose,[True,False,True])
        np.testing.assert_allclose(delta,0.,atol=1e-12)

    def test_flexed_joint_reduces_radial_contraction(self):
        pose=Pose(self.bones)
        for name in self.bones:
            pose.set(name,local=rx(1.0) if name==self.down else None)
        before=skin_points(self.points,self.names,self.w,self.bones,pose)
        delta,_=correction(self.points,self.names,self.w,self.bones,pose,[True,False,True])
        after=skin_points(self.points+delta,self.names,self.w,self.bones,pose)
        center=pose.pos[self.down]
        radius=np.linalg.norm(self.points[0]-self.pivot)
        self.assertGreater(np.linalg.norm(delta[0]),0.)
        self.assertLess(abs(np.linalg.norm(after[0]-center)-radius),
                        abs(np.linalg.norm(before[0]-center)-radius))
        np.testing.assert_array_equal(delta[1:],0.)

    def test_singular_pair_is_skipped(self):
        pose=Pose(self.bones)
        for name in self.bones:
            pose.set(name,local=rx(np.pi) if name==self.down else None)
        delta,_=correction(self.points,self.names,self.w,self.bones,pose,[True,False,True])
        np.testing.assert_array_equal(delta,0.)

    def test_peak_frame_selection(self):
        rest=Pose(self.bones).finish()
        flex=Pose(self.bones)
        for name in self.bones:
            flex.set(name,local=rx(.8) if name==self.down else None)
        report=peak_frames(self.bones,{"sample":[rest,flex,rest]})
        self.assertEqual(report["sample"][self.up+"/"+self.down]["frame"],1)


if __name__=="__main__":
    unittest.main()
