"""CPU-only tests for review-only settlement variation."""
from collections import Counter
from copy import deepcopy
import unittest

from af_scenes.settlement_variation import redistribute


def sample():
    return {"structures": {"placements": [
        {"id": f"h-{i}", "assetId": "AF-HOUSE-001", "part": colour,
         "x": i * 10, "z": 0, "y": "ground", "yawDegrees": 90,
         "fill": "ground_house"}
        for i, colour in enumerate(("red", "red", "blue", "blue"))
    ]}, "clearanceAnchors": [{"id": "keep"}]}


class SettlementVariation(unittest.TestCase):
    def test_strict_improvement_and_inventory(self):
        layout = sample()
        initial = deepcopy(layout)
        slots = ["h-0", "h-1", "h-2", "h-3"]
        candidate, report = redistribute(layout, slots, 15)
        self.assertEqual(layout, initial)
        self.assertGreater(report["before"], report["after"])
        self.assertEqual(report["after"], 0)
        old = layout["structures"]["placements"]
        new = candidate["structures"]["placements"]
        self.assertEqual(Counter(p["part"] for p in old), Counter(p["part"] for p in new))
        self.assertEqual([{k: v for k, v in p.items() if k != "part"} for p in old],
                         [{k: v for k, v in p.items() if k != "part"} for p in new])
        self.assertEqual(candidate["clearanceAnchors"], layout["clearanceAnchors"])
        self.assertEqual(redistribute(layout, slots[::-1], 15), (candidate, report))

    def test_no_forced_change_if_already_diverse(self):
        candidate, report = redistribute(sample(), ["h-1", "h-2"], 15)
        self.assertEqual(candidate, sample())
        self.assertEqual(report["swaps"], 0)

    def test_reject_incompatible_sites_and_invalid_radius(self):
        for slots in (["h-1", "h-1"], ["h-1", "missing"]):
            with self.assertRaises(ValueError):
                redistribute(sample(), slots)
        with self.assertRaises(ValueError):
            redistribute(sample(), ["h-0", "h-1"], float("nan"))
        layout = sample()
        layout["structures"]["placements"][1]["fill"] = "ground_hall"
        with self.assertRaises(ValueError):
            redistribute(layout, ["h-0", "h-1"])


if __name__ == "__main__":
    unittest.main()
