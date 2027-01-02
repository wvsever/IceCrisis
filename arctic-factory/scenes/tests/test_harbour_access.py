"""CPU-only synthetic tests for dock-to-shore terrain profiles."""
import json
import unittest
from af_scenes.harbour_access import profile, review


class HarbourAccessTest(unittest.TestCase):
    def site(self, yaw=90):
        return {"x": 500, "z": -2984, "y": 0, "yawDegrees": yaw}

    def test_world_transform_and_height(self):
        result = profile(self.site(), shore_end=15, deck=1.8, ground=lambda x, z: 2.8)
        centre = result["lanes"][1]["deckEnd"]
        self.assertEqual((centre["x"], centre["z"]), (515, -2984))
        self.assertEqual(centre["terrainMinusDeckMetres"], 1.)
        self.assertEqual(result["lanes"][0]["deckEnd"]["z"], -2983.2)
        self.assertEqual(len(result["lanes"][1]["samples"]), 29)
        self.assertEqual(result["lanes"][1]["samplesAboveDeckByHalfMetreAshore"], 25)
        straight = profile(self.site(0), shore_end=15, deck=1.8, ground=lambda x, z: 2)
        self.assertEqual(straight["lanes"][1]["deckEnd"]["z"], -2969)

    def test_missing_terrain_serializes_without_infinity(self):
        result = profile(self.site(), shore_end=15, deck=1.8, ground=lambda x, z: float("-inf") if x >= 515 else 1.8)
        self.assertEqual(result["lanes"][1]["missingTerrainSamplesAshore"], 25)
        self.assertIsNone(result["lanes"][1]["deckEnd"]["terrainHeightMetres"])
        json.dumps(result, allow_nan=False)

    def test_grade_and_determinism(self):
        args = dict(shore_end=15, deck=1.8, ground=lambda x, z: 1.8 + (x - 515) * .2)
        a = profile(self.site(), **args)
        self.assertEqual(a, profile(self.site(), **args))
        self.assertEqual(a["lanes"][1]["samples"][1]["gradeFromPrevious"], .2)

    def test_wrong_scene_rejected(self):
        with self.assertRaises(ValueError):
            review({"sceneId": "other"}, lambda x, z: 0, "test")
