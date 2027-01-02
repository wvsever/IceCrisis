"""YAML definitions: strict reading, inheritance, variants, components, parts and cache keys. Run from producer/."""
import os
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest import mock
import numpy as np
from af_producer import cache
from af_producer.structures import build as b, definitions as defs, design as d, parts as made
from af_producer.mesh import unit
from af_producer.structures.kit import Kit, Part
from af_producer.structures.assets import DEFINED, MODULES, parts_of
from af_producer.yaml_safe import DefinitionError, load

BASE = """
schemaVersion: 1
id: pier
title: Pier
generator: test-pier
part: {asset: AF-PROP-001}
parameters:
  length: 24
  roof: {pitch: 40}
materials:
  deck: {tint: red}
components:
  - {id: lamp, type: test-post, position: [1, 0, 0], height: 3}
  - {id: bollard, type: test-post, host: front, position: [0, 0, 2], repeat: {count: 3, step: [4, 0, 0]}}
provenance: {source: original-design}
"""


def fits(parameters, components, materials):
    for c in components:
        if abs(c.position[0]) > parameters.length:
            yield f"{c.id} stands beyond the end"


@d.component("test-post", hosts=("top",), height=d.Number(.2, 9, 1), finish=d.Material("steel"))
def post(k, c, materials):
    k.box((0, c.height / 2 - 1, 0), (.2, c.height + 2, .2), *c.finish)


@d.generator("test-pier", parameters=dict(length=d.Number(4, 80), floors=d.Whole(1, 4, 1), lit=d.Flag(False), sizes=d.List(d.Number(0, 1), default=(.1, .2, .3)),
                                          roof=d.Group(type=d.Choice("gable", "flat", default="gable"), pitch=d.Number(0, 60, 30, "degrees")),
                                          shed=d.Group(optional=True, width=d.Number(1, 9))),
             materials=dict(deck=d.Finish("timber", (.5, .5, .5), .4), steel=d.Finish("metal")), components=("test-post",), hosts=("front", "back"), check=fits)
def pier(k, parameters, components, materials):
    k.box((0, -.5, 0), (parameters.length, 1 + parameters.floors, 4), *materials.deck)
    d.place(k, components, materials)


class Case(unittest.TestCase):
    def library(self, **files):
        scratch = tempfile.TemporaryDirectory(); self.addCleanup(scratch.cleanup)
        for name, text in files.items():
            Path(scratch.name, f"{name}.yaml").write_text(text if "schemaVersion" in text else f"schemaVersion: 1\n{text}", encoding="utf-8")
        return defs.Library(scratch.name)

    def refused(self, message, then=lambda lib: lib.parts("AF-PROP-001", ()), **files):
        with self.assertRaisesRegex(DefinitionError, message):
            then(self.library(**files))


class InteriorCutawayTest(Case):
    def test_registered_original_design_and_geometry(self):
        design = defs.resolve("afr-office-cutaway")
        self.assertEqual(design.asset, "AF-OFFICE-001")
        self.assertEqual(design.generator.name, "interior-cutaway")
        self.assertEqual(design.options["snow"], 0)
        self.assertTrue(design.options["rests"])
        self.assertEqual([c.type for c in design.components],
                         ["interior-desk", "interior-chair", "interior-shelf", "interior-ceiling-light"])
        counts = []
        for detail in range(3):
            k = Kit(11, detail, design.part)
            design.draw(k)
            p = np.concatenate([c[0] for c in k.chunks])
            np.testing.assert_allclose(p.min(axis=0), (-2.4, -1.0, -2.1))
            np.testing.assert_allclose(p.max(axis=0), (2.4, 2.7, 2.1))
            self.assertTrue(np.isfinite(p).all())
            self.assertTrue(all(not c[5].any() for c in k.chunks))
            counts.append(sum(len(c[6]) for c in k.chunks))
            second = Kit(11, detail, design.part)
            design.draw(second)
            for a, b in zip(k.chunks, second.chunks, strict=True):
                for left, right in zip(a, b, strict=True):
                    np.testing.assert_array_equal(left, right)
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])
        self.assertEqual(defs.levels(design), [])

    def test_outside_furniture_is_refused(self):
        lib = self.library(room="""
id: invalid-room
generator: interior-cutaway
part: {asset: AF-OFFICE-001}
components:
  - {id: desk, type: interior-desk, position: [9, 0, 0]}
""")
        with self.assertRaisesRegex(DefinitionError, "outside the usable room footprint"):
            lib.resolve("invalid-room")


