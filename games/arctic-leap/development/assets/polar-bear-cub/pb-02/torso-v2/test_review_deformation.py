import unittest
import numpy as np
from review_deformation import region_indices, frames


class DeformationWindows(unittest.TestCase):
    def test_rest_window_and_remap(self):
        points=np.array([[0,-.05,.5],[1,-.05,.5],[0,-.05,.6],
                         [0,.3,.5],[1,.3,.5],[0,.3,.6]])
        ids,faces,edges=region_indices(points,np.array([[3,4,5],[0,1,2]]),(.02,.18,.38,.72))
        np.testing.assert_array_equal(ids,[0,1,2])
        np.testing.assert_array_equal(faces,[[0,1,2]])
        self.assertEqual(len(edges),3)

    def test_empty_window_rejected(self):
        with self.assertRaises(ValueError):
            region_indices(np.zeros((3,3)),np.array([[0,1,2]]),(.02,.18,.38,.72))

    def test_sample_endpoints(self):
        np.testing.assert_allclose(frames(1,3),[1,2,3])
        self.assertEqual(len(frames(1,3.5)),4)
        with self.assertRaises(ValueError):
            frames(0,200)


if __name__=="__main__":
    unittest.main()
