"""Industrial structures from YAML: what was migrated keeps its size, what does not fit is refused, and a design changes by YAML alone. Run from producer/."""
import tempfile
import unittest
from pathlib import Path
import numpy as np
from af_producer.structures import definitions as defs
from af_producer.structures.assets import PLATFORMS, PROPS, parts_of
from af_producer.structures.kit import Kit
from af_producer.yaml_safe import DefinitionError

MIGRATED = {"container_red", "container_blue", "container_white", "container_stack", "fuel_tank_large", "fuel_tanks_small", "radio_mast", "platform_wellhead"}


def box(design, detail=0):
    k = Kit(11, detail, design.part); design.draw(k); p = np.concatenate([c[0] for c in k.chunks]); return p.min(0), p.max(0)


class IndustrialTest(unittest.TestCase):
    def library(self, text):
        """The definitions of the repository and one more."""
        scratch = tempfile.TemporaryDirectory(); self.addCleanup(scratch.cleanup); root = Path(scratch.name)
        for path in defs.ROOT.rglob("*.yaml"):
            if "industrial" in path.parts or "finishes" in path.parts:
                (root / path.name).write_bytes(path.read_bytes())
        (root / "extra.yaml").write_text("schemaVersion: 1\nid: extra\npart: {asset: AF-INDUSTRY-001}\n" + text, encoding="utf-8")
        return defs.Library(root)

    def refused(self, message, text):
        with self.assertRaisesRegex(DefinitionError, message):
            self.library(text).resolve("extra")

    def test_migrated_parts_come_from_definitions_and_keep_their_size(self):
        parts = {p.name: p for asset in (PROPS, PLATFORMS) for p in parts_of(asset)}
        for name in MIGRATED:
            self.assertIsNotNone(parts[name].design, name)
        for name, low, high in (("container_stack", (-2.57, -1.04, -4.3), (4.5, 5.19, 5.1)), ("fuel_tank_large", (-6.94, -3, -7.82), (6.94, 9.29, 6.94)),
                                ("radio_mast", (-9.36, -2.97, -10.55), (9.36, 32.6, 5.66)), ("platform_wellhead", (-10.99, -47.07, -10.99), (28.39, 32.7, 10.99))):
            for have, want in zip(box(parts[name].design), (low, high)):          # as the Python parts measured
                np.testing.assert_allclose(have, want, atol=.02, err_msg=name)

    def test_what_does_not_fit_is_refused(self):
        hall = "extends: industrial-hall\ncomponents:\n"
        for message, text in (("does not fit in the front wall", hall + "  - {id: gate, type: roller-door, host: front, position: [14, 0, 0]}"),
                              ("overlaps one", hall + "  - {id: one, type: window-band, host: back, position: [0, 2, 0]}\n  - {id: two, type: service-door, host: back, position: [1, 1, 0]}"),
                              ("does not go on the roof", hall + "  - {id: one, type: canopy, host: roof}"),
                              ("needs a wall", hall + "  - {id: gate, type: roller-door}"),
                              ("starts inside the plinth", hall + "  - {id: one, type: window-band, host: back, position: [0, 0.2, 0]}"),
                              ("too steep", "extends: industrial-hall\nparameters: {roof: {type: single, pitch: 30}}"),
                              ("stair climbs at", "extends: fuel-tank-large\nparameters: {stair: {sweep: 50}}"),
                              ("no room for pipes", "extends: fuel-tank-large\nparameters: {bund: {half: 5}}"),
                              ("hangs in the air", "generator: shipping-containers\ncomponents: [{id: a, type: shipping-container}, {id: b, type: shipping-container, position: [0, 5.2, 0]}]"),
                              ("stands free", "extends: radio-mast\nparameters: {height: 70}"),
                              ("do not fit between the legs", "extends: platform-wellhead\nparameters: {wells: {columns: 6}}"),
                              ("no headroom", "extends: platform-wellhead\nparameters: {main: 15}")):
            with self.subTest(message):
                self.refused(message, text)

    def test_a_new_hall_needs_yaml_only(self):
        x = self.library("""
extends: workshop-hall
parameters: {length: 36, eaves: 8, roof: {type: flat}}
materials: {cladding: sheet-ochre}
changes: {remove: [bay-1], set: {bay-2: {height: 6, open: 1}}}
""").resolve("extra")
        self.assertEqual(x.parameters.width, 15); self.assertEqual(x.materials.cladding.tint, (.66, .46, .18)); self.assertNotIn("bay-1", [c.id for c in x.components])
        lo, hi = box(x, 1); self.assertGreater(hi[0] - lo[0], 36)

    def test_holes_are_where_the_openings_are(self):
        """A wall is cut for its doors at every level: what stands open must not be closed by sheet."""
        from af_producer.structures.surfaces import INDEX
        x = self.library("extends: industrial-hall\nparameters: {drifts: 0}\ncomponents: [{id: gate, type: roller-door, host: front, position: [5, 0, 0], width: 4, height: 4, open: 1}]").resolve("extra")
        for detail in range(2):
            k = Kit(11, detail, x.part); x.draw(k)
            for c in k.chunks:
                if c[4][0] in (INDEX["corrugated"], INDEX["concrete"]):
                    t = c[0][c[6]]; m = t.mean(1)                # seen from the front, x runs to the left
                    closed = (np.abs(t[:, :, 2] + 8).max(1) < .1) & (np.abs(m[:, 0] + 5) < 1.8) & (m[:, 1] > .5) & (m[:, 1] < 3.8)
                    self.assertFalse(closed.any(), (detail, c[4][0]))

    def test_seeded_sets_are_stable_and_differ(self):
        again = defs.Library(defs.ROOT)
        for name, count in (("estate-shed", 6), ("farm-tank", 5)):
            ids = defs.library().sets[name]; self.assertEqual(len(ids), count); digests = [defs.digest(defs.library().resolve(i)) for i in ids]
            self.assertEqual(len(set(digests)), count); self.assertEqual(digests, [defs.digest(again.resolve(i)) for i in ids])


if __name__ == "__main__":
    unittest.main()
