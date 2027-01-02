"""The existing packed mask is decoded before vertex interpolation."""
import unittest
import numpy as np
from af_producer.structures.surfaces import INDEX
from af_producer.structures.surface_conditions import water_exposure


class SurfaceConditionsTest(unittest.TestCase):
    def test_every_packed_code_respects_land_bit_and_level(self):
        mask = np.zeros((256, 4), dtype=np.uint8)
        mask[:, 2] = np.arange(256, dtype=np.uint8)
        mask[:, 3] = INDEX["concrete-paving"]
        normals = np.tile([0, 1, 0], (256, 1))
        actual = water_exposure(mask, normals)
        np.testing.assert_array_equal(actual[1::2], np.zeros(128, dtype=np.float32))
        np.testing.assert_allclose(actual[::2], np.arange(128, dtype=np.float32) / 127)
        self.assertEqual(actual.dtype, np.float32)

    def test_overloaded_masks_are_not_water_exposure(self):
        mask = np.zeros((6, 4), dtype=np.uint8)
        mask[:, 2] = 254
        mask[:, 3] = [INDEX[n] for n in ("glass", "ice", "snow", "metal", "metal", "metal")]
        normals = np.array([[0, 1, 0]] * 3 + [[1, 0, 0], [1, .449, 0], [0, .45, 0]])
        np.testing.assert_array_equal(water_exposure(mask, normals), [0, 0, 0, 0, 0, 1])