class ResidentialCutawayTest(Case):
    def test_dwelling_is_deterministic_and_grounded(self):
        design = defs.resolve("afr-residential-cutaway")
        self.assertEqual(design.asset, "AF-HOUSE-002")
        self.assertEqual(design.options["snow"], 0)
        self.assertEqual({c.type for c in design.components},
                         {"interior-bed", "interior-partition", "interior-sofa",
                          "interior-cabinet", "interior-table", "interior-chair",
                          "interior-ceiling-light"})
        counts = []
        for detail in range(3):
            k = Kit(11, detail, design.part)
            design.draw(k)
            p = np.concatenate([c[0] for c in k.chunks])
            np.testing.assert_allclose(p.min(axis=0), (-4, -1, -3.75))
            np.testing.assert_allclose(p.max(axis=0), (4, 2.7, 3.75))
            self.assertTrue(np.isfinite(p).all())
            self.assertTrue(all(not c[5].any() for c in k.chunks))
            counts.append(sum(len(c[6]) for c in k.chunks))
            second = Kit(11, detail, design.part)
            design.draw(second)
            for a, b in zip(k.chunks, second.chunks, strict=True):
                for left, right in zip(a, b, strict=True):
                    np.testing.assert_array_equal(left, right)
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])
        self.assertEqual(defs.levels(design), [])

    def test_partition_has_open_doorway(self):
        design = defs.resolve("afr-residential-cutaway")
        divider = next(c for c in design.components if c.id == "divider")
        for detail in range(3):
            k = Kit(11, detail, "divider")
            design.generator.components[divider.type].draw(k, divider, design.materials)
            # No wall triangles span the open central passage below the head.
            tri = np.concatenate([c[0][c[6]] for c in k.chunks])
            lo, hi = tri.min(axis=1), tri.max(axis=1)
            blocked = ((lo[:, 0] < .25) & (hi[:, 0] > -.25)
                       & (lo[:, 1] < 1.8) & (hi[:, 1] > .1))
            self.assertFalse(blocked.any())

    def test_new_furniture_cannot_be_placed_outside_room(self):
        lib = self.library(room="""
id: invalid-dwelling
generator: interior-cutaway
part: {asset: AF-HOUSE-002}
components:
  - {id: bed, type: interior-bed, position: [9, 0, 0]}
""")
        with self.assertRaisesRegex(DefinitionError, "outside the usable room footprint"):
            lib.resolve("invalid-dwelling")


class TechnicalCutawayTest(Case):
    def test_registered_technical_rooms(self):
        for name, asset, expected in (
                ("afr-research-cutaway", "AF-STATION-002", "interior-lab-bench"),
                ("afr-workshop-cutaway", "AF-INDUSTRY-001", "interior-workbench")):
            with self.subTest(name=name):
                design = defs.resolve(name)
                self.assertEqual(design.asset, asset)
                self.assertEqual(design.options["snow"], 0)
                self.assertIn(expected, {c.type for c in design.components})
                counts = []
                for detail in range(3):
                    k = Kit(11, detail, design.part)
                    design.draw(k)
                    p = np.concatenate([c[0] for c in k.chunks])
                    np.testing.assert_allclose(p.min(axis=0), (-3.8, -1, -3.4))
                    np.testing.assert_allclose(p.max(axis=0), (3.8, 2.8, 3.4))
                    self.assertTrue(np.isfinite(p).all())
                    self.assertTrue(all(not c[5].any() for c in k.chunks))
                    counts.append(sum(len(c[6]) for c in k.chunks))
                    repeat = Kit(11, detail, design.part)
                    design.draw(repeat)
                    for a, b in zip(k.chunks, repeat.chunks, strict=True):
                        for left, right in zip(a, b, strict=True):
                            np.testing.assert_array_equal(left, right)
                self.assertGreater(counts[0], counts[1])
                self.assertGreater(counts[1], counts[2])
                self.assertEqual(defs.levels(design), [])

    def test_rack_indicator_power_state(self):
        for name, lit in (("afr-research-cutaway", True), ("afr-workshop-cutaway", False)):
            design = defs.resolve(name)
            rack = next(c for c in design.components if c.type == "interior-equipment-rack")
            k = Kit(11, 0, "rack")
            design.generator.components[rack.type].draw(k, rack, design.materials)
            from af_producer.structures.surfaces import INDEX
            indicators = [chunk for chunk in k.chunks if np.all(chunk[4] == INDEX["glass"])]
            self.assertTrue(indicators)
            self.assertEqual(bool(np.concatenate([c[3][:, 3] for c in indicators]).any()), lit)

    def test_technical_equipment_outside_room_is_refused(self):
        lib = self.library(room="""
id: invalid-workshop
generator: interior-cutaway
part: {asset: AF-INDUSTRY-001}
components:
  - {id: bench, type: interior-workbench, position: [9, 0, 0]}
""")
        with self.assertRaisesRegex(DefinitionError, "outside the usable room footprint"):
            lib.resolve("invalid-workshop")


