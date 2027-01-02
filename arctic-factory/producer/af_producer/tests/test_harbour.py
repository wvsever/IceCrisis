"""Quays and bridges that come from definitions. Run from producer/."""
import tempfile
import unittest
from pathlib import Path
import numpy as np
from af_producer.structures import definitions as defs
from af_producer.structures.assets import parts_of
from af_producer.structures.build import SEED
from af_producer.structures.kit import Kit
from af_producer.yaml_safe import DefinitionError

HARBOUR = "AF-HARBOUR-001"
# The concrete jetty now uses a visual drain grating instead of a solid strip.
# Keep the measured legacy totals and account for the exact surface-area delta:
# one 26 m x .36 m strip (bottom omitted), replaced by inset, side rails,
# end caps and 173 bars at LOD0. LOD1 omits the bars; LOD2 is unchanged.
_DRAIN_OLD_AREA = .36 * 26 + 2 * .018 * (26 + .36)
_DRAIN_FRAME_AREA = .304 * 25.944 + 2 * (.028 * 26 + 2 * .012 * (26 + .028)) + 2 * .304 * (.028 + 2 * .012)
_DRAIN_BAR_AREA = 173 * .304 * (.036 + 2 * .012)
BEFORE = {("AF-PROP-001", "jetty_concrete"): (
              (6300, 135273, 1736.59 + _DRAIN_FRAME_AREA + _DRAIN_BAR_AREA - _DRAIN_OLD_AREA),
              (1178, 10599, 1635.40 + _DRAIN_FRAME_AREA - _DRAIN_OLD_AREA),
              (136, 838, 1402.16)),
          ("AF-ROAD-001", "bridge_sea_44"): ((335, 3122, 2052.71), (149, 966, 2018.51), (42, 344, 2071.76)),
          ("AF-ROAD-001", "bridge_sea_110"): ((761, 7586, 4959.63), (311, 2406, 4872.62), (66, 872, 5000.23))}


def drawn(part, detail):
    k = Kit(SEED, detail, part.name); part.make(k); return k.chunks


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
        """Pieces, triangles and surface area: legacy totals plus intentional drain-grating changes."""
        for (asset, name), levels in BEFORE.items():
            part = next(p for p in parts_of(asset) if p.name == name)
            for detail, (pieces, triangles, surface) in enumerate(levels):
                with self.subTest(name, detail=detail):
                    c = drawn(part, detail); self.assertEqual((len(c), sum(len(x[6]) for x in c)), (pieces, triangles)); self.assertAlmostEqual(area(c), surface, delta=.01)

    def test_levels_agree_and_get_lighter(self):
        for part in parts_of(HARBOUR):
            with self.subTest(part.name):
                levels = [drawn(part, d) for d in (1, 2)]; counts = [sum(len(c[6]) for c in x) for x in levels]
                self.assertGreater(counts[0], counts[1]); self.assertLess(counts[1], 2500)
                (a, b), (c, e) = map(bounds, levels); np.testing.assert_allclose(a[[0, 2]], c[[0, 2]], atol=1.2); np.testing.assert_allclose(b[[0, 2]], e[[0, 2]], atol=1.2)

    def test_chance_gives_different_designs_and_the_same_ones_again(self):
        for base, count in (("settlement-quays", 6), ("plank-bridges", 4)):
            names = [f"{base}-{i + 1:03d}" for i in range(count)]; once, again = ([defs.digest(lib.resolve(n)) for n in names] for lib in (defs.Library(defs.library().root), defs.library()))
            self.assertEqual(once, again); self.assertEqual(len(set(once)), count)

    def test_deep_snow_ends_at_the_kerb(self):
        part = next(p for p in parts_of(HARBOUR) if p.name == "settlement_quays_004"); deck = part.make.__self__.parameters
        from af_producer.structures.surfaces import INDEX
        snow = np.concatenate([c[0] for c in drawn(part, 1) if c[4][0] == INDEX["snow"]]); end = snow[:, 2] < -deck.length / 2 + .3
        self.assertTrue(end.any()); self.assertLess(snow[end, 1].max(), deck.deck + .35)

    def test_what_does_not_fit_is_refused(self):
        quay = "generator: quay\ncomponents:\n"
        for message, fittings in (("overlaps", ["{id: a, type: ladder, host: port}", "{id: b, type: tyre-fender, host: port, position: [0, 0, .4]}"]),
                                  ("stands in the way of a ladder", ["{id: a, type: ladder, host: port}", "{id: b, type: bollard, host: port, position: [0, 0, .2]}"]),
                                  ("stands off the deck", ["{id: a, type: barrel, position: [9, 0, 0]}"]), ("lies past the end", ["{id: a, type: bollard, host: port, position: [0, 0, 20]}"]),
                                  ("host must be port or starboard", ["{id: a, type: ladder, host: sea}"])):
            with self.subTest(message):
                self.refused(message, quay + "\n".join(f"  - {f}" for f in fittings))
        with self.subTest("foot"):
            self.refused("foot", "generator: girder-bridge")


if __name__ == "__main__":
    unittest.main()
