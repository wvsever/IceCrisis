import unittest

from af_scenes.settlement_route_definition import convert


class RouteDefinitionTests(unittest.TestCase):
    def test_origin_and_height_preserved(self):
        report = {"route": {"points": [[100, 8, -200], [102, 8.2, -200], [102, 9.2, -198]]}}
        definition, placement = convert(report, "village-path")
        self.assertIn("[[0, 0, 0], [2, 0.2, 0], [2, 1.2, 2]]", definition)
        self.assertEqual((placement["x"], placement["y"], placement["z"], placement["yawDegrees"]),
                         (100, 8, -200, 0))
        self.assertEqual(placement["part"], "village_path")

    def test_reject_invalid_routes(self):
        for report in ({"route": None}, {"route": {"points": [[0, 0, 0], [1, 2, 0]]}}):
            with self.assertRaises(ValueError):
                convert(report, "village-path")
        with self.assertRaises(ValueError):
            convert({"route": {"points": [[0, 0, 0], [2, 0, 0]]}}, "../bad")