class InteriorFinishingTest(Case):
    def test_floorboards_preserve_bounds_and_have_upward_faces(self):
        from af_producer.structures.generators.interior_finishing import floor
        finish = d.Finish("timber", (.65, .56, .44), .05)
        for detail in range(3):
            k = Kit(11, detail, "floor")
            with k.using(snow=0):
                floor(k, 4.8, 4.2, finish, .19)
            p = np.concatenate([c[0] for c in k.chunks])
            np.testing.assert_allclose(p.min(axis=0), (-2.4, -.12, -2.1))
            np.testing.assert_allclose(p.max(axis=0), (2.4, 0, 2.1))
            top = [c for c in k.chunks if np.allclose(c[0][:, 1], 0)]
            self.assertTrue(top)
            self.assertTrue(all(np.all(c[1][:, 1] > .99) for c in top))
            if detail == 0:
                self.assertGreater(len(top), 20)
                self.assertGreater(np.ptp([c[3][0, 0] for c in top]), .02)
                area = sum(np.linalg.norm(np.cross(c[0][c[6][:, 1]] - c[0][c[6][:, 0]],
                                                   c[0][c[6][:, 2]] - c[0][c[6][:, 0]]), axis=1).sum() / 2
                           for c in top)
                self.assertLess(area, 4.8 * 4.2)  # narrow joints, no overlap
                self.assertGreater(area, .97 * 4.8 * 4.2)
            else:
                self.assertEqual(len(top), 1)

    def test_chamfered_box_preserves_envelope_and_outward_winding(self):
        from af_producer.structures.generators.interior_finishing import soft_box
        finish = d.Finish("moulded", (.4, .45, .5), .05)
        counts = []
        for detail in range(3):
            k = Kit(11, detail, "cushion")
            soft_box(k, (0, 0, 0), (.6, .1, .5), finish)
            p = np.concatenate([c[0] for c in k.chunks])
            np.testing.assert_allclose(p.min(axis=0), (-.3, -.05, -.25))
            np.testing.assert_allclose(p.max(axis=0), (.3, .05, .25))
            for c in k.chunks:
                tri = c[0][c[6]]
                normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
                self.assertTrue(np.all(np.sum(normal * tri.mean(axis=1), axis=1) > 0))
            counts.append(sum(len(c[6]) for c in k.chunks))
        self.assertGreater(counts[0], counts[1])
        self.assertEqual(counts[1], counts[2])

    def test_too_narrow_board_course_is_refused(self):
        lib = self.library(room="""
id: invalid-floor
generator: interior-cutaway
part: {asset: AF-HOUSE-002}
parameters: {board_width: 0.01}
""")
        with self.assertRaisesRegex(DefinitionError, "board_width must be zero or at least"):
            lib.resolve("invalid-floor")


class YamlTest(unittest.TestCase):
    def test_values(self):
        self.assertEqual(load(b"a: [1, -2.5, 1e3, .5, no, on, 2027-01-02, '010', true]\nb: {c: x y}"),
                         {"a": [1, -2.5, 1000.0, .5, "no", "on", "2027-01-02", "010", True], "b": {"c": "x y"}})

    def test_what_is_refused(self):
        for text, message in (("a: 1\na: 2", "2: duplicate key 'a'"), ("a: &x 1", "anchors"), ("a: *x", "anchors"), ("a: !!python/object:os.system x", "tag"),
                              ("a: !x 1", "tag"), ("<<: {a: 1}", "merge keys"), ("a:", "empty value"), ("a: null", "null"), ("a: 010", "010"), ("a: 0x1f", "0x1f"),
                              ("a: .nan", "nan"), ("a: 1e999", "too large"), ("a: 1\n---\nb: 1", "only one document"), ("", "empty"), ("1: a", "must be text"),
                              ("[" * 40, "nested"), ("a: [1", "expected"), ("a: " + "x" * 300_000, "larger")):
            with self.subTest(text[:30]), self.assertRaisesRegex(DefinitionError, message):
                load(text.encode(), "file.yaml")


