"""AFR-16: physical-scale road-marking recipe and material channels."""
import unittest
import numpy as np
from af_producer.structures.surfaces import INDEX, TILE
from af_producer.structures.textures import build_surface
from af_producer.structures.textures_recipes import Grid, road_paint


class RoadPaintTest(unittest.TestCase):
    def test_append_only_index_and_dielectric_recipe(self):
        self.assertEqual(INDEX["concrete-paving"], 19)
        self.assertEqual(INDEX["road-paint"], 20)
        self.assertEqual(TILE["road-paint"], 4.0)
        for size in (128, 512):
            with self.subTest(size=size):
                a, h, rough, cavity, hold = road_paint(Grid(size, 11, 4.0))
                self.assertTrue(all(np.isfinite(v).all() for v in (a, h, rough)))
                self.assertGreater(float(a.std()), .005)
                self.assertGreater(float(rough.std()), .005)
                self.assertLess(float(np.ptp(h)), .003)
                self.assertTrue(np.all((rough >= .55) & (rough <= .93)))
                self.assertIsNone(hold)
                np.testing.assert_array_equal(a[..., 0], a[..., 1])
                np.testing.assert_array_equal(a[..., 1], a[..., 2])
                again = road_paint(Grid(size, 11, 4.0))
                for value, repeat in zip((a, h, rough), again[:3]):
                    np.testing.assert_array_equal(value, repeat)
                self.assertFalse(np.array_equal(a, road_paint(Grid(size, 12, 4.0))[0]))
                maps = build_surface("road-paint", size, 11, 4.0)
                self.assertEqual(int(maps["orm"][..., 2].max()), 0)
                self.assertEqual(int(maps["paint"].min()), 255)


if __name__ == "__main__":
    unittest.main()
