"""CPU-only visual envelope checks, using synthetic geometry, not render evidence."""
import unittest

from af_scenes.settlement_footprints import axis_gap, footprint_guard, footprint_rectangle
from af_scenes.settlement_variation import redistribute


def house(name, part, x, z=0, yaw=0):
    return {"id": name, "assetId": "AF-HOUSE-001", "part": part,
            "x": x, "z": z, "y": "ground", "yawDegrees": yaw, "fill": "ground_house"}


def bounds(x, z):
    return [[-x, 0, -z], [x, 3, z]]


META = {"assetId": "AF-HOUSE-001", "units": "metres", "profile": "fixture",
        "parts": [{"part": "small", "groundFootprint": bounds(1, 1)},
                  {"part": "large", "groundFootprint": bounds(4, 1)}]}


class FootprintTests(unittest.TestCase):
    def test_signed_gap_and_rotation(self):
        first = footprint_rectangle(house("a", "small", 0), bounds(1, 1))
        second = footprint_rectangle(house("b", "large", 5), bounds(4, 1))
        self.assertAlmostEqual(axis_gap(first, second), 0)
        turned = footprint_rectangle(house("b", "large", 5, yaw=90), bounds(4, 1))
        self.assertAlmostEqual(axis_gap(first, turned), 3)
        overlap = footprint_rectangle(house("b", "large", 4), bounds(4, 1))
        self.assertLess(axis_gap(first, overlap), 0)

    def test_fixed_neighbour_blocks_wider_replacement(self):
        placements = [house("a", "small", 0), house("b", "large", 30), house("fixed", "small", 5)]
        guard = footprint_guard(placements, ["a", "b"], META, 2)
        self.assertTrue(guard(["small", "large"]))
        self.assertFalse(guard(["large", "small"]))

    def test_optimizer_does_not_introduce_overlap(self):
        placements = [house("a", "small", 0), house("b", "small", 3),
                      house("c", "large", 30), house("d", "large", 33)]
        layout = {"structures": {"placements": placements}}
        slots = ["a", "b", "c", "d"]
        _, free = redistribute(layout, slots, 10)
        guarded, report = redistribute(layout, slots, 10, house_metadata=META)
        self.assertLess(free["after"], free["before"])
        self.assertEqual(guarded, layout)
        self.assertEqual(report["swaps"], 0)

    def test_reject_incomplete_metadata(self):
        with self.assertRaises(ValueError):
            footprint_guard([house("a", "unknown", 0)], ["a"], META, 2)


if __name__ == "__main__":
    unittest.main()
