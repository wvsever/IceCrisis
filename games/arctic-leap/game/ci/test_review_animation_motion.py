import copy
import unittest
from review_animation_motion import check_motion, PAWS


def fixture():
    def frame(tick, x):
        key = f"animation-locomotion-{tick:05d}"
        joints = [{"name": n, "world": [x if n == "toes.L" else 0, 0, 0],
                   "floeLocal": {"x": x if n == "toes.L" else 0, "z": 0}} for n in PAWS]
        contacts = [{"joint": j["name"], "supported": True, "x": j["world"][0], "z": 0,
                     "clearanceMetres": -.022, "shade": .6} for j in joints]
        return {"id": key, "tick": tick, "sha256": str(tick)*64,
                "frame": {"camera": {"tick": tick, "diagnostic": {"view": "left", "pose": {"mode": "metrics", "pawContacts": contacts}}},
                          "animation": {"tick": tick, "time": tick/60, "supportFloe": 0, "joints": joints}}}
    a, b = frame(1, 0), frame(2, .02)
    pair = {k: {field: c[field] for field in ("id", "tick", "sha256")} for k, c in (("from", a), ("to", b))}
    pair.update(supportFloe=0, pawContacts=[{"joint": n, "status": "contact-proxy",
                    "slideMetres": .02 if n == "toes.L" else 0, "flagged": n == "toes.L"} for n in PAWS])
    motion = {"schema": 1, "status": "screened-for-review",
              "thresholds": {"contactClearanceMetres": .025, "contactShadeMinimum": .1,
                             "slideMetresPerTick": .012, "renderTimeToleranceSeconds": .00001},
              "pairs": [pair], "skipped": [], "indicators": {"comparableContactPairs": 4, "slidingCandidates": 1}}
    run = {"checkout": "a"*40, "settings": {"diagnosticView": "left", "diagnosticPose": "metrics", "model": {}, "backend": "webgpu"},
           "captures": [a, b], "motionAnalysis": motion}
    index = {"diagnosticView": "left", "profile": "locomotion-side-left", "motionAnalysis": copy.deepcopy(motion)}
    return run, index


class MotionReviewTest(unittest.TestCase):
    def test_candidate(self):
        run, index = fixture()
        result = check_motion(run, index)
        self.assertEqual(result["byJoint"]["toes.L"], 1)
        self.assertEqual(result["candidates"][0]["disposition"], "REQUIRES_VISUAL_REVIEW")

    def test_rejects_pair_substitution(self):
        run, index = fixture()
        run["motionAnalysis"]["pairs"][0]["from"]["sha256"] = "b"*64
        index["motionAnalysis"] = copy.deepcopy(run["motionAnalysis"])
        with self.assertRaisesRegex(ValueError, "pair original"):
            check_motion(run, index)

    def test_rejects_manipulated_sliding_value(self):
        run, index = fixture()
        run["motionAnalysis"]["pairs"][0]["pawContacts"][2]["slideMetres"] = .9
        index["motionAnalysis"] = copy.deepcopy(run["motionAnalysis"])
        with self.assertRaisesRegex(ValueError, "sliding candidate"):
            check_motion(run, index)

    def test_rejects_missing_pair(self):
        run, index = fixture()
        run["motionAnalysis"]["pairs"] = []
        index["motionAnalysis"] = copy.deepcopy(run["motionAnalysis"])
        with self.assertRaisesRegex(ValueError, "interval inventory"):
            check_motion(run, index)


if __name__ == "__main__":
    unittest.main()
