"""CPU-only camera geometry tests."""
import math
import unittest
from itertools import product

from camera_presets import VIEWS, review_camera, vertical_fov


class CameraPresets(unittest.TestCase):
    bounds = ([-5, 0, -3], [5, 8, 3])

    def test_cardinal_elevations_and_turned_subject(self):
        for view, expected in (("front-elevation", (0, -1)), ("rear", (0, 1)),
                               ("right-elevation", (1, 0)), ("left-elevation", (-1, 0))):
            camera = review_camera("house", view, self.bounds)
            x, y, z = [a - b for a, b in zip(camera["position"], camera["target"])]
            self.assertAlmostEqual(y, 0)
            length = math.hypot(x, z)
            self.assertAlmostEqual(x / length, expected[0])
            self.assertAlmostEqual(z / length, expected[1])
        turned = review_camera("house", "front-elevation", self.bounds, yaw_degrees=180)
        self.assertGreater(turned["position"][2], turned["target"][2])

    def test_full_subject_framing_at_different_aspects_and_lenses(self):
        def dot(a, b):
            return sum(x * y for x, y in zip(a, b))
        def unit(v):
            return [x / math.sqrt(dot(v, v)) for x in v]
        def cross(a, b):
            return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
        for aspect in (.75, 1, 16 / 9, 2.4):
            for fov in (vertical_fov(24), vertical_fov(85)):
                for view, (_, _, scale) in VIEWS.items():
                    if scale < 1:
                        continue
                    cam = review_camera("ship", view, self.bounds, aspect=aspect, fov=fov)
                    eye = cam["position"]
                    forward = unit([a - b for a, b in zip(cam["target"], eye)])
                    right = unit(cross(forward, [0, 1, 0]))
                    up = cross(right, forward)
                    tan_y = math.tan(math.radians(fov / 2))
                    for corner in product(*zip(*self.bounds)):
                        ray = [a - b for a, b in zip(corner, eye)]
                        depth = dot(ray, forward)
                        with self.subTest(view=view, aspect=aspect, fov=fov):
                            self.assertGreater(depth, cam["near"])
                            self.assertLessEqual(abs(dot(ray, right)), depth * tan_y * aspect + 1e-5)
                            self.assertLessEqual(abs(dot(ray, up)), depth * tan_y + 1e-5)

    def test_closeup_and_overhead_are_distinct_and_deterministic(self):
        overhead = review_camera("prop", "overhead", self.bounds)
        self.assertGreater(overhead["position"][1], self.bounds[1][1])
        self.assertEqual(overhead, review_camera("prop", "overhead", self.bounds))
        near = review_camera("prop", "material-closeup", self.bounds)
        far = review_camera("prop", "far", self.bounds)
        self.assertLess(math.dist(near["position"], near["target"]), math.dist(far["position"], far["target"]))

    def test_invalid_inputs(self):
        for lens in (0, -5, float("nan"), 10000):
            with self.assertRaises(ValueError):
                vertical_fov(lens)
        for kwargs in ({"aspect": 0}, {"fov": 180}, {"minimum_eye_y": 0}):
            with self.assertRaises(ValueError):
                review_camera("prop", "front", self.bounds, **kwargs)
        with self.assertRaises(ValueError):
            review_camera("prop", "unknown", self.bounds)
