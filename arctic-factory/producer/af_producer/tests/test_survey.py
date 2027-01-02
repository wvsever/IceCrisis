"""The Atlantic road: its numbers can be read, its ground carries the road, and its bridges stand where the road has them."""
import hashlib, json, unittest
from pathlib import Path
import numpy as np
from af_producer import survey
from af_producer.structures import roads, skerries
from af_producer.structures.kit import Kit
from af_producer.structures.surfaces import INDEX

RECEIPT = survey.FILE.parents[1] / "receipts" / "SRC-AF-KARTVERKET-ATLANTIC-ROAD-001.json"


class SurveyTest(unittest.TestCase):
    def test_receipt_describes_the_file(self):
        r, b = json.loads(RECEIPT.read_text(encoding="utf-8")), survey.FILE.read_bytes()
        self.assertEqual((r["bytes"], r["sha256"]), (len(b), hashlib.sha256(b).hexdigest())); self.assertIn("Kartverket", r["licence"]["attribution"])

    def test_road_goes_through_its_stations(self):
        p = np.array(survey.data()["road"]["stations"]); q = survey.road(np.arange(len(p)) * 10.0)
        np.testing.assert_allclose(q[:, [0, 2, 1]], p, atol=1e-9)
        self.assertLess(np.abs(np.diff(survey.road(np.arange(0, 3240, 1.0)), axis=0)).max(), 1.1)

    def test_bridges_lie_over_low_ground(self):
        h, x0, z0, step = survey.ground()
        for i, name in enumerate(survey.BRIDGES):
            a, b = survey.bridge(i); p = survey.road(np.linspace(a + 6, b - 6, 30)); under = h[np.rint((p[:, 2] - z0) / step).astype(int), np.rint((p[:, 0] - x0) / step).astype(int)]
            self.assertLess(under.min(), 1, name); self.assertGreater((p[:, 1] - under).max(), 4, name)

    def test_deck_put_in_its_place_is_the_road_again(self):
        for i in range(len(survey.BRIDGES)):
            d, (x, z, yaw) = survey.deck(survey.bridge(i), 5), survey.place(survey.bridge(i)); c, s = np.cos(np.radians(yaw)), np.sin(np.radians(yaw)); a, b = survey.bridge(i)
            np.testing.assert_allclose(np.stack([x + c * d[:, 0] + s * d[:, 2], d[:, 1], z - s * d[:, 0] + c * d[:, 2]], 1), survey.road(np.linspace(a, b, len(d))), atol=1e-9)
            self.assertAlmostEqual(d[0, 2], 0); self.assertAlmostEqual(d[0, 0], -d[-1, 0]); self.assertLess(d[0, 0], 0)

    def test_asphalt_is_bare_and_has_no_gaps(self):
        ends = sorted([*survey.stretches(), *(tuple(float(v) for v in survey.bridge(i)) for i in range(len(survey.BRIDGES)))])
        self.assertEqual(ends[0][0], 0); self.assertEqual(ends[-1][1], 3240); self.assertTrue(all(a[1] == b[0] for a, b in zip(ends, ends[1:])))
        for draw, which in ((roads.surveyed_road, "01"), (roads.surveyed_bridge, "storseisundet")):
            for detail in range(3):
                k = Kit(1, detail, "x"); draw(k, which=which); tar = [c for c in k.chunks if c[4][0] == INDEX["asphalt"]]
                self.assertTrue(tar); self.assertEqual(max(c[5].max() for c in tar), 0); self.assertFalse(any((c[4] == INDEX["snow"]).any() for c in k.chunks))

    def test_stones_lie_on_the_banks_of_the_road(self):
        self.assertGreater(len(survey.banks()), 8)
        for i in survey.banks():
            p = survey.stones(survey.stretches()[i], 1.7); self.assertTrue((p[:, 1] > 0).all()); self.assertTrue((p[:, 1] <= survey.height(p[:, 0], p[:, 2]) + 1e-6).all())
            road = survey.road(np.arange(0, 3240, 1.0)); far = np.sqrt(((road[None, :, [0, 2]] - p[:, None][:, :, [0, 2]]) ** 2).sum(-1)).min(1); self.assertGreater(far.min(), 5.5); self.assertLess(far.max(), 30)

    def test_islands_are_white_with_a_bare_shore(self):
        x, z, y, _, masks = skerries.relief(1); snow = masks[..., 0] / 255
        self.assertGreater(np.mean(snow[y > 5] > .5), .8); self.assertEqual(snow[(y < 1.4) & (skerries.road_distance(x, z)[0] > 9)].max(), 0)

    def test_game_has_the_same_numbers(self):
        root = Path(__file__).resolve().parents[4]; self.assertEqual((root / "games/bear-left-rally/src/sim/atlantic-road.json").read_bytes(), (root / "arctic-factory/sources/measured/atlantic-road.json").read_bytes())

    def test_surroundings_have_their_receipt_and_the_game_the_same_numbers(self):
        root = Path(__file__).resolve().parents[4]; b = (root / "arctic-factory/sources/measured/atlantic-surroundings.json").read_bytes(); r = json.loads(RECEIPT.with_name("SRC-AF-KARTVERKET-ATLANTIC-SURROUNDINGS-001.json").read_text(encoding="utf-8")); d = json.loads(b)
        self.assertEqual((root / "games/bear-left-rally/src/sim/atlantic-surroundings.json").read_bytes(), b); self.assertEqual((r["bytes"], r["sha256"]), (len(b), hashlib.sha256(b).hexdigest())); self.assertIn("Kartverket", r["licence"]["attribution"]); self.assertLess(len(b), 500_000)
        self.assertEqual(d["frame"], survey.data()["frame"])                     # the same place as the road
        for g in (d["islands"], d["mountains"]):
            self.assertEqual(len(g["rows"]), g["height"]); self.assertLessEqual(max(first + 1 + len(steps) for row in g["rows"] for first, _, *steps in row), g["width"])

    def test_mountain_roads_have_their_receipts_and_the_game_the_same_numbers(self):
        root = Path(__file__).resolve().parents[4]
        for name in ("trollstigen", "ornevegen", "bergsbotn", "strynefjellsvegen", "sognefjellet", "geirangerfjord"):
            b = (root / f"arctic-factory/sources/measured/{name}.json").read_bytes(); r = json.loads(RECEIPT.with_name(f"SRC-AF-KARTVERKET-{name.upper()}-001.json").read_text(encoding="utf-8"))
            self.assertEqual((root / f"games/bear-left-rally/src/sim/{name}.json").read_bytes(), b); self.assertEqual((r["bytes"], r["sha256"]), (len(b), hashlib.sha256(b).hexdigest())); self.assertIn("Kartverket", r["licence"]["attribution"]); self.assertLess(len(b), 500_000)

    def test_vallavik_has_its_receipt_and_the_game_the_same_numbers(self):
        root = Path(__file__).resolve().parents[4]; b = (root / "arctic-factory/sources/measured/vallavik.json").read_bytes(); r = json.loads(RECEIPT.with_name("SRC-AF-KARTVERKET-VALLAVIK-001.json").read_text(encoding="utf-8"))
        self.assertEqual((root / "games/bear-left-rally/src/sim/vallavik-rv13.json").read_bytes(), b); self.assertEqual((r["bytes"], r["sha256"]), (len(b), hashlib.sha256(b).hexdigest())); self.assertLess(len(b), 500_000)
        for name in ("Kartverket", "Statens vegvesen"):
            self.assertIn(name, r["licence"]["attribution"])

    def test_hamnoy_has_its_receipt_and_the_game_the_same_numbers(self):
        root = Path(__file__).resolve().parents[4]; b = (root / "arctic-factory/sources/measured/hamnoy.json").read_bytes(); r = json.loads(RECEIPT.with_name("SRC-AF-KARTVERKET-HAMNOY-001.json").read_text(encoding="utf-8"))
        self.assertEqual((root / "games/bear-left-rally/src/sim/hamnoy.json").read_bytes(), b); self.assertEqual((r["bytes"], r["sha256"]), (len(b), hashlib.sha256(b).hexdigest())); self.assertIn("Kartverket", r["licence"]["attribution"]); self.assertLess(len(b), 500_000)
        d = json.loads(b)
        for g in (d["ground"], d["peaks"]):                                    # every piece of land lies in its row, apart from the next
            self.assertEqual(len(g["rows"]), g["height"])
            for row in g["rows"]:
                ends = [0] + [v for first, _, *steps in row for v in (first, first + len(steps) + 1)]; self.assertEqual(ends, sorted(ends)); self.assertLessEqual(ends[-1], g["width"])

    def test_ground_carries_the_road_and_leaves_the_bridges_open(self):
        x, z, y, _, masks = skerries.relief(7); at = lambda p: y[np.rint((p[:, 2] - z[0]) / skerries.CELL).astype(int), np.rint((p[:, 0] - x[0]) / skerries.CELL).astype(int)]
        s = np.arange(5, 3235, 5.0); on = np.zeros(len(s), bool); near = on.copy()
        for i in range(len(survey.BRIDGES)):
            a, b = survey.bridge(i); on |= (s > a + 12) & (s < b - 12); near |= (s > a - 3) & (s < b + 3)
        gap = survey.road(s)[:, 1] - at(survey.road(s))
        self.assertGreater(gap[~near].min(), .05); self.assertLess(gap[~near].max(), .55); self.assertGreater(gap[on].min(), .3); self.assertLess(y.min(), -10)


if __name__ == "__main__":
    unittest.main()
