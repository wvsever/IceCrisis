"""Quays and bridges that come from definitions. Run from producer/."""
import tempfile
import unittest
from pathlib import Path
import numpy as np
from af_producer.structures import definitions as defs, design
from af_producer.structures.assets import parts_of
from af_producer.structures.build import SEED
from af_producer.structures.design import Component
from af_producer.structures.kit import Kit
from af_producer.yaml_safe import DefinitionError, load

HARBOUR = "AF-HARBOUR-001"
# The concrete jetty now uses a visual drain grating instead of a solid strip.
# Keep the measured legacy totals and account for the exact surface-area delta:
# one 26 m x .36 m strip (bottom omitted), replaced by inset, side rails,
# end caps and 173 bars at LOD0. LOD1 omits the bars; LOD2 is unchanged.
_DRAIN_OLD_AREA = .36 * 26 + 2 * .018 * (26 + .36)
_DRAIN_FRAME_AREA = .304 * 25.944 + 2 * (.028 * 26 + 2 * .012 * (26 + .028)) + 2 * .304 * (.028 + 2 * .012)
_DRAIN_BAR_AREA = 173 * .304 * (.036 + 2 * .012)
# Two existing hatches, each with 64 raised diamonds made of four triangles.
# The additional area is analytical, not a relaxed whole-asset tolerance.
_HATCH_FACES = 2 * 64 * 4
_HATCH_AREA = 2 * 64 * 2 * np.sqrt((.045 * .012)**2 + (.045 * .003)**2 + (.012 * .003)**2)
BEFORE = {("AF-PROP-001", "jetty_concrete"): (
              (6300 + _HATCH_FACES, 135273 + _HATCH_FACES, 1736.59 + _DRAIN_FRAME_AREA + _DRAIN_BAR_AREA - _DRAIN_OLD_AREA + _HATCH_AREA),
              (1178, 10599, 1635.40 + _DRAIN_FRAME_AREA - _DRAIN_OLD_AREA),
              (136, 838, 1402.16)),
          ("AF-ROAD-001", "bridge_sea_44"): ((335, 3122, 2052.71), (149, 966, 2018.51), (42, 344, 2071.76)),
          ("AF-ROAD-001", "bridge_sea_110"): ((761, 7586, 4959.63), (311, 2406, 4872.62), (66, 872, 5000.23))}


# Exact candidate triangle totals measured by producer CI run 53316042218.
# Only the road paint sweep is intentionally different; legacy bridge
# geometry must continue to meet the original totals and area baseline.
PAINT_TRIANGLES = {"bridge_sea_44": (3128, 974), "bridge_sea_110": (7608, 2434)}


def legacy_asphalt(k, line, half, yellow, edges, tint, middle):
    from af_producer.structures import roads
    x = np.linspace(-half, half, roads._lod(k, 7, 3, 2))
    roads._sweep(k, line, np.stack([x, .05 + .02 * (1 - (x / half) ** 2)], 1),
                 "asphalt", tint, .35, False)
    if k.detail == 2:
        return
    lift = roads._lod(k, .078, .095)
    strip = lambda a, w: [(a - w / 2, lift), (a + w / 2, lift)]
    for s in (-1, 1) if edges else ():
        roads._sweep(k, line, strip(s * (half - .28), .11), "moulded", roads.WHITE, .5, False)
    fine = roads._resample(line, 1.0)
    for i in range(1, len(fine) - 9, 12) if yellow else ():
        roads._sweep(k, fine[i:i + 10:roads._lod(k, 3, 9)], strip(0, .11), "moulded", middle, .45, False)


def legacy_icicles(self, a, b, length=.35, key="ice", spacing=.11, cover=.7, tint=(.86, .93, .97), wear=.35):
    """Previous eave mesh, retained only for the historical harbour baseline."""
    from af_producer.structures.kit import _v
    if self.detail:
        return
    a, b = _v(a), _v(b); m = int(np.linalg.norm(b - a) / spacing)
    for i in range(m):
        t = (i + self.rand((key, i), .1, .9)) / m
        j = t * m * spacing / 1.3; f = j % 1; j = int(j)
        here = self.rand((key, "c", j)) * (1 - f) + self.rand((key, "c", j + 1)) * f
        if here > .2 + .6 * cover or self.rand((key, "s", i)) > cover + .2:
            continue
        h = length * (.15 + .85 * self.rand((key, "h", i)) ** 2.2) * (1.25 - here); r = .006 + .045 * h
        p = a + (b - a) * t; lean = _v((self.rand((key, "x", i), -.03, .03), 0, self.rand((key, "z", i), -.03, .03))) * h
        self.lathe([(0, 0), (r * .22, h * .06), (r * .5, h * .45), (r * .8, h * .8), (r * 1.7, h * 1.02)], "ice", tint, wear, 5, p - (0, h, 0) + lean, crease=80)


