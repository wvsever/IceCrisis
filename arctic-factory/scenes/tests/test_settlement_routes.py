"""Synthetic CPU fixtures for candidate corridor planning, not render evidence."""
import unittest
from af_scenes.settlement_routes import plan, point_distance


class SettlementRoutes(unittest.TestCase):
    def test_flat_route_is_deterministic(self):
        kwargs = dict(ground=lambda x, z: 2, step=1, margin=3)
        route = plan((0, 0), (6, 0), **kwargs)
        self.assertEqual(route, plan((0, 0), (6, 0), **kwargs))
        self.assertEqual(route["horizontalLengthMetres"], 6)
        self.assertTrue(all(s["suggestion"] == "walkway-review" for s in route["segments"]))

    def test_detour_avoids_footprint(self):
        rect = ((2, -1), (4, -1), (4, 1), (2, 1))
        route = plan((0, 0), (6, 0), ground=lambda x, z: 2,
                     rectangles=(rect,), step=1, margin=4)
        self.assertGreater(route["horizontalLengthMetres"], 6)
        self.assertTrue(all(point_distance((x, z), rect) >= 0.8 for x, _, z in route["points"]))

    def test_steeper_route_needs_stair_review(self):
        route = plan((0, 0), (4, 0), ground=lambda x, z: 2 + .3 * x,
                     step=1, margin=0)
        self.assertTrue(all(s["suggestion"] == "stairs-review" for s in route["segments"]))

    def test_no_route_over_water_or_cliff(self):
        for ground in (lambda x, z: -1 if 2 <= x <= 3 else 2,
                       lambda x, z: 5 if x >= 2 else 1):
            self.assertIsNone(plan((0, 0), (4, 0), ground=ground, step=1, margin=2))

    def test_invalid_grid(self):
        with self.assertRaises(ValueError):
            plan((0, 0), (5, 0), ground=lambda x, z: 2, step=2)
        with self.assertRaises(ValueError):
            plan((0, 0), (200, 200), ground=lambda x, z: 2, step=.5)


if __name__ == "__main__":
    unittest.main()
