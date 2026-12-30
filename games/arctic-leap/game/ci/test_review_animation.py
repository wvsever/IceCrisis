"""Offline regression fixtures for VPT-01D review crops."""
import math
import unittest
from review_animation import project, crop_bounds


class ReviewAnimationTest(unittest.TestCase):
    def camera(self, q=(0,0,0,1)):
        return {'position':[0,0,0], 'quaternion':q, 'fov':90, 'aspect':2}

    def test_projection(self):
        x,y = project([0,0,-1], self.camera(), 200,100)
        self.assertAlmostEqual(x,100)
        self.assertAlmostEqual(y,50)
        x,y = project([1,0.5,-1], self.camera(), 200,100)
        self.assertAlmostEqual(x,150)
        self.assertAlmostEqual(y,25)
        self.assertIsNone(project([0,0,1], self.camera(), 200,100))

    def test_rotated_camera(self):
        q = (0, math.sqrt(0.5), 0, math.sqrt(0.5))
        x,y = project([-2,0,0], self.camera(q),200,100)
        self.assertAlmostEqual(x,100)
        self.assertAlmostEqual(y,50)

    def test_common_crop_and_clipping(self):
        self.assertEqual(crop_bounds([(80,80),(100,100)],200,200), ((56,56,124,124),False))
        self.assertEqual(crop_bounds([(0,0),(20,20)],200,200), ((0,0,44,44),True))
        with self.assertRaises(ValueError):
            crop_bounds([],200,200)
        with self.assertRaises(ValueError):
            crop_bounds([(1000,1000)],200,200)


if __name__ == '__main__':
    unittest.main()
