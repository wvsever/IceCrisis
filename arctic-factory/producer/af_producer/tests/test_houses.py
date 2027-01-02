"""The house generator and the definitions in definitions/structures/buildings/houses. Run from producer/."""
import unittest
import numpy as np
from af_producer.structures import definitions as defs
from af_producer.structures.generators.house import House
from af_producer.structures.kit import Kit
from af_producer.tests.test_definitions import Case

# What the Python functions drew before definitions took these parts over: chunks, points, sum of all coordinates, bounds.
BEFORE = {
    ("greenland_small_red", 0): (2939, 41534, 367549.89, (-5.003, -3.0, -7.572), (7.523, 8.554, 5.926)),
    ("greenland_small_red", 1): (605, 4406, 38011.98, (-5.746, -3.0, -7.759), (7.943, 8.554, 6.547)),
    ("greenland_small_red", 2): (230, 1317, 11330.59, (-5.605, -3.0, -7.595), (7.965, 8.314, 6.521)),
    ("greenland_small_blue", 0): (2710, 37407, 332641.29, (-6.945, -3.0, -6.838), (6.441, 8.284, 5.662)),
    ("greenland_small_blue", 1): (524, 3873, 33831.51, (-7.384, -3.0, -7.308), (6.976, 8.284, 5.871)),
    ("greenland_small_blue", 2): (199, 1222, 10576.23, (-7.249, -3.0, -7.229), (6.981, 7.924, 5.885)),
    ("greenland_small_yellow", 0): (3439, 46413, 407394.37, (-7.389, -3.0, -5.608), (6.865, 9.005, 7.423)),
    ("greenland_small_yellow", 1): (631, 4376, 38434.17, (-7.201, -3.0, -5.82), (6.755, 9.005, 7.783)),
    ("greenland_small_yellow", 2): (249, 1374, 12135.50, (-7.331, -3.0, -5.916), (6.816, 8.645, 7.815)),
    ("greenland_small_green", 0): (3090, 45626, 398323.33, (-5.047, -3.0, -10.122), (7.079, 8.19, 5.7)),
    ("greenland_small_green", 1): (548, 4237, 37078.82, (-5.552, -3.0, -9.852), (7.679, 8.19, 6.373)),
    ("greenland_small_green", 2): (246, 1415, 12388.99, (-5.563, -3.0, -9.812), (7.546, 7.95, 6.352)),
    ("greenland_large", 0): (7045, 69157, 917479.09, (-10.227, -3.2, -12.114), (10.723, 11.656, 7.974)),
    ("greenland_large", 1): (1001, 7383, 96687.60, (-10.966, -3.2, -12.607), (11.142, 11.656, 8.287)),
    ("greenland_large", 2): (329, 1853, 23038.96, (-11.083, -3.0, -12.349), (11.101, 11.296, 8.404)),
    ("norway_farmhouse", 0): (5458, 60715, 650858.82, (-8.223, -3.02, -10.06), (8.05, 10.862, 8.475)),
    ("norway_farmhouse", 1): (668, 4994, 54223.96, (-8.754, -3.02, -10.095), (7.868, 10.862, 8.793)),
    ("norway_farmhouse", 2): (261, 1512, 15620.89, (-8.735, -3.02, -10.352), (8.814, 10.502, 7.034)),
    ("norway_rorbu", 0): (2555, 38138, 339609.78, (-4.663, -4.002, -7.295), (4.447, 7.911, 10.195)),
    ("norway_rorbu", 1): (596, 4296, 38870.89, (-5.358, -4.001, -7.295), (4.388, 7.911, 9.72)),
    ("norway_rorbu", 2): (188, 1105, 9991.21, (-5.724, -4.001, -7.2), (5.451, 7.671, 8.814)),
}


def drawn(design, detail=2, seed=11):
    k = Kit(seed, detail, design.part); design.draw(k)
    return k.chunks


