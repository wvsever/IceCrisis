"""CPU-only unit tests for the opt-in decorative placement authoring aid."""
import math
import unittest

from af_scenes.decoration import Decoration, Disk, propose_cluster


class DecorationPlacement(unittest.TestCase):
    def generate(self, **overrides):
        args = dict(layer="shore-rock", seed=41, region=Disk(0, 0, 20),
                    variants=(Decoration("AF-ROCK-001", "rock_group_a", 1.0),),
                    count=12, attempts=256, reserved=(Disk(0, 0, 4),),
                    ground=lambda x, z: 2.0, max_relief=0.2, gap=0.5)
        return propose_cluster(**(args | overrides))

    def test_reproducibility_and_local_seed(self):
        first = self.generate()
        self.assertEqual(len(first), 12)
        self.generate(layer="another-layer")
        self.assertEqual(first, self.generate())
        self.assertNotEqual(first, self.generate(seed=42))

    def test_region_and_exclusion_and_separation(self):
        points = self.generate()
        for i, p in enumerate(points):
            radius = math.hypot(p["x"], p["z"])
            self.assertLessEqual(radius + 1, 20)
            self.assertGreaterEqual(radius, 5.5)
            self.assertEqual(p["y"], "ground")
            self.assertTrue(0 <= p["yawDegrees"] < 360)
            for q in points[:i]:
                self.assertGreaterEqual(math.hypot(p["x"] - q["x"], p["z"] - q["z"]), 2.5)

    def test_ground_and_bounded_attempts(self):
        for sampler in (lambda x, z: -math.inf, lambda x, z: float("nan"),
                        lambda x, z: -1.0, lambda x, z: 30 + x):
            self.assertEqual(self.generate(ground=sampler), [])
        calls = []
        self.assertEqual(self.generate(count=2, attempts=2,
                         ground=lambda x, z: calls.append((x, z)) or -1.0), [])
        self.assertLessEqual(len(calls), 18)

    def test_existing_ids_and_orientation(self):
        first = self.generate()
        result = self.generate(existing_ids=frozenset(p["id"] for p in first),
                               yaw_start=350, yaw_span=20)
        self.assertFalse({p["id"] for p in first} & {p["id"] for p in result})
        self.assertTrue(result)
        self.assertTrue(all(p["yawDegrees"] >= 350 or p["yawDegrees"] <= 10 for p in result))

    def test_invalid_configuration(self):
        for changes in (dict(attempts=4097), dict(count=-1), dict(gap=-1),
                        dict(region=Disk(0, 0, 0)), dict(variants=()), dict(layer="bad layer"),
                        dict(max_relief=float("nan"))):
            with self.assertRaises(ValueError):
                self.generate(**changes)


if __name__ == "__main__":
    unittest.main()
