"""The house generator and the definitions in definitions/structures/buildings/houses. Run from producer/."""
import unittest
import numpy as np
from af_producer.structures import definitions as defs
from af_producer.structures import houses
from af_producer.structures.generators.house import House
from af_producer.structures.kit import Kit
from af_producer.tests.test_definitions import Case

# Extent of what the Python functions drew before definitions took these parts over. Every chunk was the same then; finer detail of
# windows or snow may improve for all houses, but a house must not change its size or lose an annex, a stair or a chimney.
BEFORE = {
    ("greenland_small_red", 1): ((-5.746, -3.0, -7.759), (7.943, 8.554, 6.547)),
    ("greenland_small_red", 2): ((-5.605, -3.0, -7.595), (7.965, 8.314, 6.521)),
    ("greenland_small_blue", 1): ((-7.384, -3.0, -7.308), (6.976, 8.284, 5.871)),
    ("greenland_small_blue", 2): ((-7.249, -3.0, -7.229), (6.981, 7.924, 5.885)),
    ("greenland_small_yellow", 1): ((-7.201, -3.0, -5.82), (6.755, 9.005, 7.783)),
    ("greenland_small_yellow", 2): ((-7.331, -3.0, -5.916), (6.816, 8.645, 7.815)),
    ("greenland_small_green", 1): ((-5.552, -3.0, -9.852), (7.679, 8.19, 6.373)),
    ("greenland_small_green", 2): ((-5.563, -3.0, -9.812), (7.546, 7.95, 6.352)),
    ("greenland_large", 1): ((-10.966, -3.2, -12.607), (11.142, 11.656, 8.287)),
    ("greenland_large", 2): ((-11.083, -3.0, -12.349), (11.101, 11.296, 8.404)),
    ("norway_farmhouse", 1): ((-8.754, -3.02, -10.095), (7.868, 10.862, 8.793)),
    ("norway_farmhouse", 2): ((-8.735, -3.02, -10.352), (8.814, 10.502, 7.034)),
    ("norway_rorbu", 1): ((-5.358, -4.001, -7.295), (4.388, 7.911, 9.72)),
    ("norway_rorbu", 2): ((-5.724, -4.001, -7.2), (5.451, 7.671, 8.814)),
}


def drawn(design, detail=2, seed=11):
    k = Kit(seed, detail, design.part); design.draw(k)
    return k.chunks