class Houses(Case):
    def house(self, text):
        """A House from the parameters, materials and components of a definition."""
        x = self.library(x=f"id: x\ngenerator: house\npart: {{asset: AF-HOUSE-001}}\n{text}").resolve("x")
        return House(Kit(11, 0, "x"), x.parameters, x.components, x.materials)

    def test_migrated_houses_are_what_they_were(self):
        for (name, detail), (chunks, points, total, low, high) in BEFORE.items():
            with self.subTest(name, detail=detail):
                made = drawn(defs.library().resolve(name.replace("_", "-")), detail); p = np.concatenate([c[0] for c in made])
                self.assertEqual((len(made), len(p)), (chunks, points)); self.assertAlmostEqual(np.abs(p).sum(), total, 1)
                np.testing.assert_allclose((p.min(0), p.max(0)), (low, high), atol=.0011)

    def test_sides_stay_where_they_are_when_the_ridge_turns(self):
        for ridge in ("front-back", "left-right"):
            made = self.house(f"parameters: {{ridge: {ridge}, width: 9, depth: 7}}\ncomponents: [{{id: porch, type: annex, side: right, out: 2, width: 3}}]"); main, porch = made.volumes.values()
            np.testing.assert_allclose(main.rect(), (-4.5, -3.5, 4.5, 3.5)); np.testing.assert_allclose(porch.rect(), (3.9, -1.5, 6.5, 1.5))
            np.testing.assert_allclose(main.spot("front", 1, 2), (-1, -5.5)); np.testing.assert_allclose(main.spot("right", 1, 2), (6.5, -1))

    def test_rows_of_windows_leave_room_for_doors_and_annexes(self):
        for width in (8, 11, 14):
            made = self.house(f"""parameters: {{width: {width}, depth: 8, floors: 2}}
components:
  - {{id: door, type: door, at: 0.3}}
  - {{id: shed, type: annex, side: front, at: -0.9, width: 2.5}}
  - {{id: row, type: windows}}"""); main = made.volumes["main"]; self.assertFalse(list(made.misfits()))
            shed = main.across(made.volumes["shed"], "front"); low = [o for *_, n, o in main.slots if n.startswith("row") and o.y < 2]
            self.assertTrue(low); self.assertFalse([o for o in low if o.u - o.w / 2 < shed[1] and o.u + o.w / 2 > shed[0]])
            self.assertGreaterEqual(len([o for *_, n, o in main.slots if n.startswith("row") and o.y > 2]), len(low))

    def test_what_cannot_be_built_is_refused(self):
        for message, text in (("does not fit the front wall", "components: [{id: a, type: window, x: 3}]"), ("does not fit the left wall", "components: [{id: a, type: window, host: main.left, sill: 2}]"),
                              ("b and a overlap", "components: [{id: a, type: window, x: 0}, {id: b, type: door, x: 0.5}]"), ("has no wall on its back", "components: [{id: p, type: annex, side: front}, {id: a, type: window, host: p.back, width: 0.5}]"),
                              ("stands above that of its host", "components: [{id: p, type: annex, side: front, wallHeight: 6}]"), ("a dormer stands on a slope", "components: [{id: p, type: annex, side: front, form: dormer}]"),
                              ("a yaw of 0, 90", "components: [{id: p, type: annex, form: free, rotation: {yaw: 30}}]"), ("no door 'gate'", "components: [{id: l, type: lamp, door: gate}]"),
                              ("is placed by its wall", "components: [{id: l, type: lamp, position: [1, 2, 3]}]"), ("a roof is roofing or corrugated", "materials: {roof: {surface: brick}}"), ("stands outside main", "components: [{id: c, type: chimney, along: 9}]")):
            with self.subTest(message):
                self.refused(message, lambda lib: lib.resolve("x"), x=f"id: x\ngenerator: house\npart: {{asset: AF-HOUSE-001}}\n{text}")

    def test_fittings_keep_clear_of_windows(self):
        """A meter that says `at` moves to the nearest free place, or is left out."""
        made = self.house("components: [{id: a, type: window, host: main.left, x: 0, width: 2}, {id: m, type: meter, at: 0}]"); v = made.volumes["main"]; c = made.parts_by_id["m"]
        u = made.fit("m", "meter", c, 0, v.b.floor + 1.3, v, "left"); self.assertGreater(abs(u), 1.3); self.assertLess(abs(u), v.half("left"))

    def test_collections_vary_and_repeat(self):
        lib = defs.Library()
        for name, members in lib.sets.items():
            made = [lib.resolve(m) for m in members if lib.resolve(m).generator.name == "house"]
            with self.subTest(name):
                self.assertEqual(len({defs.digest(x) for x in made}), len(made))
                self.assertEqual([defs.digest(x) for x in made], [defs.digest(defs.Library().resolve(x.id)) for x in made])
                for x in made[:2]:
                    a, b = drawn(x), drawn(x); self.assertEqual(len(a), len(b)); self.assertTrue(all(np.array_equal(p[0], q[0]) for p, q in zip(a, b)))


if __name__ == "__main__":
    unittest.main()