class DesignTest(Case):
    def test_defaults_types_and_order(self):
        x = self.library(pier=BASE).resolve("pier")
        self.assertEqual((x.part, x.asset, x.title), ("pier", "AF-PROP-001", "Pier"))
        self.assertEqual((x.parameters.length, x.parameters.roof.pitch, x.parameters.roof.type, x.parameters.sizes, x.parameters.shed), (24.0, 40.0, "gable", (.1, .2, .3), None))
        self.assertIsInstance(x.parameters.length, float); self.assertIsInstance(x.parameters.floors, int)
        self.assertEqual(x.materials.deck, ("timber", (.56, .11, .08), .4))
        self.assertEqual([(c.id, c.host, c.position) for c in x.components],
                         [("lamp", None, (1, 0, 0)), ("bollard-1", "front", (0, 0, 2)), ("bollard-2", "front", (4, 0, 2)), ("bollard-3", "front", (8, 0, 2))])
        self.assertEqual(x.components[0].finish, x.materials.steel)

    def test_what_is_refused(self):
        for old, new, message in (("length: 24", "length: 99", "pier: parameters.length: 99 is greater than 80"), ("length: 24", "length: 24\n  lenght: 24", "unknown field 'lenght'"),
                                  ("  length: 24\n", "", "missing required fields .'length'"), ("pitch: 40", "pitch: steep", "must be of type number"),
                                  ("deck:", "decks:", "unknown field 'decks'"), ("tint: red", "tint: mauve", "matches no allowed form"), ("host: front", "host: side", "no host 'side'"),
                                  ("type: test-post, position", "type: crane, position", "no component type 'crane'"), ("height: 3", "width: 3", "components.lamp: unknown field 'width'"),
                                  ("id: bollard", "id: lamp", "lamp is there twice"), ("count: 3", "count: 30", "bollard-8 stands beyond the end"), ("test-pier", "castle", "no generator 'castle'"),
                                  ("title: Pier", "titel: Pier", "unknown field 'titel'"), ("schemaVersion: 1", "schemaVersion: 2", "must be 1"),
                                  ("{asset: AF-PROP-001}", "{snow: 1}", "give part.asset")):
            with self.subTest(new):
                self.refused(message, pier=BASE.replace(old, new))

    def test_inheritance(self):
        lib = self.library(pier=BASE, child="""
id: blue-pier
extends: pier
parameters: {roof: {type: flat}, sizes: [.5]}
materials: {deck: {tint: blue, wear: .9}, steel: grey-steel}
changes:
  remove: [bollard]
  set: {lamp: {height: 4}}
  add: [{id: first, type: test-post, before: lamp}, {id: last, type: test-post, host: lamp.top, finish: {finish: deck, wear: 0}}]
""", grandchild="id: long-pier\nextends: blue-pier\nparameters: {length: 60}\ncomponents: []", finishes="""
kind: finishes
id: steels
finishes: {grey-steel: {surface: metal, tint: grey, wear: .1}}
""")
        x, base = lib.resolve("blue-pier"), lib.resolve("pier")
        self.assertEqual((x.parameters.length, dict(x.parameters.roof), x.parameters.sizes), (24, {"type": "flat", "pitch": 40}, (.5,)))
        self.assertEqual(x.materials.steel, ("metal", (.44, .46, .48), .1))
        self.assertEqual([c.id for c in x.components], ["first", "lamp", "last"]); self.assertEqual(x.components[1].height, 4)
        self.assertEqual(x.components[2].finish, ("timber", (.09, .22, .42), 0))
        self.assertEqual(x.sources, ("child.yaml", "finishes.yaml", "pier.yaml")); self.assertEqual(base.components[0].height, 3)
        self.assertEqual((lib.resolve("long-pier").components, lib.resolve("long-pier").parameters.roof.type), ((), "flat"))

    def test_inheritance_that_is_refused(self):
        for text, message in (("id: a\nextends: a", "extends itself"), ("id: a\nextends: none", "no structure 'none'"), ("id: a\nextends: pier\ngenerator: other", "another generator"),
                              ("id: pier", "exists already"), ("id: a\nextends: pier\nchanges: {remove: [crane]}", "no component 'crane'"),
                              ("id: a\nextends: pier\ncomponents: []\nchanges: {remove: [lamp]}", "one of the two"), ("id: a\nextends: pier\nchanges: {set: {lamp: {type: x}}}", "cannot change")):
            with self.subTest(text):
                self.refused(message, pier=BASE, other=text)

    def test_styles_and_named_variations(self):
        lib = self.library(pier=BASE + "variations:\n  worn: {style: old, parameters: {length: 30}}\n", style="""
kind: style
id: old
generator: test-pier
parameters: {length: 50, lit: true}
materials: {deck: {wear: 1}}
changes: {set: {lamp: {height: 1}}}
""")
        x = lib.resolve("pier-worn")
        self.assertEqual((x.part, x.title, x.parameters.length, x.parameters.lit, x.materials.deck.wear, x.components[0].height), ("pier_worn", "Pier, worn", 30, True, 1, 1))
        self.assertEqual(sorted(lib.made()), ["pier", "pier-worn"])

    def test_groups_assemblies_and_structures(self):
        lib = self.library(pier=BASE.replace("components:\n", """components:
  - {id: near, type: group, assembly: pair, host: back, position: [2, 1, 0], rotation: {yaw: 90}}
  - {id: hut, type: structure, definition: small, position: [0, 1, 0]}
"""), pair="kind: assembly\nid: pair\ncomponents:\n  - {id: a, type: test-post}\n  - {id: b, type: test-post, host: a.top, position: [1, 0, 0], rotation: {yaw: 10}}",
                           small="id: small\nabstract: true\ntitle: Small\ngenerator: test-pier\nparameters: {length: 4}")
        x = lib.resolve("pier"); a, b = x.components[:2]
        self.assertEqual([(c.id, c.host) for c in (a, b)], [("near.a", "back"), ("near.b", "near.a.top")])
        np.testing.assert_allclose(b.position, (2, 1, -1), atol=1e-12); self.assertEqual(b.rotation, (100, 0, 0))
        self.assertEqual(x.sources, ("pair.yaml", "pier.yaml", "small.yaml")); k = Kit(1, 0, "x"); x.draw(k)
        self.assertEqual(len(k.chunks), 6 * (1 + 6 + 1)); self.assertEqual(k.name, "x")
        self.refused("contains itself", small="id: small\ntitle: S\ngenerator: test-pier\npart: {asset: AF-PROP-001}\nparameters: {length: 4}\ncomponents: [{id: me, type: structure, definition: small}]")


