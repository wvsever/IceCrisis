import unittest

from af_scenes.settlement_candidate import append_candidate, propose, NAME


class SettlementCandidateTests(unittest.TestCase):
    def test_preserve_collection_and_authored_placement(self):
        raw = {"sceneId": "AF-LANDSCAPE-002", "structures": {
            "collections": [{"id": "houses"}], "placements": [{"id": "church"}],
            "onlyPlaced": ["AF-HOUSE-002"]}}
        placement = {"id": NAME, "assetId": "AF-HARBOUR-001"}
        candidate = append_candidate(raw, placement)
        self.assertEqual(candidate["structures"]["collections"], raw["structures"]["collections"])
        self.assertEqual(candidate["structures"]["placements"], [{"id": "church"}, placement])
        self.assertEqual(candidate["structures"]["onlyPlaced"], ["AF-HOUSE-002", "AF-HARBOUR-001"])
        self.assertEqual(len(raw["structures"]["placements"]), 1)
        with self.assertRaises(ValueError):
            append_candidate(candidate, placement)

    def test_real_route_contract_on_synthetic_flat_ground(self):
        trials = (((0, 0), (6, 0)),)
        attempts, route, definition, placement = propose(lambda x, z: 2, (), trials)
        self.assertEqual(attempts[0]["status"], "candidate")
        self.assertEqual(route["horizontalLengthMetres"], 6)
        self.assertIn("generator: settlement-pedestrian", definition)
        self.assertEqual(placement["y"], 2)

    def test_water_does_not_force_candidate(self):
        attempts, route, definition, placement = propose(lambda x, z: -1, (), (((0, 0), (6, 0)),))
        self.assertEqual(attempts[0]["status"], "no-route")
        self.assertEqual((route, definition, placement), (None, None, None))
