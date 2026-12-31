from pathlib import Path
import sys
import unittest
from unittest import mock
import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[7]/"3d-factory"/"producer"))
try:
    import bpy
except ImportError:
    sys.modules.update(bpy=mock.MagicMock(), mathutils=mock.MagicMock())
from bear_face import toes,paw_place
from bear_rig import skeleton
from rig import Pose,rx
from digit_rig import digit_layout,extend,digit_weights,append_controls


class DigitRig(unittest.TestCase):
    def setUp(self):
        self.base=skeleton()
        self.layout=digit_layout(toes,paw_place)
        self.bones=extend(self.base,self.layout)

    def test_inventory_mirror_and_parent(self):
        self.assertEqual(len(self.layout),20)
        for name,(a,b,parent) in self.layout.items():
            if name.endswith(".L"):
                ra,rb,rp=self.layout[name[:-1]+"R"]
                np.testing.assert_allclose(ra,a*[-1,1,1])
                np.testing.assert_allclose(rb,b*[-1,1,1])
                self.assertEqual(rp,parent[:-1]+"R")

    def test_neutral_inheritance_and_independence(self):
        p=Pose(self.base).finish()
        p.rot["fingers.L"]=rx(.2)
        old={n:p.rot[n].copy() for n in self.base}
        name="fore.digit3.L"
        end=self.layout[name][1]
        expected=p.point("fingers.L",end)
        append_controls(p,self.bones,self.layout)
        np.testing.assert_allclose(p.point(name,end),expected,atol=1e-12)
        sibling=p.point("fore.digit2.L",self.layout["fore.digit2.L"][1]).copy()
        append_controls(p,self.bones,self.layout,{name:(.25,.1)})
        self.assertGreater(np.linalg.norm(p.point(name,end)-expected),.001)
        np.testing.assert_allclose(p.point("fore.digit2.L",self.layout["fore.digit2.L"][1]),sibling)
        for n in old:
            np.testing.assert_array_equal(p.rot[n],old[n])
        with self.assertRaises(ValueError):
            append_controls(p,self.bones,self.layout,{name:(1.,0.)})

    def test_weight_transfer_preserves_mass_and_slots(self):
        names=list(self.base)
        name="fore.digit3.L"
        a,b,parent=self.layout[name]
        points=np.array([b,b,a,self.base["body"][0]])
        w=np.zeros((4,len(names)))
        w[:,names.index(parent)]=.8
        w[:,names.index("body")]=.2
        w[1,names.index(parent)]=.5
        w[1,names.index("head")]=.15
        w[1,names.index("chest")]=.15
        new,out,_=digit_weights(points,names,w,self.layout,[True,False,True,True])
        self.assertGreater(out[0,new.index(name)],0.)
        np.testing.assert_allclose(out[:,new.index(parent)]+out[:,len(names):].sum(1),w[:,names.index(parent)])
        np.testing.assert_array_equal(out[1:,:len(names)],w[1:])
        self.assertTrue((np.count_nonzero(out,axis=1)<=4).all())
        np.testing.assert_allclose(out.sum(axis=1),1.)


if __name__=="__main__":
    unittest.main()
