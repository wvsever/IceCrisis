"""Offices, raised stations, modules and outposts made from YAML definitions. Run from producer/."""
import tempfile
import unittest
from pathlib import Path
import numpy as np
from af_producer.structures import definitions
from af_producer.structures.components import walls as w
from af_producer.structures.definitions import DefinitionError
from af_producer.structures.generators import office_block, raised_station
from af_producer.structures.kit import Kit
from af_producer.structures.surfaces import INDEX

OFFICE = """
schemaVersion: 1
id: try
generator: office-block
part: {asset: AF-OFFICE-001}
parameters: {width: 20, depth: 10, storeys: 2}
components:
  - {id: door, type: door, host: main.front, x: 5}
  - {id: rows, type: windows, host: main.front, spacing: 2.5, width: 1.2}
  - {id: wing, type: wing, position: [-14, 0, 0], width: 8, depth: 6, storeys: 1}
  - {id: side, type: windows, host: main.left, spacing: 2.0, width: 1.0}
"""
STATION = """
schemaVersion: 1
id: try
generator: raised-station
part: {asset: AF-STATION-002}
parameters: {length: 20, width: 8}
components:
  - {id: door, type: door, host: main.front, x: 5}
  - {id: other, type: hall, position: [22, 0, 0], length: 20, width: 8}
  - {id: way, type: link, from: main.right, to: other.left}
"""


def resolved(text):
    with tempfile.TemporaryDirectory() as scratch:
        Path(scratch, "try.yaml").write_text(text, encoding="utf-8"); return definitions.Library(scratch).resolve("try")


def drawn(design, detail):
    k = Kit(11, detail, design.part); design.draw(k); return k


