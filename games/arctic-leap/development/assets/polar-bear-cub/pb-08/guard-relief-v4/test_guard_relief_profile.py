"""Numerical fixtures for localized guard relief and exact root preservation."""
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
import numpy as np
from guard_relief_profile import refine,wrap


class GuardTest(unittest.TestCase):
    def fixture(self):
        p=np.array([[.07,.54,.32],[.14,.42,-.10],[.02,.05,.22],
                    [.10,.40,-.10],[.04,.68,.57]])
        n=np.array([[0.,-1.,0.],[1.,0.,0.],[0.,1.,0.],
                    [0.,-1.,0.],[0.,1.,0.]])
        rows=[]
        for i in range(4):
            center=p+np.array([0.,0.,i*.01])
            rows.extend([center+[-.002,0,0],center+[.002,0,0]])
        return np.array(rows),p,n

    def test_exact_roots_protected_regions_and_bounded_relief(self):
        rows,p,n=self.fixture()
        out,stats=refine(rows,p,n,np.zeros(3),3)
        np.testing.assert_array_equal(out[:2],rows[:2])
        np.testing.assert_array_equal(out[:,2:],rows[:,2:])
        self.assertAlmostEqual(stats["maxShortening"],.38)
        self.assertAlmostEqual(stats["maxNarrowing"],.30)
        self.assertAlmostEqual(out[-2:,0,2].mean()-p[0,2],.03*.62)
        self.assertLess(out[-2:,1,2].mean()-p[1,2],.03)

    def test_bad_geometry_rejected(self):
        rows,p,n=self.fixture()
        with self.assertRaises(ValueError):
            refine(rows[:-1],p,n,np.zeros(3),3)
        rows[3]=rows[2]
        with self.assertRaises(ValueError):
            refine(rows,p,n,np.zeros(3),3)

    def test_record_and_noop(self):
        rows,p,n=self.fixture()
        record=[]
        result=wrap(lambda *a:rows,np.zeros(3),False,record)(
            p,n,None,None,None,None,None,3)
        np.testing.assert_array_equal(result,rows)
        self.assertEqual(record[0]["changedCards"],0)
        self.assertEqual(record[0]["originalRowsSha256"],record[0]["outputRowsSha256"])


if __name__=="__main__":
    result=unittest.main(argv=[__file__],exit=False).result
    if not result.wasSuccessful():
        raise RuntimeError("Guard relief tests failed")
