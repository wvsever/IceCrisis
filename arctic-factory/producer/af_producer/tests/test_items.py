"""Families, items.json and the assets made from them. Run from producer/."""
import json
import tempfile
import unittest
from pathlib import Path
import numpy as np
from af_producer.glb import read_glb, validate
from af_producer.mesh import edge_use, signed_volume
from af_producer.structures import build as b, items, roads
from af_producer.structures.assets import ITEMS, MODULES, parts_of
from af_producer.structures.families import COLOUR, FAMILIES, PALETTE, USES, check, family
from af_producer.structures.kit import Kit
from af_producer.structures.interior_proxy import window_proxy
from af_producer.structures.shapes import block, drift, tube
from af_producer.structures.surfaces import INDEX

CATALOGUE = Path(__file__).resolve().parents[3] / "contracts" / "catalogue.json"


def table(**entry):
    return {"AF-X-001": {"thing": {"family": "cone", "title": "Thing", **entry}}}


class ItemsTest(unittest.TestCase):
    def test_each_and_variants_multiply(self):
        made = items.expand(table(each={"colour": ["red", "blue"]}, variants=2, height=.5))["AF-X-001"]
        self.assertEqual([p.name for p, _, _ in made], ["thing_red_a", "thing_red_b", "thing_blue_a", "thing_blue_b"])
        self.assertEqual(made[2][2], {"height": .5, "colour": "blue"})
        self.assertEqual([p.name for p, _, _ in items.expand(table(each={"height": [.5, 1]}))["AF-X-001"]], ["thing_0p5", "thing_1"])

    def test_what_cannot_be_drawn_is_refused(self):
        for entry, message in (({"family": "castle"}, "no family"), ({"wheels": 4}, "no option 'wheels'"), ({"height": 99}, "height must be from"), ({"height": True}, "height must be from"),
                               ({"height": "tall"}, "height must be from"), ({"height": float("nan")}, "height must be from"), ({"colour": "mauve"}, "colour must be one of"),
                               ({"each": {"colour": []}}, "each takes one"), ({"each": {"colour": ["red"], "height": [1]}}, "each takes one"),
                               ({"colour": "red", "each": {"colour": ["blue"]}}, "each takes one"), ({"variants": 0}, "variants"), ({"variants": 27}, "variants"),
                               ({"each": {"colour": ["red", "red"]}}, "is taken")):
            with self.subTest(str(entry)), self.assertRaisesRegex(ValueError, f"AF-X-001/thing: .*{message}"):
                items.expand(table(**entry))
        with self.assertRaisesRegex(ValueError, "not a name"):
            items.expand({"AF-X-001": {"Thing": {"family": "cone", "title": "Thing"}}})
        with self.assertRaises(TypeError):
            family("No such option", ("racing",), height=(1, 2))(lambda k: None)

    def test_names_are_unique_and_every_family_is_used(self):
        names = [p.name for asset in MODULES for p in parts_of(asset)]
        self.assertEqual(len(names), len(set(names)))
        made = [(p, f) for asset in ITEMS for p, f, _ in items.all_items()[asset]]
        self.assertEqual({f.name for _, f in made}, set(FAMILIES))
        for use in USES:                                        # a game of any kind finds something
            self.assertGreaterEqual(sum(use in f.uses for _, f in made), 20, use)

    def test_catalogue_names_the_assets(self):
        listed = {e["id"]: e["status"] for e in json.loads(CATALOGUE.read_text(encoding="utf-8"))["entries"]}
        self.assertEqual(tuple(items.all_items()), ITEMS)
        self.assertEqual({listed.get(a) for a in ITEMS}, {"producer"})