class VariantTest(Case):
    SET = """
id: many
extends: pier
variants:
  count: 12
  seed: 8
  fields:
    parameters.length: {min: 20, max: 40}
    parameters.floors: {min: 1, max: 3}
    parameters.roof.pitch: {min: 30, max: 45, step: 5}
    materials.deck: {choices: [{tint: red}, {tint: blue}]}
    components.lamp.present: {choices: [true, false]}
    components.lamp.position.0: {min: -30, max: 30}
"""

    def test_same_numbers_again_and_streams_are_apart(self):
        one = self.library(pier=BASE, many=self.SET); ids = one.sets["many"]; first = [one.resolve(i).record for i in ids]
        self.assertEqual((ids[0], one.resolve(ids[0]).part), ("many-001", "many_001")); self.assertEqual(sorted(one.made()), sorted([*ids, "pier"]))
        self.assertEqual(first, [self.library(pier=BASE, many=self.SET).resolve(i).record for i in ids])
        more = self.library(pier=BASE, many=self.SET.replace("count: 12", "count: 20") + "    parameters.lit: {choices: [true, false]}\n")
        for i, old in zip(ids, first):                          # a higher count or another field moves nothing else
            new = more.resolve(i).record
            self.assertEqual({**old["parameters"], "lit": None}, {**new["parameters"], "lit": None}); self.assertEqual(old["components"], new["components"])
        self.assertGreater(len({r["parameters"]["length"] for r in first}), 10); self.assertEqual({r["parameters"]["floors"] for r in first}, {1, 2, 3})
        self.assertLessEqual({r["parameters"]["roof"]["pitch"] for r in first}, {30, 35, 40, 45}); self.assertEqual({len(r["components"]) for r in first}, {3, 4})
        for r in first:                                         # the check of the generator holds for every one
            self.assertTrue(all(abs(c["position"][0]) <= r["parameters"]["length"] for c in r["components"]))

    def test_what_is_refused(self):
        for old, new, message in (("max: 40", "max: 400", "greater than 80"), ("roof.pitch", "roof.angle", "no 'angle'"), ("lamp.present", "crane.present", "no component"),
                                  ("{min: 1, max: 3}", "{min: 1, max: 2.5}", "whole numbers"), ("{choices: [{tint: red}, {tint: blue}]}", "{min: 0, max: 1}", "takes choices"), ("{min: 20, max: 40}", "{min: 40, max: 20}", "min is above"),
                                  ("extends: pier", "extends: pier\nexact: true", "never randomized"), ("lamp.position.0: {min: -30, max: 30}", "bollard.position.0: {min: 90, max: 95}", "no fitting variant")):
            with self.subTest(new):
                self.refused(message, pier=BASE, many=self.SET.replace(old, new))

    def test_one_property_of_a_material(self):
        lib = self.library(pier=BASE, many="id: worn\nextends: pier\nmaterials: {steel: old}\nvariants: {count: 5, seed: 1, fields: {materials.steel.wear: {min: 0.5, max: 0.9}, materials.deck.wear: {choices: [0.7]}}}",
                           finishes="kind: finishes\nid: f\nfinishes: {old: {surface: metal, tint: grey}}")
        made = [lib.resolve(i).materials for i in lib.sets["worn"]]
        self.assertEqual({(m.steel.surface, m.steel.tint) for m in made}, {("metal", (.44, .46, .48))}); self.assertGreater(len({m.steel.wear for m in made}), 3)
        self.assertEqual({m.deck for m in made}, {("timber", (.56, .11, .08), .7)})

    PALETTES = dict(paints="kind: finishes\nid: paints\nfinishes: {red: {surface: timber, tint: [0.6, 0.2, 0.2]}, blue: {surface: timber, tint: [0.2, 0.2, 0.6]}}",
                    schemes="kind: palette\nid: schemes\nchoices: [{deck: red, steel: blue, test-only: red}, {deck: blue, steel: red}]",
                    walls="kind: palette\nid: walls\nchoices: [red, blue]\nweights: [0, 1]")

    def test_palettes_and_schemes(self):
        text = "id: many\nextends: pier\nvariants: {count: 12, seed: 3, fields: {materials.deck.brightness: {min: 0.5, max: 0.9}, materials: {palette: schemes}, look: {choices: [{wear: 0.1}]}, look.hue: {min: -9, max: 9}}}"
        with mock.patch.dict(defs.generators(), other=replace(defs.generators()["test-pier"], materials={"test-only": d.Finish("metal")})):
            lib = self.library(pier=BASE, many=text, **self.PALETTES); made = [lib.resolve(i) for i in lib.sets["many"]]
        pairs = {(x.materials.deck.tint[0] > x.materials.deck.tint[2], x.materials.steel.tint[0] > x.materials.steel.tint[2]) for x in made}
        self.assertEqual(pairs, {(True, False), (False, True)})         # the two always go together, and the shift comes on top
        self.assertTrue(all(max(x.materials.deck.tint) <= .54 and max(x.materials.steel.tint) == .6 for x in made))
        self.assertEqual({x.look.wear for x in made}, {.1}); self.assertGreater(len({x.look.hue for x in made}), 8)
        self.assertTrue({"schemes.yaml", "paints.yaml"} <= set(made[0].sources))
        lib = self.library(pier=BASE, many="id: many\nextends: pier\nvariants: {count: 5, seed: 3, fields: {materials.deck: {palette: walls}}}", **self.PALETTES)
        self.assertEqual({lib.resolve(i).materials.deck.tint for i in lib.sets["many"]}, {(.2, .2, .6)})
        for field, message in (("materials: {palette: gone}", "no palette 'gone'"), ("materials: {palette: schemes}", "test-only is a material of any"), ("materials: {palette: walls}", "every choice is a mapping"),
                               ("shape: {min: 1, max: 2}", "takes choices or a palette"), ("shape.size: {min: 1, max: 2}", "no 'size'"), ("shape.scale: {min: 1, max: 9}", "greater than 2")):
            with self.subTest(field):
                self.refused(message, pier=BASE, many=f"id: many\nextends: pier\nvariants: {{count: 2, seed: 3, fields: {{{field}}}}}", **self.PALETTES)

    def test_a_change_of_a_named_finish_keeps_the_finish(self):
        child = "id: dark\nextends: painted\nmaterials: {deck: {brightness: 0.5, hue: 120}}"
        lib = self.library(pier=BASE, painted="id: painted\nextends: pier\nmaterials: {deck: red}", dark=child, **self.PALETTES)
        np.testing.assert_allclose(lib.resolve("dark").materials.deck.tint, (.1, .3, .1))

    def test_a_slot_that_follows_another(self):
        slots = dict(deck=d.Finish("timber", (.5, .5, .5), .4), steel="deck")
        with mock.patch.dict(defs.generators(), {"test-pier": replace(defs.generators()["test-pier"], materials=slots)}):
            lib = self.library(pier=BASE, other="id: other\nextends: pier\nmaterials: {deck: {brightness: 0.5}, steel: {wear: 0.9}}")
            first, other = (lib.resolve(n).materials for n in ("pier", "other"))
        self.assertEqual(first.steel, first.deck); self.assertEqual((other.steel.tint, other.steel.wear, other.deck.wear), (other.deck.tint, .9, .4))
        with self.assertRaisesRegex(TypeError, "no slot before it"):
            d.generator("test-wrong", parameters={}, materials=dict(steel="deck", deck=slots["deck"]))(pier)

    def test_collection(self):
        lib = self.library(pier=BASE, many=self.SET, all="""
kind: collection
id: harbour
title: Harbour
members:
  - {definition: pier}
  - {definition: many}
  - {definition: pier, variants: {count: 2, seed: 1, fields: {parameters.length: {min: 10, max: 20}}}}
""")
        self.assertEqual(lib.sets["harbour"], ["pier", *lib.sets["many"], "harbour-pier-001", "harbour-pier-002"])
        self.assertEqual(lib.resolve("harbour-pier-002").part, "harbour_pier_002")


