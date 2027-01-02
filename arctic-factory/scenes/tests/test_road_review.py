"""AFR-16: fixed, physically scaled photographic review cameras; no gameplay changes."""
import json
import math
import sys
import unittest
from pathlib import Path

FACTORY = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(FACTORY / "scenes"), str(FACTORY / "contracts"), str(FACTORY / "producer")]
from af_scenes.clearance import camera_clearance_limits  # noqa: E402
from af_producer.structures.landmark import grade  # noqa: E402


def layout(number):
    return json.loads((FACTORY / "scenes" / f"AF-LANDSCAPE-{number}.layout.json").read_text(encoding="utf-8"))


class RoadReviewCameras(unittest.TestCase):
    def check_views(self, scene, prefix, surface_y):
        cameras = {c["id"]: c for c in scene["cameras"]}
        self.assertEqual(len(cameras), len(scene["cameras"]))
        views = {k: cameras[f"{prefix}-{k}"] for k in ("pedestrian", "driver", "detail", "overhead")}
        for c in views.values():
            self.assertTrue(all(math.isfinite(x) for x in c["position"] + c["target"]))
            self.assertGreater(math.dist(c["position"], c["target"]), 1)
            self.assertLess(c["near"], c["far"])
            self.assertTrue(all(lo <= p <= hi for lo, p, hi in zip(scene["extent"]["min"], c["position"], scene["extent"]["max"])))
        for key, low, high in (("pedestrian", 1.4, 1.9), ("driver", 1.0, 1.4), ("detail", .3, .8)):
            x, y, z = views[key]["position"]
            self.assertLessEqual(low, y - surface_y(x, z))
            self.assertLessEqual(y - surface_y(x, z), high)
        overhead = views["overhead"]
        dx, dy, dz = (p - t for p, t in zip(overhead["position"], overhead["target"]))
        self.assertGreater(dy, 50)
        self.assertLess(math.hypot(dx, dz) / dy, .05)
        return views

    def test_low_review_clearance_is_scoped_and_respects_near_plane(self):
        for number, prefix in (("006", "office-parking"), ("007", "road")):
            scene = layout(number)
            cameras = {c["id"]: c for c in scene["cameras"]}
            scene_id = scene["sceneId"]
            self.assertEqual(camera_clearance_limits(scene_id, cameras[f"{prefix}-driver"]), (1.0, 1.0))
            detail = cameras[f"{prefix}-detail"]
            self.assertEqual(camera_clearance_limits(scene_id, detail), (.45, .45))
            self.assertEqual(camera_clearance_limits(scene_id, {**detail, "near": .3}), (.45, .6))
            self.assertEqual(camera_clearance_limits("AF-LANDSCAPE-001", detail), (1.5, 1.0))
            self.assertEqual(camera_clearance_limits(scene_id, cameras[f"{prefix}-pedestrian"]), (1.5, 1.0))

    def test_parking_review_views(self):
        scene = layout("006")
        parking = next(p for p in scene["structures"]["placements"] if p["id"] == "parking")
        views = self.check_views(scene, "office-parking", lambda x, z: parking["y"] + float(grade(x - parking["x"], z - parking["z"])))
        for c in views.values():
            for point in (c["position"], c["target"]):
                self.assertLessEqual(abs(point[0] - parking["x"]), 31)
                self.assertLessEqual(-25, point[2] - parking["z"])
                self.assertLessEqual(point[2] - parking["z"], 19)

    def test_atlantic_road_review_views(self):
        scene = layout("007")
        survey = json.loads((FACTORY / "sources" / "measured" / "atlantic-road.json").read_text(encoding="utf-8"))
        x, z, y = survey["road"]["stations"][20]
        views = self.check_views(scene, "road", lambda x, z: y)
        self.assertEqual(views["driver"]["position"][:1] + views["driver"]["position"][2:], [x, z])
        for c in views.values():
            self.assertLess(math.hypot(c["position"][0] - x, c["position"][2] - z), 4)


if __name__ == "__main__":
    unittest.main()