class FamilyTest(unittest.TestCase):
    def test_solids_are_closed_and_face_outwards(self):
        for name, draw in {"block": lambda k: block(k, (0, 0, 0), (3, 2, 1), "x"), "level block": lambda k: block(k, (0, 0, 0), (3, 2, 1), "x", top=.5),
                           "tube": lambda k: tube(k, [(-3, 0, 0), (-2, 3, 0), (2, 3, 0), (3, 0, 0)], [.6, .5, .5, .6], "x")}.items():
            for detail in range(3):
                with self.subTest(name, detail=detail):
                    k = Kit(1, detail, "x"); draw(k); (p, *_, tri), = k.chunks
                    self.assertEqual(edge_use(tri)[0], 0); self.assertEqual(edge_use(tri)[1:], (0, 0)); self.assertGreater(signed_volume(p, tri), .5)

    def test_a_trunk_faces_outwards(self):
        k = Kit(1, 0, "x"); FAMILIES["log"].make(k, length=3.0, radius=.2, snowy=False)      # the trunk and its sawn ends come first
        self.assertAlmostEqual(sum(signed_volume(c[0], c[6]) for c in k.chunks[:3]), 3 * np.pi * .04, delta=.05)

    def test_drifts_face_up(self):
        for points in ([(-.2, 0, 0), (.2, 0, .1)], [(-3, 0, 0), (3, 0, 0)]):        # a round mound, a ridge
            for detail in range(3):
                k = Kit(1, detail, "x"); drift(k, points, .6, .2); p, n, *_, tri = k.chunks[0]; a, b, c = (p[tri[:, i]] for i in range(3))
                self.assertGreater(n[:, 1].min(), 0); self.assertGreaterEqual(np.cross(b - a, c - a)[:, 1].min(), -1e-9)

    def every_option(self, f):
        """Nothing that `check` lets through may fail or give numbers that are not finite. At the coarsest level, for speed."""
        ends = {n: list(PALETTE)[:1] if allowed == COLOUR else (False, True) if allowed is bool else allowed for n, (allowed, _) in f.options.items()}
        for i, options in enumerate([{n: v} for n, values in ends.items() for v in values] + [{n: v[0] for n, v in ends.items()}, {n: v[-1] for n, v in ends.items()}]):
            with self.subTest(f.name, **options):
                for n, v in options.items():
                    check(f, n, v)
                with np.errstate(invalid="raise", divide="raise"):
                    k = Kit(1, 2, f"{f.name}{i}"); f.make(k, **options)
                self.assertTrue(all(np.isfinite(c[0]).all() and np.isfinite(c[1]).all() for c in k.chunks) and k.chunks)
                self.assertLessEqual({n for c in k.chunks for n in np.unique(c[4])}, set(INDEX.values()))


# A test for each family, so that they can run side by side.
for _family in FAMILIES.values():
    setattr(FamilyTest, f"test_every_option_of_{_family.name.replace('-', '_')}_can_be_drawn_at_its_ends", lambda self, f=_family: self.every_option(f))


class InteriorProxyTest(unittest.TestCase):
    def pane(self, detail, lit, key="a"):
        k = Kit(1, detail, "station")
        window_proxy(k, -.42, -.33, .42, .33, .034, lit=lit, key=key)
        self.assertEqual(len(k.chunks), 1)
        return k.chunks[0]

    def test_pane_outline_winding_and_budget(self):
        for detail, count in ((0, 72), (1, 2)):
            for lit in (False, True):
                with self.subTest(detail=detail, lit=lit):
                    p, n, uv, tint, surface, snow, tri = self.pane(detail, lit)
                    np.testing.assert_allclose(p.min(axis=0), (-.42, -.33, .034))
                    np.testing.assert_allclose(p.max(axis=0), (.42, .33, .034))
                    self.assertEqual(len(tri), count)
                    self.assertTrue(np.all(n[:, 2] > 0))
                    self.assertTrue(np.all(np.cross(p[tri[:, 1]] - p[tri[:, 0]],
                                                    p[tri[:, 2]] - p[tri[:, 0]])[:, 2] > 0))
                    self.assertTrue(np.all(surface == INDEX["glass"]))
                    self.assertTrue(np.isfinite(tint).all())
                    self.assertTrue(np.all((tint >= 0) & (tint <= 1)))
                    self.assertEqual(bool(np.any(tint[:, 3])), lit)

    def test_seeded_variation_and_dark_windows(self):
        first = self.pane(0, True)
        for a, b in zip(first, self.pane(0, True)):
            np.testing.assert_array_equal(a, b)
        self.assertGreater(np.ptp(first[3][:, 0]), .05)
        # Changing a pane key changes the projected room cues, not geometry.
        other = self.pane(0, True, key="b")
        np.testing.assert_array_equal(first[0], other[0])
        self.assertFalse(np.array_equal(first[3], other[3]))
        self.assertLess(self.pane(0, False)[3][:, :3].max(), .2)


    def test_fractional_emission_and_residential_grid(self):
        def draw(lit):
            k = Kit(1, 0, "residential")
            window_proxy(k, -.3, 0, .3, 1, -.1, lit=lit, key="a",
                         palette=(.50, .34, .20), grid=5)
            return k.chunks[0]
        full, partial = draw(1), draw(.25)
        self.assertEqual(len(full[6]), 32)
        np.testing.assert_array_equal(full[0], partial[0])
        np.testing.assert_allclose(partial[3][:, 3], full[3][:, 3] * .25)
        self.assertFalse(draw(0)[3][:, 3].any())

    def test_house_room_depth_respects_closed_curtains_and_unoccupied_rooms(self):
        from af_producer.structures.houses import Win, room, DAY, CURTAIN
        for lived, curtain, triangles in ((True, 0, 32), (True, 1, 2), (False, 0, 2)):
            with self.subTest(lived=lived, curtain=curtain):
                k = Kit(1, 0, "house")
                window = Win(0, 0, .6, 1, curtain=curtain)
                room(k, window, -.3, .3, 0, 1, -.1,
                     CURTAIN if curtain else DAY, 0, CURTAIN, "test", lived)
                self.assertEqual(len(k.chunks), 1)
                p, n, uv, tint, surface, snow, tri = k.chunks[0]
                self.assertEqual(len(tri), triangles)
                np.testing.assert_allclose(p.min(axis=0), (-.3, 0, -.1))
                np.testing.assert_allclose(p.max(axis=0), (.3, 1, -.1))
                self.assertFalse(tint[:, 3].any())
                self.assertEqual(bool(np.ptp(tint[:, 0]) > 0), lived and not curtain)