class OfficeTest(unittest.TestCase):
    def test_rows_leave_out_what_stands_before_them(self):
        x = resolved(OFFICE); s = office_block.plan(x.parameters, x.components); self.assertEqual(s.problems, [])
        front = [o for o in s.walls["main.front"].openings if o.c.id == "rows"]; level = x.parameters.floor
        self.assertEqual(sum(o.y > level + 3 for o in front), 7)                     # the upper storey is complete
        self.assertTrue(all(abs(o.u - 5) > 1.1 for o in front if o.y < level + 3)); self.assertLess(len(front), 14)
        side = [o for o in s.walls["main.left"].openings]                            # the wing hides the middle of the ground floor
        self.assertTrue(all(abs(o.u) >= 3.5 for o in side if o.y < level + 3)); self.assertEqual(sum(o.y > level + 3 for o in side), 4)

    def test_walls_are_open_behind_their_glass(self):
        """No part of the facade runs through an opening at the two near levels, and every pane has its glass at all three."""
        x = resolved(OFFICE); s = office_block.plan(x.parameters, x.components); wall = s.walls["main.front"]; looks = x.materials
        for detail in range(3):
            k = Kit(11, detail, "wall"); w.draw(k, wall, looks, 0); at = np.linalg.inv(np.array(self.frame(wall)))
            flat = lambda name: [np.concatenate([c[0][c[6]].mean(1) @ at[:3, :3].T + at[:3, 3] for c in k.chunks if c[4][0] == INDEX[name] and np.ptp(c[0] @ at[:3, :3].T, 0)[2] < 1e-6])]
            glass, = flat("glass"); facade, = flat("facade-coating")
            for o in wall.openings:
                u0, y0, u1, y1 = o.box; inside = lambda q, e: (q[:, 0] > u0 + e) & (q[:, 0] < u1 - e) & (q[:, 1] > y0 + e) & (q[:, 1] < y1 - e)
                with self.subTest(o.key, detail=detail):
                    self.assertTrue(inside(glass, 0).any())
                    if detail < 2:
                        self.assertFalse(inside(facade, .01).any())

    def frame(self, wall):
        k = Kit()
        with wall.frame(k):
            return k.m

    def test_what_is_refused(self):
        for old, new, message in (("x: 5}", "x: 9.9}", "does not fit on main.front"), ("position: [-14, 0, 0]", "position: [-16, 0, 0]", "do not touch"), ("width: 1.2}", "width: 2.6}", "do not fit in"),
                                  ("host: main.left", "host: main.roof", "belongs on a wall"), ("x: 5}", "x: 5, position: [1, 0, 0]}", "x and storey say where"),
                                  ("{id: side, type: windows, host: main.left, spacing: 2.0, width: 1.0}", "{id: side, type: glazing, host: main.front}", "overlaps rows"),
                                  ("{id: side, type: windows, host: main.left, spacing: 2.0, width: 1.0}", "{id: side, type: door, host: main.left}", "something stands against")):
            with self.subTest(new), self.assertRaisesRegex(DefinitionError, message):
                resolved(OFFICE.replace(old, new))

    def test_piles_leave_the_ground_open(self):
        design = resolved(OFFICE.replace("storeys: 2}", "storeys: 2, floor: 1.4, foundation: {type: piles}}"))
        k = drawn(design, 1); low = [c for c in k.chunks if c[4][0] == INDEX["facade-coating"]]
        self.assertGreater(min(c[0][:, 1].min() for c in low), .9); self.assertLess(min(c[0][:, 1].min() for c in k.chunks), -2.5)

    def test_every_roof_form_closes_on_its_walls(self):
        """Each form rises above the eaves and covers the corners of the building, at every level of detail."""
        for form, pitch in (("gable", 20), ("mono", 10), ("gambrel", 50), ("hip", 25), ("mansard", 60), ("barrel", 20)):
            x = resolved(OFFICE.replace("storeys: 2}", f"storeys: 2, roof: {{form: {form}, pitch: {pitch}}}}}")); eave = office_block.plan(x.parameters, x.components).volumes["main"].eave
            for detail in range(3):
                with self.subTest(form, detail=detail):
                    top = np.concatenate([c[0] for c in drawn(x, detail).chunks]); top = top[top[:, 1] > eave - .6]
                    self.assertGreater(top[:, 1].max(), eave + .8); self.assertGreaterEqual(np.ptp(top[:, 0]), 20); self.assertGreaterEqual(np.ptp(top[:, 2]), 10)
        with self.assertRaisesRegex(DefinitionError, "a mono roof has a pitch between 3 and 22"):
            resolved(OFFICE.replace("storeys: 2}", "storeys: 2, roof: {form: mono, pitch: 40}}"))

    def test_colours_reach_their_walls(self):
        """From upperFrom on the walls have the second colour, and below it none of it."""
        design = resolved(OFFICE.replace("storeys: 2}", "storeys: 2, upperFrom: 2}\nmaterials: {facade: {tint: [0.5, 0.1, 0.1]}, upper: {tint: [0.1, 0.1, 0.5]}}")); p = design.parameters
        for detail in range(3):
            skin = [c for c in drawn(design, detail).chunks if c[4][0] == INDEX["facade-coating"]]; of = lambda tint: np.concatenate([c[0] for c in skin if np.allclose(c[3][..., :3], tint, atol=.02)])
            self.assertGreater(of((.1, .1, .5))[:, 1].min(), p.floor + 2); self.assertLess(of((.5, .1, .1))[:, 1].min(), p.floor + .5)


