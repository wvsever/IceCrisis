import unittest
import numpy as np
from localize import witness_geometry, targets


class WitnessGeometry(unittest.TestCase):
    def test_edge(self):
        r=np.array([[0.,0.,0.],[1.,0.,0.],[0.,1.,0.]])
        p=r.copy(); p[1,0]=.25
        row=witness_geometry(r,p,np.arange(3),[0,1],"minRestEdgeLengthRatio")
        self.assertAlmostEqual(row["ratio"],.25)
        self.assertAlmostEqual(row["absoluteDelta"],-.75)

    def test_area(self):
        r=np.array([[0.,0.,0.],[1.,0.,0.],[0.,1.,0.]])
        row=witness_geometry(r,r*2,np.arange(3),[0,1,2],"maxTriangleAreaRatio")
        self.assertAlmostEqual(row["replayedMetric"],4)
        self.assertEqual(row["units"],"m2")

    def test_absolute_change(self):
        r=np.array([[0.,0.,0.],[2.,0.,0.]])
        row=witness_geometry(r,r*.25,np.arange(2),[0,1],"maxRestEdgeLengthChangeMetres")
        self.assertAlmostEqual(row["replayedMetric"],1.5)

    def test_invalid_indices(self):
        r=np.zeros((2,3))
        for ids in ([0,0],[0,2],[0,1]):
            with self.assertRaises(ValueError):
                witness_geometry(r,r,np.arange(2),ids,"minRestEdgeLengthRatio")


if __name__=="__main__":
    unittest.main()