class PartTest(Case):
    def test_a_definition_takes_the_place_of_a_part(self):
        lib = self.library(pier=BASE, other=BASE.replace("id: pier", "id: aaa")); old = [Part(n, n, "land", None) for n in "xyz"]
        self.assertEqual([p.name for p in lib.parts("AF-PROP-001", (old[0], d.Defined("pier"), old[1]))], ["x", "pier", "y", "aaa"])
        for legacy, message in (((Part("pier", "", "land", None),), "made by Python and by"), ((d.Defined("gone"),), "no definition makes")):
            with self.assertRaisesRegex(DefinitionError, message):
                lib.parts("AF-PROP-001", legacy)

    def chunks(self, text):
        design = self.library(pier=BASE + text).resolve("pier")
        k = Kit(1, 0, "pier"); design.draw(k); return design, k.chunks

    def test_shape(self):
        plain, old = self.chunks(""); self.assertNotIn("shape", plain.record); self.assertIsNone(self.chunks("shape: {scale: 1}\nlook: {hue: 0}\n")[0].shape)
        def volume(chunks): return sum(np.einsum("ij,ij->i", c[0][c[6][:, 0]], np.cross(c[0][c[6][:, 1]], c[0][c[6][:, 2]])).sum() for c in chunks) / 6
        for text, factor in (("scale: 1.5", 1.5 ** 3), ("stretch: [1.2, 1, 0.8]", .96), ("mirror: true", 1), ("lean: 10, leanTowards: 90", 1)):
            design, new = self.chunks(f"shape: {{{text}}}\n")
            self.assertAlmostEqual(volume(new) / volume(old), factor, 5)        # closed and with the outside outside
            for c in new:                                                       # normals stand on the faces
                a, b, e = (c[0][c[6][:, i]] for i in range(3)); self.assertGreater(np.einsum("ij,ij->i", unit(np.cross(b - a, e - a)), c[1][c[6][:, 0]]).min(), .99)
        _, new = self.chunks("shape: {stretch: [2, 1, 1]}\n"); ratio = [np.ptp(b[2], 0) / np.ptp(a[2], 0) for a, b in zip(old, new)]
        self.assertAlmostEqual(np.max(ratio), 2, 3); self.assertAlmostEqual(np.min(ratio), 1, 3)     # boards keep their width
        _, new = self.chunks("shape: {lean: 30}\n")
        p, q = (np.concatenate([c[0] for c in x]) for x in (old, new)); top = p[:, 1].argmax(); self.assertLess(q[top, 2], p[top, 2]); np.testing.assert_allclose(q[:, 1], p[:, 1])

    def test_look(self):
        rgb = np.array([[.6, .2, .2], [.5, .5, .5], [0, 0, 0], [1, 1, 1]])
        np.testing.assert_allclose(d.shifted(rgb), rgb); np.testing.assert_allclose(d.shifted(rgb[0], 120, 1, .5), (.1, .3, .1)); np.testing.assert_allclose(d.shifted(rgb[1], 90, 2, 1), rgb[1])
        _, old = self.chunks(""); design, new = self.chunks("look: {saturation: 0, wear: 0.9, snow: 2}\n")
        np.testing.assert_allclose(np.ptp(new[0][3][:, :3], axis=1), 0, atol=1e-12); self.assertEqual(new[0][3][:, 3].max(), 1); np.testing.assert_allclose(new[0][5], old[0][5] * 2)
        glass = [(c[0], c[1], c[2], c[3], np.full_like(c[4], defs.INDEX["glass"]), *c[5:]) for c in old]
        np.testing.assert_array_equal(d.recoloured(glass, design.look)[0][3], glass[0][3]); np.testing.assert_array_equal(d.recoloured(old, design.look, paint=False)[0][3], old[0][3])

    def test_a_structure_inside_another_keeps_its_own_shape(self):
        lib = self.library(pier=BASE + "shape: {stretch: [1.5, 1, 1]}\n", yard="id: yard\ngenerator: test-pier\npart: {asset: AF-PROP-001}\nparameters: {length: 4}\ncomponents: [{id: two, type: structure, definition: pier, position: [30, 0, 0], rotation: {yaw: 90}}]")
        k = Kit(1, 0, "yard"); lib.resolve("yard").draw(k); p = np.concatenate([c[0] for c in k.chunks]); p = p[p[:, 0] > 10]
        np.testing.assert_allclose(((p.min(0) + p.max(0)) / 2)[[0, 2]], (30, 0), atol=1); self.assertGreater(np.ptp(p[:, 2]), 35)

    def test_levels_share_one_design(self):
        part = self.library(pier=BASE).resolve("pier").as_part(); boxes = []
        for detail in range(3):
            k = Kit(1, detail, "pier"); part.make(k); p = np.concatenate([c[0] for c in k.chunks]); boxes.append([p.min(0), p.max(0)])
        np.testing.assert_allclose(boxes[1], boxes[0]); np.testing.assert_allclose(boxes[2], boxes[0])

    def test_levels_that_differ_are_found(self):
        x = self.library(pier=BASE).resolve("pier"); self.assertEqual(defs.levels(x), [])
        def shrinks(k, parameters, components, materials):
            for _ in range(1 + 60 * k.detail):
                k.box((0, 0, 0), (20 - 6 * k.detail, 2, 4), "timber")
        problems = defs.levels(replace(x, generator=replace(x.generator, make=shrinks)))
        self.assertRegex(problems[0], "triangles do not go down"); self.assertRegex(problems[1], "outline of level 1 is 3.0")

    def test_cache_key_follows_the_design_and_not_the_file(self):
        def key(text, **other):
            lib = self.library(pier=text, **other)
            with mock.patch.object(defs, "library", lambda: lib), mock.patch.object(made, "parts_of", lambda a: lib.parts(a, ())), \
                    mock.patch.object(cache, "sources", lambda *m: ()), mock.patch.dict(os.environ, AF_CACHE=tempfile.gettempdir() + "/af-no-such"):
                return made.part_key("AF-PROP-001", "pier", "fixture", 1)
        first = key(BASE)
        self.assertEqual(first, key("# said differently\n" + BASE.replace("length: 24", "length: 24.0"), other=BASE.replace("id: pier", "id: aaa")))
        self.assertNotEqual(first, key(BASE.replace("length: 24", "length: 25")))
        child = "id: pier\nextends: deep\npart: {asset: AF-PROP-001}"; base = BASE.replace("id: pier", "id: deep")
        self.assertNotEqual(key(child, deep=base), key(child, deep=base.replace("pitch: 40", "pitch: 41")))

    def test_reading_another_design_must_be_said(self):
        lib = self.library(pier=BASE); self.addCleanup(defs._resolved.cache_clear)
        with mock.patch.object(defs, "library", lambda: lib):
            self.assertEqual(defs.resolve("pier").parameters.length, 24)
            for reads in ((), ("pier",)):
                with mock.patch.object(d, "READING", [reads]):
                    if reads:
                        defs.resolve("pier")
                    else:
                        with self.assertRaisesRegex(DefinitionError, "add it to Part"):
                            defs.resolve("pier")