class Houses(Case):
    def house(self, text):
        """A House from the parameters, materials and components of a definition."""
        x = self.library(x=f"id: x\ngenerator: house\npart: {{asset: AF-HOUSE-001}}\n{text}").resolve("x")
        return House(Kit(11, 0, "x"), x.parameters, x.components, x.materials)

    def test_migrated_houses_keep_their_extent(self):
        for (name, detail), bounds in BEFORE.items():
            with self.subTest(name, detail=detail):
                p = np.concatenate([c[0] for c in drawn(defs.library().resolve(name.replace("_", "-")), detail)])
                np.testing.assert_allclose((p.min(0), p.max(0)), bounds, atol=.02)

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
                              ("is placed by its wall", "components: [{id: l, type: lamp, position: [1, 2, 3]}]"), ("any other roof roofing or corrugated", "materials: {roof: {surface: brick}}"), ("stands outside main", "components: [{id: c, type: chimney, along: 9}]"), ("turf is foliage", "parameters: {roof: {cover: turf}}"),
                              ("runs along its longer side", "parameters: {width: 9, depth: 7, roof: {form: hip}}"), ("the steeper one", "parameters: {roof: {form: gambrel, pitch: 50, lowerPitch: 45}}")):
            with self.subTest(message):
                self.refused(message, lambda lib: lib.resolve("x"), x=f"id: x\ngenerator: house\npart: {{asset: AF-HOUSE-001}}\n{text}")

    def test_fittings_keep_clear_of_windows(self):
        """A meter that says `at` moves to the nearest free place, or is left out."""
        made = self.house("components: [{id: a, type: window, host: main.left, x: 0, width: 2}, {id: m, type: meter, at: 0}]"); v = made.volumes["main"]; c = made.parts_by_id["m"]
        u = made.fit("m", "meter", c, 0, v.b.floor + 1.3, v, "left"); self.assertGreater(abs(u), 1.3); self.assertLess(abs(u), v.half("left"))

    def test_roof_forms(self):
        """The line of the gable, the ridge and the slopes agree, and the roof covers the walls in every form."""
        for form, text in (("gable", "pitch: 40"), ("gambrel", "form: gambrel, pitch: 25, lowerPitch: 65, breakAt: 0.6"), ("hip", "form: hip, pitch: 30")):
            with self.subTest(form):
                made = self.house(f"parameters: {{ridge: left-right, width: 10, depth: 8, roof: {{{text}}}}}"); b = made.volumes["main"].b
                x, y = b.at(b.wall_s, 0); self.assertAlmostEqual(x, b.w / 2); self.assertAlmostEqual(y, b.floor + b.eave); self.assertAlmostEqual(b.at(b.run, 0)[0], b.w / 2 + b.over)
                self.assertAlmostEqual(b.at(0, 0)[1], b.ridge)
                if form != "hip":
                    self.assertAlmostEqual(b.ridge, b.floor + b.eave + b.rise(0))
                    for h in (.5, 2.0):
                        self.assertAlmostEqual(b.rise(b.w / 2 - b.inward(h)), h)
                for detail in (0, 1, 2):
                    k = Kit(1, detail, "x"); houses.roof(k, b); p = np.concatenate([c[0] for c in k.chunks])
                    self.assertGreater(p[:, 0].max(), b.w / 2 + .2); self.assertLess(p[:, 0].max(), b.w / 2 + b.over + .3); self.assertGreater(p[:, 2].max(), b.l / 2 + .2)
                    self.assertLess(p[:, 2].max(), b.l / 2 + b.over + .3); self.assertLess(abs(p[:, 1].max() - b.ridge), .45)

    def test_slopes_of_a_hip_roof_close(self):
        """Seen from above every place over the walls lies under exactly one sheet of roofing."""
        b = self.house("parameters: {ridge: front-back, width: 7, depth: 11, roof: {form: hip, pitch: 33}}").volumes["main"].b; k = Kit(1, 2, "x"); houses.roof(k, b); tops = []
        for p, *_, tri in k.chunks:
            t = p[tri]; up = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); tops += [q for q, u in zip(t, up) if u[1] > .5 * np.linalg.norm(u) and q[:, 1].max() > b.floor + b.eave + .1]
        area = sum(abs((q[1, 0] - q[0, 0]) * (q[2, 2] - q[0, 2]) - (q[1, 2] - q[0, 2]) * (q[2, 0] - q[0, 0])) / 2 for q in tops)
        x = b.at(b.run, b.thick)[0]; self.assertAlmostEqual(area, 2 * x * (b.l - b.w + 2 * x), places=3)

    def test_every_slot_of_colour_shows(self):
        slots = dict(facade=(.9, .1, .1), upper=(.1, .9, .1), gable=(.1, .1, .9), trim=(.9, .9, .1), windows=(.1, .9, .9), shutters=(.9, .1, .9))
        text = "parameters: {floors: 2, band: 2.7, weathered: []}\nmaterials:\n" + "".join(f"  {n}: {{tint: [{', '.join(map(str, t))}]}}\n" for n, t in slots.items()) + "components: [{id: row, type: windows, shutters: true}]"
        design = self.library(x=f"id: x\ngenerator: house\npart: {{asset: AF-HOUSE-001}}\n{text}").resolve("x")
        for detail in (0, 1, 2):
            tints = np.concatenate([c[3][:, :3] for c in drawn(design, detail)])
            for name, tint in slots.items():
                with self.subTest(name, detail=detail):
                    near = tints / np.maximum(tints.max(1, keepdims=True), 1e-6) - np.array(tint) / max(tint); self.assertTrue((np.abs(near).max(1) < .1).any())

    def test_claddings_and_ornaments_draw_at_every_level(self):
        for text in ("cladding: logs, gableCladding: vertical", "cladding: vertical, cornerBoards: 0, casing: slim", "gableOrnament: carved, casing: crowned", "gableOrnament: truss", "gableOrnament: finial", "roof: {cover: tiles}"):
            design = self.library(x=f"id: x\ngenerator: house\npart: {{asset: AF-HOUSE-001}}\nparameters: {{{text}}}\ncomponents: [{{id: row, type: windows, arch: 0.3}}, {{id: door, type: door, sill: 0.03}}]").resolve("x")
            count = [sum(len(c[-1]) for c in drawn(design, detail)) for detail in (0, 1, 2)]
            with self.subTest(text):
                self.assertGreater(count[0], count[1]); self.assertGreater(count[1], count[2]); self.assertTrue(all(np.isfinite(c[0]).all() for c in drawn(design, 0)))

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