def with_icicle_chunks(part, detail, method):
    from unittest.mock import patch
    ice = []
    def record(k, *args, **kwargs):
        start = len(k.chunks)
        method(k, *args, **kwargs)
        ice.extend(k.chunks[start:])
    with patch.object(Kit, "icicles", record):
        chunks = drawn(part, detail)
    ids = {id(c) for c in ice}
    return chunks, ice, [c for c in chunks if id(c) not in ids]


def drawn(part, detail):
    k = Kit(SEED, detail, part.name); part.make(k); return k.chunks


def without_paint(part, detail, asphalt):
    from unittest.mock import patch
    from af_producer.structures import roads
    def bare(k, line, half, yellow, edges, tint, middle):
        return asphalt(k, line, half, False, False, tint, middle)
    with patch.object(roads, "_asphalt", bare):
        return drawn(part, detail)


def area(chunks):
    return sum(np.linalg.norm(np.cross(c[0][c[6][:, 1]] - c[0][c[6][:, 0]], c[0][c[6][:, 2]] - c[0][c[6][:, 0]]), axis=1).sum() / 2 for c in chunks)


def bounds(chunks):
    p = np.concatenate([c[0] for c in chunks]); return p.min(0), p.max(0)


class HarbourTest(unittest.TestCase):
    def refused(self, message, text):
        with tempfile.TemporaryDirectory() as scratch:
            Path(scratch, "thing.yaml").write_text(f"schemaVersion: 1\nid: thing\ntitle: Thing\npart: {{asset: {HARBOUR}}}\nprovenance: {{source: original-design}}\n{text}", encoding="utf-8")
            with self.assertRaisesRegex(DefinitionError, message):
                defs.Library(scratch).resolve("thing")

    def test_what_was_python_is_drawn_as_before(self):
        """Pieces, triangles and surface area: legacy totals plus intentional drain-grating and hatch-tread changes."""
        for (asset, name), levels in BEFORE.items():
            part = next(p for p in parts_of(asset) if p.name == name)
            for detail, (pieces, triangles, surface) in enumerate(levels):
                with self.subTest(name, detail=detail):
                    if name == "jetty_concrete" and detail == 0:
                        old, old_ice, old_rest = with_icicle_chunks(part, detail, legacy_icicles)
                        c, ice, rest = with_icicle_chunks(part, detail, Kit.icicles)
                        self.assertEqual((len(old), sum(len(x[6]) for x in old)), (pieces, triangles))
                        self.assertAlmostEqual(area(old), surface, delta=.01)
                        self.assertEqual((len(c), sum(len(x[6]) for x in c)), (pieces, 137640))
                        self.assertTrue(old_ice and ice)
                        self.assertEqual(len(old_ice), len(ice))
                        self.assertEqual(sum(len(x[6]) for x in ice) - sum(len(x[6]) for x in old_ice), 1855)
                        self.assertAlmostEqual(area(c) - area(ice), area(old) - area(old_ice), delta=.01)
                        for before, after in zip(old_rest, rest, strict=True):
                            for a, b in zip(before, after, strict=True):
                                np.testing.assert_array_equal(a, b)
                        continue
                    c = drawn(part, detail)
                    if name in PAINT_TRIANGLES and detail < 2:
                        from unittest.mock import patch
                        from af_producer.structures import roads
                        # Independently redraw the previous marking algorithm
                        # to retain the exact historical whole-asset regression.
                        with patch.object(roads, "_asphalt", legacy_asphalt):
                            legacy = drawn(part, detail)
                        self.assertEqual((len(legacy), sum(len(x[6]) for x in legacy)), (pieces, triangles))
                        self.assertAlmostEqual(area(legacy), surface, delta=.01)
                        self.assertEqual((len(c), sum(len(x[6]) for x in c)),
                                         (pieces, PAINT_TRIANGLES[name][detail]))
                        # Everything except paint remains bit-for-bit equal.
                        # The new paint's clearance, width, spacing and curve
                        # stations are checked by test_road_surface_contract.
                        previous = without_paint(part, detail, legacy_asphalt)
                        current = without_paint(part, detail, roads._asphalt)
                        for before, after in zip(previous, current, strict=True):
                            for a, b in zip(before, after, strict=True):
                                np.testing.assert_array_equal(a, b)
                    else:
                        self.assertEqual((len(c), sum(len(x[6]) for x in c)), (pieces, triangles))
                        self.assertAlmostEqual(area(c), surface, delta=.01)

    def test_levels_agree_and_get_lighter(self):
        for part in parts_of(HARBOUR):
            with self.subTest(part.name):
                levels = [drawn(part, d) for d in (1, 2)]; counts = [sum(len(c[6]) for c in x) for x in levels]
                self.assertGreater(counts[0], counts[1]); self.assertLess(counts[1], 2500)
                (a, b), (c, e) = map(bounds, levels); np.testing.assert_allclose(a[[0, 2]], c[[0, 2]], atol=1.2); np.testing.assert_allclose(b[[0, 2]], e[[0, 2]], atol=1.2)

    def test_chance_gives_different_designs_and_the_same_ones_again(self):
        for base, count in (("settlement-quays", 6), ("plank-bridges", 4), ("road-bridges", 10), ("village-wharves", 8)):
            names = [f"{base}-{i + 1:03d}" for i in range(count)]; once, again = ([defs.digest(lib.resolve(n)) for n in names] for lib in (defs.Library(defs.library().root), defs.library()))
            self.assertEqual(once, again); self.assertEqual(len(set(once)), count)

    def test_deep_snow_ends_at_the_kerb(self):
        part = next(p for p in parts_of(HARBOUR) if p.name == "settlement_quays_004"); deck = part.make.__self__.parameters
        from af_producer.structures.surfaces import INDEX
        snow = np.concatenate([c[0] for c in drawn(part, 1) if c[4][0] == INDEX["snow"]]); end = snow[:, 2] < -deck.length / 2 + .3
        self.assertTrue(end.any()); self.assertLess(snow[end, 1].max(), deck.deck + .35)

    def drawn_from(self, text, detail):
        with tempfile.TemporaryDirectory() as scratch:
            Path(scratch, "thing.yaml").write_text(f"schemaVersion: 1\nid: thing\ntitle: Thing\npart: {{asset: {HARBOUR}}}\nprovenance: {{source: original-design}}\n{text}", encoding="utf-8")
            made = defs.Library(scratch).resolve("thing")
        k = Kit(SEED, detail, "thing"); made.draw(k); return k.chunks

    def sound(self, text):
        """It can be drawn at every level, without broken numbers, and looks as big from afar."""
        sizes = []
        for detail in range(3):
            c = self.drawn_from(text, detail); self.assertTrue(all(np.isfinite(x[0]).all() and np.isfinite(x[1]).all() for x in c)); sizes.append(bounds(c))
        for a, b in zip(*sizes[::2]):
            np.testing.assert_allclose(a[[0, 2]], b[[0, 2]], atol=1.3)

    def test_every_choice_of_a_bridge_can_be_drawn(self):
        from af_producer.structures.components import bridgework as work
        base = dict(length=90, span=30, height=12, width=10, foot=-9); cases = [dict(pier=x) for x in work.PIERS] + [dict(beams=x) for x in (*work.BEAMS, "viaduct")] + [dict(railing=x) for x in work.RAILINGS]
        cases += [dict(road=x, path="{side: both}") for x in work.ROADS] + [dict(over=x, crown=9) for x in work.OVER] + [dict(over="truss", crown=7, lattice=x) for x in work.LATTICES]
        cases += [dict(over="tied-arch", hangers=x, every_span="true", lean=12) for x in work.HANGERS] + [dict(over="cable-stayed", crown=20, pylon=x) for x in work.PYLONS] + [dict(line="s-bend", bend=8)]
        for case in cases:
            with self.subTest(**case):
                self.sound("generator: girder-bridge\nparameters: {" + ", ".join(f"{n}: {v}" for n, v in (base | case).items()) + "}")

    def test_every_face_and_building_of_a_quay_can_be_drawn(self):
        from af_producer.structures.components import shoreside
        for face in ("concrete", "sheet-pile", "stone", "timber", "piled"):
            with self.subTest(face):
                self.sound(f"generator: quay\nparameters: {{face: {face}, length: 20, deck: 2, head: {{width: 18, length: 8, offset: 2}}}}\ncomponents:\n  - {{id: a, type: ladder, host: head-port}}\n  - {{id: b, type: barrel, position: [6, 0, -15]}}")
        needs = {"containers": ", colours: [red, blue], gaps: 0.5"}
        things = [(t, needs.get(t, "")) for t in shoreside.TYPES] + [("shed", f", roof: {{form: {f}, pitch: 15}}") for f in shoreside.FORMS] + [("shed", f", cladding: {c}") for c in shoreside.CLADDING]
        things += [("shed", f", door: {{kind: {d}, side: both, count: 2, width: 1.5}}") for d in ("sliding", "roller", "double", "open", "none")] + [("lamp", f", style: {x}") for x in shoreside.LAMPS] + [("tank", ", lying: false, band: red")]
        for kind, more in things:                                       # by themselves, because the deck and its snow take long to draw
            with self.subTest(kind + more):
                draw, footprint, _, fields = shoreside.TYPES[kind]; c = Component({"id": "thing", **design.read_fields(fields, load(("{" + more[2:] + "}").encode()), None)}); x, z = footprint(c)
                for detail in range(3):
                    k = Kit(SEED, detail, "thing"); draw(k, c); low, high = bounds(k.chunks); self.assertGreater(high[1], .3); self.assertGreater(low[1], -.7)
                    if kind not in ("gantry-crane", "derrick", "lamp", "flag"):     # those reach out over what is beside them
                        self.assertLess(max(abs(low[0]), high[0]), x + 1.1); self.assertLess(max(abs(low[2]), high[2]), z + 1.1)

    def test_colours_reach_the_drawing(self):
        bridge = "generator: girder-bridge\nparameters: {length: 60, span: 20, height: 9, foot: -9, over: tied-arch, beams: plate, path: {side: port}}\nmaterials: {SLOT: {tint: [0.123, 0.456, 0.789]}}"
        for slot in ("steel", "girders", "railing", "piers", "ends", "kerbs", "path", "cables"):
            with self.subTest(slot):
                self.assertTrue(any(np.allclose(x[3][:, :3], (.123, .456, .789)) for x in self.drawn_from(bridge.replace("SLOT", slot), 1)))

    def test_what_does_not_fit_is_refused(self):
        quay = "generator: quay\ncomponents:\n"
        for message, fittings in (("overlaps", ["{id: a, type: ladder, host: port}", "{id: b, type: tyre-fender, host: port, position: [0, 0, .4]}"]),
                                  ("stands in the way of a ladder", ["{id: a, type: ladder, host: port}", "{id: b, type: bollard, host: port, position: [0, 0, .2]}"]),
                                  ("stands off the deck", ["{id: a, type: barrel, position: [9, 0, 0]}"]), ("lies past the end", ["{id: a, type: bollard, host: port, position: [0, 0, 20]}"]),
                                  ("host must be port or starboard", ["{id: a, type: ladder, host: sea}"])):
            with self.subTest(message):
                self.refused(message, quay + "\n".join(f"  - {f}" for f in fittings))
        for message, settings in (("drive under", "over: cable-stayed, crown: 5"), ("springs", "over: deck-arch, crown: 30"), ("carries nothing", "beams: viaduct, over: truss, crown: 7"), ("of road", "road: one-lane, width: 4, path: {side: both, width: 1.5}")):
            with self.subTest(message):
                self.refused(message, f"generator: girder-bridge\nparameters: {{length: 90, span: 30, height: 12, foot: -9, {settings}}}")
        self.refused("cover the whole end", "generator: quay\nparameters: {head: {width: 10, length: 6, offset: 4}}")
        with self.subTest("foot"):
            self.refused("foot", "generator: girder-bridge")


if __name__ == "__main__":
    unittest.main()