SHARES = 12


class RepositoryTest(unittest.TestCase):
    def test_every_definition_resolves(self):
        lib = defs.library()
        # The repository inventory is fixed during this test. Building the
        # complete part list for each definition used to resolve every other
        # definition of the same asset again (quadratic for large families).
        parts_by_asset = {}
        for name, asset in lib.made().items():
            with self.subTest(name):
                x = lib.resolve(name)
                self.assertIn(asset, MODULES)
                if asset not in parts_by_asset:
                    parts_by_asset[asset] = {p.name for p in parts_of(asset)}
                self.assertIn(x.part, parts_by_asset[asset])

    def levels_of_detail(self, share):
        """The first and last of every series, and every design with a name of its own. In shares, so that they can run side by side."""
        lib = defs.library(); within = {i for name, members in lib.sets.items() if "variants" in lib.raw[name] or lib.raw[name]["kind"] == "collection" for i in members[1:-1] if i not in lib.raw}
        for name in [name for name in lib.made() if name not in within][share::SHARES]:
            with self.subTest(name):
                self.assertEqual(defs.levels(lib.resolve(name)), [])

    def test_assets_of_definitions_build_and_say_so(self):
        wanted = {asset: [p.name for p in parts_of(asset)[:2]] for asset in DEFINED}; wanted = {a: names for a, names in wanted.items() if names}
        with tempfile.TemporaryDirectory() as out:
            info = b.build("fixture", out=out, assets=tuple(wanted), parts=[n for names in wanted.values() for n in names])
        for asset, names in wanted.items():
            self.assertEqual([p["part"] for p in info[asset]["parts"]], sorted(names))
            for part in info[asset]["parts"]:
                said = part["definition"]; self.assertEqual(said["sha256"], defs.digest(defs.resolve(said["id"]))); self.assertTrue(said["sources"])
                self.assertLess(part["bounds"][0][1], -.8)

    def test_code_does_not_depend_on_all_definitions(self):
        names = {p.name for m in {m for m in MODULES.values()} for p in cache.sources("structures.parts", f"structures.{m}")}
        self.assertFalse({n for n in names if n.endswith(".yaml")} | names & {"definitions.py"})


for _share in range(SHARES):
    setattr(RepositoryTest, f"test_levels_of_detail_{_share + 1:02d}", lambda self, share=_share: self.levels_of_detail(share))


if __name__ == "__main__":
    unittest.main()
