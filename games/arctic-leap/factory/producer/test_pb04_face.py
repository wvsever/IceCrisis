"""PB-04 focused source checks; run with the pinned Blender Python.

blender --background --python-exit-code 1 --python games/arctic-leap/factory/producer/test_pb04_face.py
"""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import numpy as np
import bear_face as face
from bear_rig import EYE, EYE_R


class FacialDetail(unittest.TestCase):
    def test_unlit_iris(self):
        size = 256
        image = face.eye_texture(size)
        self.assertEqual(image.shape, (size, size, 3))
        self.assertEqual(image.dtype, np.uint8)
        np.testing.assert_array_equal(image, face.eye_texture(size))
        y, x = (np.mgrid[:size, :size] + .5) / size * 2 - 1
        radius = np.hypot(x, y) * 90
        # The pupil includes the location of the previous painted catchlight.
        self.assertLessEqual(int(image[radius < 12].max()), 4)
        iris = image[(radius > 18) & (radius < 31)].mean(axis=0)
        self.assertGreater(iris[0], iris[1])
        self.assertGreater(iris[1], iris[2])
        self.assertGreater(float(image[(radius > 18) & (radius < 31), 0].std()), 1)
        self.assertLess(int(image.max()), 128)

    def test_cornea_envelope_and_attachment(self):
        vertices, triangles, uv, normals = face.eye()
        radius = np.linalg.norm(vertices - EYE, axis=1)
        self.assertTrue(np.isfinite(vertices).all())
        self.assertTrue(np.isfinite(normals).all())
        self.assertTrue(np.isfinite(uv).all())
        self.assertGreaterEqual(float(radius.min()), EYE_R - 1e-9)
        self.assertLessEqual(float(radius.max()), EYE_R * 1.045 + 1e-9)
        self.assertTrue((triangles >= 0).all())
        self.assertLess(int(triangles.max()), len(vertices))

    def test_nostril_interface(self):
        # Author-space nasal cavity remains shared with the skull skin field.
        q = np.array([[.0105, .66425, .6175], [-.0105, .66425, .6175],
                      [0, .700, .6175]])
        distance = face.nostril(q)
        self.assertLess(distance[0], 0)
        self.assertAlmostEqual(distance[0], distance[1])
        self.assertGreater(distance[2], 0)


if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0]])