class RoadTest(unittest.TestCase):
    def test_high_bridge_keeps_the_measured_line(self):
        """Height and bend of the real deck, and on the right side: left of +X is -Z."""
        k = Kit(1, 0, "x"); FAMILIES["high_bridge"].make(k); road = np.concatenate([c[0] for c in k.chunks if c[4][0] == INDEX["asphalt"]])
        for x, y, left in roads.measured()[1:-1]:
            near = road[np.abs(road[:, 0] - x) < 3.5]
            with self.subTest(x):
                self.assertAlmostEqual(near[:, 1].mean(), y, delta=.35); self.assertAlmostEqual((near[:, 2].min() + near[:, 2].max()) / 2, -left, delta=.8)

    def test_pieces_of_a_cutting_meet(self):
        """Both ends have the full section, whatever lies between them."""
        k = Kit(1, 0, "x"); FAMILIES["snow_cut"].make(k, length=10.0, height=3.0); p = k.chunks[0][0]
        for x in (-5, 5):
            self.assertAlmostEqual(p[np.abs(p[:, 0] - x) < 1e-6][:, 1].max(), 3.0, delta=.02)


class ItemAssetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        scratch = tempfile.TemporaryDirectory(); cls.addClassCleanup(scratch.cleanup)
        cls.root = Path(scratch.name); cls.info = b.build("fixture", out=str(cls.root / "a"), assets=ITEMS)

    def test_levels_errors_and_feet(self):
        for asset in ITEMS:
            rests = {p.name: p.rests for p in parts_of(asset)}
            self.assertEqual([p["part"] for p in self.info[asset]["parts"]], sorted(rests))
            for part in self.info[asset]["parts"]:
                with self.subTest(part["part"]):
                    triangles, errors = ([level[key] for level in part["lods"]] for key in ("triangles", "geometricErrorMetres"))
                    self.assertEqual(len(triangles), 3); self.assertGreater(triangles[0], 2 * triangles[1]); self.assertGreater(triangles[1], triangles[2])
                    self.assertEqual(errors[0], 0); self.assertTrue(0 < errors[1] <= errors[2] < 5, errors)
                    self.assertLess(part["bounds"][0][1], .05 if rests[part["part"]] else -.8)

    def test_files_are_valid_and_a_second_build_is_identical(self):
        some = ["boulder_large_a", "ice_arch", items.parts(ITEMS[2])[0].name, items.parts(ITEMS[3])[0].name]
        for run in ("b", "c"):
            b.build("fixture", out=str(self.root / run), assets=ITEMS, parts=some, workers=1 if run == "c" else None)
        built = sorted(p.relative_to(self.root / "b") for p in (self.root / "b").rglob("*.glb")); self.assertEqual(len(built), 12)
        for name in built:
            self.assertEqual((self.root / "b" / name).read_bytes(), (self.root / "c" / name).read_bytes(), name)
        for path in (self.root / "a").rglob("*.glb"):
            meshes = read_glb(str(path)); self.assertEqual(validate(meshes), [])
            for m in meshes:
                self.assertEqual(m.tints is not None, m.material == "af-structure")


if __name__ == "__main__":
    unittest.main()
