import unittest
import numpy as np
from card_profile import finer_rows


class FinerCards(unittest.TestCase):
    def setUp(self):
        # The real producer anchor construction is used, not a substitute.
        import sys
        from pathlib import Path
        project = next(p for p in Path(__file__).resolve().parents if p.name == "arctic-leap")
        sys.path.insert(0, str(project.parents[1]/"3d-factory/producer"))
        from bear_groom_cards import card_rows
        self.base = card_rows
        self.p = np.array([[0,.6,.1],[0,.32,.1],[0,.5,-.1]])
        self.n = np.array([[0.,1.,0.],[0.,-1.,0.],[1.,0.,0.]])
        self.f = np.tile([0.,0.,1.], (3,1))
        self.side = np.cross(self.n,self.f)*np.cos(1.1) + self.n*np.sin(1.1)
        self.length = np.full((3,1),.05)
        self.rise = np.full((3,1),.5)
        self.width = np.full((3,1),.012)
        self.args = (self.p,self.n,self.f,self.side,self.length,self.rise,self.width,2)

    def test_narrower_tapered_cards_and_less_roll(self):
        old = self.base(*self.args)
        new = finer_rows(self.base,*self.args)
        self.assertEqual(len(old),len(new))
        def width(rows,i):
            return np.linalg.norm(rows[i+1]-rows[i],axis=1)
        np.testing.assert_allclose(width(new,0)/width(old,0),[.58,.72,.60699314],atol=.02)
        np.testing.assert_allclose(width(new,4)/width(new,0),(.65/.55)*.5)
        axis = new[1]-new[0]
        axis /= np.linalg.norm(axis,axis=1,keepdims=True)
        self.assertTrue((abs(np.sum(axis*self.n,axis=1)) < np.sin(1.1)).all())

    def test_root_margin_and_centerline(self):
        old = self.base(*self.args)
        new = finer_rows(self.base,*self.args)
        for edge in new[:2]:
            self.assertTrue((np.sum((edge-self.p)*self.n,axis=1) <= -.015*self.length[:,0]+1e-12).all())
        for i in (2,4):
            np.testing.assert_allclose((old[i]+old[i+1])*.5,(new[i]+new[i+1])*.5,atol=1e-12)
        for i in (0,2):
            for a,b,c in ((new[i],new[i+1],new[i+3]),(new[i],new[i+3],new[i+2])):
                self.assertTrue((np.linalg.norm(np.cross(b-a,c-a),axis=1)>0).all())
        np.testing.assert_array_equal(new,finer_rows(self.base,*self.args))


if __name__ == "__main__":
    unittest.main()
