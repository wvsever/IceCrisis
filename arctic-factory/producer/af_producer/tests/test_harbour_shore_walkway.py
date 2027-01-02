"""Shore-access DEV design: existing pier and measured span, not a navigation test."""
import json
from pathlib import Path
import unittest

import numpy as np
from af_producer.structures import definitions as defs
from af_producer.structures.kit import Kit
from af_producer.structures.surfaces import INDEX


class HarbourShoreWalkwayTest(unittest.TestCase):
    def test_definition_and_scene_placement(self):
        made = defs.library().resolve("harbour-shore-walkway")
        self.assertEqual(made.asset, "AF-HARBOUR-001")
        self.assertEqual(made.part, "harbour_shore_walkway")
        p = made.parameters
        self.assertEqual((p.length, p.width, p.span), (10, 3.2, 6))
        self.assertEqual((p.pier, p.railing, p.road), ("trestle", "timber", "planks"))
        layout = json.loads((Path(__file__).resolve().parents[3] / "scenes" /
                             "AF-LANDSCAPE-002.layout.json").read_text())
        sites = {s["id"]: s for s in layout["structures"]["placements"]}
        pier, approach = sites["jetty-timber"], sites["timber-shore-walkway"]
        self.assertIn(made.asset, layout["structures"]["onlyPlaced"])
        self.assertEqual(approach["assetId"], made.asset)
        self.assertEqual(approach["part"], made.part)
        self.assertEqual(pier["yawDegrees"], 90)
        self.assertEqual(approach["yawDegrees"], 0)
        self.assertEqual(approach["z"], pier["z"])
        self.assertAlmostEqual(approach["x"] - p.length / 2, pier["x"] + 12)
        self.assertAlmostEqual(approach["x"] + p.length / 2, pier["x"] + 22)
        # Bridgework planks top is 9 cm above the girder-bridge datum.
        self.assertAlmostEqual(approach["y"] + p.height + .09, 1.8)
        landing = defs.library().resolve("harbour-shore-landing")
        site = sites["timber-shore-landing"]
        self.assertEqual((site["assetId"], site["part"]), (landing.asset, landing.part))
        self.assertEqual(site["yawDegrees"], 0)
        self.assertEqual(site["z"], approach["z"])
        self.assertAlmostEqual(site["x"], approach["x"] + p.length / 2)
        q = landing.parameters
        self.assertEqual(q.points[0], (0., 0., 0.))
        self.assertEqual(q.width, 1.6)
        self.assertAlmostEqual(site["y"] + q.lift, 1.8)
        self.assertAlmostEqual(site["x"] + q.points[-1][0], 515)
        self.assertAlmostEqual(site["y"] + q.lift + q.points[-1][1], 1.58)
        self.assertLessEqual(abs(q.points[-1][1]) / q.points[-1][0], q.walkGrade)

    def test_landing_geometry(self):
        made = defs.library().resolve("harbour-shore-landing")
        counts = []
        for detail in range(3):
            k = Kit(11, detail, made.part)
            made.draw(k)
            points = np.concatenate([c[0] for c in k.chunks])
            self.assertTrue(np.isfinite(points).all())
            self.assertLessEqual(np.abs(points[:, 2]).max(), .85)
            self.assertGreaterEqual(points[:, 0].max(), 1.99)
            self.assertLessEqual(points[:, 0].max(), 2.03)
            self.assertLessEqual(points[:, 0].min(), .02)
            self.assertLessEqual(points[:, 1].min(), -.9)
            counts.append(sum(len(c[6]) for c in k.chunks))
        self.assertGreater(counts[0], counts[1])
        self.assertGreaterEqual(counts[1], counts[2])

    def test_geometry_and_lods(self):
        made = defs.library().resolve("harbour-shore-walkway")
        counts = []
        for detail in range(3):
            k = Kit(11, detail, made.part)
            made.draw(k)
            points = np.concatenate([c[0] for c in k.chunks])
            self.assertTrue(np.isfinite(points).all())
            self.assertTrue(any(np.all(c[4] == INDEX["timber"]) for c in k.chunks))
            # End-wall caps protrude slightly beyond the nominal deck.
            self.assertLessEqual(np.abs(points[:, 0]).max(), 5.2)
            self.assertGreaterEqual(points[:, 0].max(), 4.95)
            self.assertLessEqual(points[:, 0].min(), -4.95)
            counts.append(sum(len(c[6]) for c in k.chunks))
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])