class StationTest(unittest.TestCase):
    def test_a_link_meets_both_halls(self):
        x = resolved(STATION); s = raised_station.plan(x.parameters, x.components); (_, a, b), = s.links
        self.assertEqual((s.problems, [round(v, 6) for v in a[:2]], [round(v, 6) for v in b[:2]]), ([], [10, 0], [12, 0]))
        turned = resolved(STATION.replace("position: [22, 0, 0],", "position: [14, 0, 14], rotation: {yaw: 90},").replace("other.left", "other.right"))
        (_, a, b), = raised_station.plan(turned.parameters, turned.components).links; np.testing.assert_allclose(b[:2], (14, 4), atol=1e-9)

    def test_what_is_refused(self):
        for old, new, message in (("position: [22, 0, 0]", "position: [18, 0, 0]", "run into each other"), ("to: other.left", "to: lab.left", "not a wall of a hall"), ("position: [22, 0, 0]", "position: [90, 0, 0]", "0.8 to 40 m"),
                                  ("host: main.front, x: 5", "host: main.right, x: 0", "front or the back"), ("length: 20, width: 8}\ncomp", "length: 20, width: 8, nose: 0}\ncomp", "nose"),
                                  ("{id: door, type: door,", "{id: door, type: entrance,", "no component type")):
            with self.subTest(new), self.assertRaisesRegex(DefinitionError, message):
                resolved(STATION.replace(old, new))

    def test_wind_blows_below(self):
        """Only legs, stairs, pipes and snow are found under the floor, and every hall stands on feet in the ground."""
        for detail in range(3):
            k = drawn(resolved(STATION), detail); skin = [c[0] for c in k.chunks if c[4][0] == INDEX["facade-coating"]]
            self.assertGreater(min(p[:, 1].min() for p in skin), 2.9); self.assertLess(min(c[0][:, 1].min() for c in k.chunks), -1)

    def test_piers_reach_down_under_every_foot(self):
        x = resolved(STATION.replace("width: 8}\ncomp", "width: 8, leg: {base: 4}}\ncomp"))
        for detail in range(3):
            low = np.concatenate([c[0] for c in drawn(x, detail).chunks if c[4][0] == INDEX["concrete"]]); self.assertAlmostEqual(low[:, 1].min(), -4, places=5)
            self.assertEqual(len(np.unique(np.round(low[low[:, 1] < -3.9][:, [0, 2]]), axis=0)) % 4, 0)

    def test_shell_faces_outwards(self):
        """Seen from the middle of the hall, no face of its walls, bevels and ends looks inwards."""
        x = resolved(STATION); s = raised_station.plan(x.parameters, x.components); h = s.halls["main"]; p = x.parameters; middle = np.array([0, (h.y0 + h.y1) / 2, 0])
        k = Kit(11, 2, "x"); raised_station.shell(k, s, h, p, {**x.materials, "roof": x.materials.crown, "belly": x.materials.crown})
        for c in k.chunks:
            if c[4][0] == INDEX["facade-coating"]:
                t = c[0][c[6]]; n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); self.assertGreater(((t.mean(1) - middle) * n).sum(1).min(), 0)


class DefinedTest(unittest.TestCase):
    def test_modules_keep_their_place_and_name(self):
        from af_producer.structures.assets import parts_of
        parts = parts_of("AF-STATION-001"); self.assertEqual([p.name for p in parts[:6]], ["module_red", "module_blue", "module_green", "module_long", "module_ground", "radome"])
        self.assertTrue(all(p.design for p in parts[:5]))

    def test_every_design_has_levels_that_agree(self):
        lib = definitions.library()
        for asset in ("AF-OFFICE-001", "AF-STATION-002"):
            for name in lib.made(asset):
                if name[-3:] != "002":                       # the second of each series; test_definitions looks at the first, the last and all others
                    continue
                with self.subTest(name):
                    self.assertEqual(definitions.levels(lib.resolve(name)), [])

    def test_series_differ_and_repeat(self):
        for series, count in (("town-office", 6), ("quay-office", 4), ("polar-station", 6), ("gabled-office", 5), ("camp-hut", 5), ("camp-cabin", 5)):
            ids = [f"{series}-{i + 1:03d}" for i in range(count)]; made = [definitions.digest(definitions.Library().resolve(i)) for i in ids[:2]]
            self.assertEqual(made, [definitions.digest(definitions.library().resolve(i)) for i in ids[:2]])
            self.assertEqual(len({definitions.digest(definitions.library().resolve(i)) for i in ids}), count)


if __name__ == "__main__":
    unittest.main()
