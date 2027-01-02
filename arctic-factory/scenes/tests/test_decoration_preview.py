"""Regression tests for geometry-backed decoration preview protection."""
import math
import unittest

from af_scenes.decoration import Disk
from af_scenes.decoration_preview import footprint_radius, reservations


class GeometryBackedPreview(unittest.TestCase):
    def test_radius_uses_origin_and_covers_offset_bounds(self):
        radius = footprint_radius({"min": [2, -1, -4], "max": [3, 10, 1]})
        self.assertEqual(radius, 5)
        for degrees in range(0, 360, 15):
            angle = math.radians(degrees)
            for x in (2, 3):
                for z in (-4, 1):
                    self.assertLessEqual(math.hypot(x * math.cos(angle) + z * math.sin(angle),
                                                   -x * math.sin(angle) + z * math.cos(angle)), radius + 1e-12)

    def test_reject_invalid_bounds(self):
        for bounds in ({"min": [0, 0, 0], "max": [0, 1, 0]},
                       {"min": [2, 0, 0], "max": [1, 1, 1]},
                       {"min": [0, 0, 0], "max": [float("inf"), 1, 1]}):
            with self.assertRaises(ValueError):
                footprint_radius(bounds)

    def test_existing_foundation_and_terrain_anchor_are_reserved(self):
        layout = {"structures": {"placements": [
            {"id": "house", "assetId": "AF-HOUSE-001", "part": "house", "x": 4, "z": 8, "fill": "ground_house"},
            {"id": "shed", "assetId": "AF-HOUSE-001", "part": "shed", "x": 20, "z": 0}
        ]}, "clearanceAnchors": [{"id": "landing", "terrainAnchor": "shore", "radiusMetres": 9}],
            "floes": {"explicit": [{"id": "existing-ice"}]}}
        sizes = {("AF-HOUSE-001", "house"): 3, ("AF-HOUSE-001", "shed"): 2,
                 ("AF-PROP-001", "ground_house"): 5}
        disks, ids = reservations(layout, lambda a, p: sizes[a, p], {"shore": [30, 2, 40]})
        self.assertEqual(disks, (Disk(4, 8, 5), Disk(20, 0, 2), Disk(30, 40, 9)))
        self.assertEqual(ids, {"house", "house-fill", "shed", "existing-ice"})
        with self.assertRaisesRegex(ValueError, "missing terrain anchor"):
            reservations(layout, lambda a, p: sizes[a, p], {})


if __name__ == "__main__":
    unittest.main()
