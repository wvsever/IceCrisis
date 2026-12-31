"""Synthetic gate tests; no generated assets or Blender required."""
import copy
import unittest
from torso_coat_review import VARIANTS, verify_atlas_pair, components, TORSO


class IntegrationGate(unittest.TestCase):
    def setUp(self):
        self.before = {
            "originalMaskSha256": "a", "resultMaskSha256": "a",
            "proposedTexels": 3, "rescuedTriangles": 2, "skippedConflicts": 1,
            "witnesses": [{"triangle": 7}, {"triangle": 9}], "addedTexels": 0,
        }
        self.after = {**copy.deepcopy(self.before), "addedTexels": 3, "resultMaskSha256": "b"}

    def test_matched_rescue(self):
        verify_atlas_pair(self.before, self.after)

    def test_witness_substitution_rejected(self):
        self.after["witnesses"][0]["triangle"] = 8
        with self.assertRaisesRegex(ValueError, "Unmatched remapped atlas witness"):
            verify_atlas_pair(self.before, self.after)

    def test_zero_witnesses_rejected(self):
        for r in (self.before, self.after):
            r.update(proposedTexels=0, rescuedTriangles=0, witnesses=[], addedTexels=0,
                     resultMaskSha256="a")
        with self.assertRaisesRegex(ValueError, "insufficient isolated witnesses"):
            verify_atlas_pair(self.before, self.after)

    def test_control_mutation_rejected(self):
        self.before["resultMaskSha256"] = "b"
        with self.assertRaisesRegex(ValueError, "control modified"):
            verify_atlas_pair(self.before, self.after)

    def test_partial_rescue_rejected(self):
        self.after["addedTexels"] = 2
        with self.assertRaisesRegex(ValueError, "insufficient isolated witnesses"):
            verify_atlas_pair(self.before, self.after)

    def test_variant_contract(self):
        self.assertEqual(list(VARIANTS.values()), [(False, True), (True, False), (True, True)])
        self.assertEqual(components(lambda v: [("prior", True)], "frost", True),
                         [("prior", True), (TORSO, True)])
        self.assertEqual(components(lambda v: [], "frost", False), [(TORSO, False)])


if __name__ == "__main__":
    unittest.main()
