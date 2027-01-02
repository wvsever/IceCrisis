"""Evaluate the actual arithmetic graph without importing bpy."""
import math
import operator
import unittest

from af_producer.air_column import air_between, ray_air_between

OPS = {"EXPONENT": math.exp, "MULTIPLY": operator.mul, "ADD": operator.add,
       "SUBTRACT": operator.sub, "DIVIDE": operator.truediv, "MINIMUM": min,
       "MAXIMUM": max, "LESS_THAN": operator.lt}


def evaluate(operation, *args):
    return OPS[operation](*args)


def reference(a, b, scale):
    # Independent midpoint integration, not the analytic expression under test.
    n = 20000
    return sum(math.exp(-max(0, a + (b - a) * (i + 0.5) / n) / scale)
               for i in range(n)) / n


class AirColumn(unittest.TestCase):
    def test_reference_and_reversal(self):
        for scale in (15, 85, 650, 1100, 1e7):
            for a, b in ((-40, -2), (-10, 30), (0, 900), (3, 250),
                         (220, 1000), (250, 250), (85, 85.000001)):
                with self.subTest(scale=scale, a=a, b=b):
                    actual = air_between(evaluate, a, b, scale)
                    self.assertTrue(0 <= actual <= 1)
                    self.assertAlmostEqual(actual, reference(a, b, scale), delta=2e-6)
                    self.assertEqual(actual, air_between(evaluate, b, a, scale))

    def test_horizontal_and_below_datum(self):
        self.assertEqual(air_between(evaluate, -300, -10, 15), 1)
        self.assertAlmostEqual(air_between(evaluate, 100, 100, 85), math.exp(-100 / 85))

    def test_reconstruct_camera_and_bounce_endpoint(self):
        for hit, origin, distance in ((3, 220, 1000), (300, 3, 600), (-10, 20, 200), (250, 250, 50)):
            with self.subTest(hit=hit, origin=origin):
                direction = (origin - hit) / distance
                actual = ray_air_between(evaluate, hit, direction, distance, 85)
                self.assertAlmostEqual(actual, reference(origin, hit, 85), delta=2e-6)
        self.assertAlmostEqual(ray_air_between(evaluate, 250, 0, 0, 85), math.exp(-250 / 85))
