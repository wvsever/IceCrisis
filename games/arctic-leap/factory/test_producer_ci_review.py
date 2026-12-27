"""Fail closed on mismatched or incomplete parallel producer evidence."""
import copy
import hashlib
import json
import unittest

from producer_ci_review import combine


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.specs = {"bear": "model", "ice": "material"}
        self.raw = json.dumps({
            "failures": {}, "notProduced": [], "selection": {"bear": "a", "ice": "b"},
            "assets": [{"id": a, "kind": k, "revision": r, "structuralValidation": True}
                       for a, k, r in (("bear", "model", "a"), ("ice", "material", "b"))]
        }).encode()
        self.source = {"head": "head", "productionReportSHA256": hashlib.sha256(self.raw).hexdigest(),
                       "notReviewed": [], "publishedInIsolation": ["bear", "ice"],
                       "sourceVerified": ["bear"], "scene": None,
                       "artisticAcceptance": False, "runtimeAcceptance": False, "releaseReady": False}
        self.scene = dict(self.source, sourceVerified=[], scene={"images": 4, "packageBytes": 100})

    def test_complete(self):
        result = combine("head", self.raw, self.source, self.scene, self.specs)
        self.assertEqual(result["sourceVerified"], ["bear"])
        self.assertEqual(result["scene"], self.scene["scene"])
        self.assertFalse(result["releaseReady"])

    def test_invalid_reviews(self):
        cases = [
            ("source", "head", "old"), ("scene", "productionReportSHA256", "wrong"),
            ("source", "sourceVerified", []), ("source", "sourceVerified", ["bear", "bear"]),
            ("scene", "publishedInIsolation", ["bear", "bear"]), ("scene", "notReviewed", ["ice"]),
            ("scene", "scene", None), ("scene", "scene", {"images": 0, "packageBytes": 100}),
            ("source", "releaseReady", True), ("scene", "sourceVerified", ["bear"]),
        ]
        for stage, key, value in cases:
            with self.subTest(stage=stage, key=key, value=value):
                source, scene = copy.deepcopy(self.source), copy.deepcopy(self.scene)
                (source if stage == "source" else scene)[key] = value
                with self.assertRaises(ValueError):
                    combine("head", self.raw, source, scene, self.specs)

    def test_partial_inventory(self):
        production = json.loads(self.raw)
        production["assets"].pop()
        raw = json.dumps(production).encode()
        digest = hashlib.sha256(raw).hexdigest()
        with self.assertRaises(ValueError):
            combine("head", raw, dict(self.source, productionReportSHA256=digest),
                    dict(self.scene, productionReportSHA256=digest), self.specs)


if __name__ == "__main__":
    unittest.main()
