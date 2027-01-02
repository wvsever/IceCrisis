"""AFR-16: deterministic resurfacing colour, not road geometry or physics."""
import unittest
import numpy as np
from af_producer.structures import roads
from af_producer.structures.kit import Kit
from af_producer.structures.surfaces import INDEX


class ResurfacingTest(unittest.TestCase):
    def test_sparse_bounded_continuous_chainage_field(self):
        station = np.linspace(0, 640, 6401)
        factor = roads._resurfacing_factor(station)
        self.assertTrue(np.all(np.isfinite(factor)))
        self.assertGreaterEqual(float(factor.min()), .84 - 1e-12)
        self.assertEqual(float(factor.max()), 1.)
        self.assertLess(float(factor.min()), .94)
        self.assertGreater(float(np.mean(factor == 1)), .5)
        self.assertLess(float(np.max(np.abs(np.diff(factor)))), .01)
        np.testing.assert_array_equal(factor, roads._resurfacing_factor(station))
        np.testing.assert_array_equal(roads._resurfacing_factor(np.arange(0, 641, 64)), 1.)
        # Independently generated pieces sample the same global station field.
        np.testing.assert_array_equal(factor[1000:3001], roads._resurfacing_factor(station[1000:3001]))

    def test_only_asphalt_tint_changes(self):
        for detail, step in enumerate((2.5, 5., 10.)):
            with self.subTest(detail=detail):
                x = np.arange(0., 180. + step, step)
                line = np.stack([x, x * 0, x * 0], axis=1)
                k = Kit(11, detail, "road-fixture")
                with k.at((13, 2, 9), yaw=30):
                    roads._carriageway(k, line, 3.38)
                    before = [tuple(v.copy() for v in chunk) for chunk in k.chunks]
                    roads._apply_resurfacing(k, 0, line, x)
                    changed = False
                    for old, new in zip(before, k.chunks):
                        for index in (0, 1, 2, 4, 5, 6):
                            np.testing.assert_array_equal(old[index], new[index])
                        np.testing.assert_array_equal(old[3][:, 3], new[3][:, 3])
                        if np.all(old[4] == INDEX["asphalt"]):
                            self.assertTrue(np.all(new[3][:, :3] <= old[3][:, :3]))
                            changed |= not np.array_equal(old[3], new[3])
                        else:
                            np.testing.assert_array_equal(old[3], new[3])
                    self.assertTrue(changed)


if __name__ == "__main__":
    unittest.main()
