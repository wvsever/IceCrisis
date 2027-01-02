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

    def test_detailed_pump_preserves_envelope_and_coarse_geometry(self):
        from af_producer.structures.platforms import pump

        def draw(detail, detailed):
            k = Kit(11, detail, "pump-test")
            pump(k, 0, 0, "test", detailed=detailed)
            p = np.concatenate([c[0] for c in k.chunks])
            return p, sum(len(c[6]) for c in k.chunks)

        counts = []
        for detail in range(3):
            old, before = draw(detail, False)
            new, after = draw(detail, True)
            np.testing.assert_array_equal(new, draw(detail, True)[0])
            self.assertTrue(np.isfinite(new).all())
            # No changes to the skid, outer pipe routing or overall envelope.
            np.testing.assert_allclose(new.min(0), old.min(0), atol=.02)
            np.testing.assert_allclose(new.max(0), old.max(0), atol=.02)
            if detail == 2:
                np.testing.assert_array_equal(new, old)
                self.assertEqual(after, before)
            else:
                self.assertGreater(after, before)
            counts.append(after)
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])

    def test_a_yard_is_level_and_its_lanes_are_ploughed(self):
        parts = {p.name: p for p in parts_of("AF-INDUSTRY-001")}
        low, high = box(parts["ground_works"].design, 1)
        self.assertLess(high[1], .1); self.assertAlmostEqual(low[1], -12, delta=1)   # others stand on its top
        self.assertTrue((high[[0, 2]] - low[[0, 2]] > (176, 116)).all())
        design = parts["works_yard"].design; k = Kit(11, 1, design.part); design.draw(k); p, snow = k.chunks[0][0], k.chunks[0][5]
        lane = (np.abs(p[:, 2] - 13.5) < 2) & (np.abs(p[:, 0]) < 70); between = (np.abs(p[:, 2]) < 7) & (np.abs(p[:, 0]) < 70) & (np.abs(p[:, 0] - 5.5) > 6)
        self.assertLess(snow[lane].mean() + .15, snow[between].mean())
        self.assertLess(p[lane, 1].max(), .1); self.assertGreater(p[:, 1].max(), .5)  # the lanes are flat, the snow lies at the edge
        self.refused("lane 1 leaves the yard", "extends: works-yard\nparameters: {size: [60, 40]}")

    def test_what_does_not_fit_is_refused(self):
        hall = "extends: industrial-hall\ncomponents:\n"
        for message, text in (("does not fit in the front wall", hall + "  - {id: gate, type: roller-door, host: front, position: [14, 0, 0]}"),
                              ("overlaps one", hall + "  - {id: one, type: window-band, host: back, position: [0, 2, 0]}\n  - {id: two, type: service-door, host: back, position: [1, 1, 0]}"),
                              ("does not go on the roof", hall + "  - {id: one, type: canopy, host: roof}"),
                              ("needs a wall", hall + "  - {id: gate, type: roller-door}"),
                              ("starts inside the plinth", hall + "  - {id: one, type: window-band, host: back, position: [0, 0.2, 0]}"),
                              ("too steep", "extends: industrial-hall\nparameters: {roof: {form: mono, pitch: 30}}"),
                              ("stair climbs at", "extends: fuel-tank-large\nparameters: {stair: {sweep: 50}}"),
                              ("no room for pipes", "extends: fuel-tank-large\nparameters: {bund: {half: 5}}"),
                              ("hangs in the air", "generator: shipping-containers\ncomponents: [{id: a, type: shipping-container}, {id: b, type: shipping-container, position: [0, 5.2, 0]}]"),
                              ("stands free", "extends: radio-mast\nparameters: {height: 70}"),
                              ("covers windows", hall + "  - {id: windows, type: window-band, host: back, position: [0, 2, 0]}\n  - {id: wing, type: annex, host: back}"),
                              ("stand in the hall", hall + "  - {id: tower, type: annex, host: back, height: 12}"),
                              ("is too long", "extends: fuel-tank-large\nparameters: {wordmark: {text: NORTHERN LIGHTS, size: 3}}"),
                              ("do not fit between the legs", "extends: platform-wellhead\nparameters: {wells: {columns: 6}}"),
                              ("no headroom", "extends: platform-wellhead\nparameters: {main: 15}")):
            with self.subTest(message):
                self.refused(message, text)

    def test_a_new_hall_needs_yaml_only(self):
        x = self.library("""
extends: workshop-hall
parameters: {length: 36, eaves: 8, roof: {form: flat}}
materials: {facade: sheet-ochre}
changes: {remove: [bay-1], set: {bay-2: {height: 6, open: 1}}}
""").resolve("extra")
        self.assertEqual(x.parameters.width, 15); self.assertEqual(x.materials.facade.tint, (.66, .46, .18)); self.assertNotIn("bay-1", [c.id for c in x.components])
        lo, hi = box(x, 1); self.assertGreater(hi[0] - lo[0], 36)

    def test_every_roof_covers_its_hall_at_every_level(self):
        for form in ("gable", "mono", "flat", "hip", "gambrel", "barrel", "sawtooth", "monitor"):
            x = self.library(f"extends: industrial-hall\nparameters: {{length: 30, width: 16, eaves: 6, drifts: 0, roof: {{form: {form}, pitch: 15, snow: 0, overhang: 0.3}}}}").resolve("extra")
            for detail in range(3):
                with self.subTest(form, detail=detail):
                    k = Kit(11, detail, x.part); x.draw(k); t = np.concatenate([c[0][c[6]] for c in k.chunks]); self.assertTrue(np.isfinite(t).all())
                    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); flat = t[..., [0, 2]][(n[:, 1] > 1e-4) & (t[..., 1].min(1) > 5)]       # what faces the sky
                    for p in ((0, 0), (-14.5, -7.5), (14.5, 7.5), (3, -5), (-7, 6.9), (0, 2.6)):
                        d = [(b[:, 0] - a[:, 0]) * (p[1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (p[0] - a[:, 0]) for a, b in ((flat[:, 0], flat[:, 1]), (flat[:, 1], flat[:, 2]), (flat[:, 2], flat[:, 0]))]
                        self.assertTrue((np.all([q <= 1e-9 for q in d], 0) | np.all([q >= -1e-9 for q in d], 0)).any(), p)

    def test_patterns_keep_their_colours_at_every_level(self):
        x = self.library("extends: industrial-hall\nmaterials: {accent: sheet-ochre}\nparameters: {mix: 0.3, bays: {every: 3}, bands: [{low: 4, high: 5, finish: sheet-red}]}").resolve("extra"); area = []
        for detail in range(3):
            k = Kit(11, detail, x.part); x.draw(k); part = {}
            for c in k.chunks:
                t = c[0][c[6]]; a = np.linalg.norm(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), axis=1).sum() / 2; tint = tuple(np.round(c[3][0][:3], 2)); part[tint] = part.get(tint, 0) + a
            area.append([part[tuple(np.round(x_, 2))] for x_ in ((.66, .46, .18), (.46, .12, .08))])
        np.testing.assert_allclose(area[1], area[0], rtol=.02); np.testing.assert_allclose(area[2], area[0], rtol=.02)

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

    def test_gas_sphere_supports_are_opt_in_and_lod_bounded(self):
        library = defs.library()
        terminal = library.resolve("gas-terminal")
        self.assertTrue(all(c.detailed for c in terminal.components if c.type == "sphere-tank"))
        def variant(enabled):
            value = "true" if enabled else "false"
            return self.library(f"""
extends: gas-terminal
changes:
  set:
    sphere: {{detailed: {value}}}
    sphere-2: {{detailed: {value}}}
    sphere-3: {{detailed: {value}}}
""").resolve("extra")

        def draw(design, detail):
            k = Kit(11, detail, design.part)
            design.draw(k)
            return np.concatenate([c[0] for c in k.chunks]), sum(len(c[6]) for c in k.chunks)

        old, new = variant(False), variant(True)
        for detail in range(3):
            with self.subTest(detail=detail):
                a, n0 = draw(old, detail)
                b, n1 = draw(new, detail)
                np.testing.assert_array_equal(b, draw(new, detail)[0])
                self.assertTrue(np.isfinite(b).all())
                np.testing.assert_allclose(b.min(0), a.min(0), atol=.02)
                np.testing.assert_allclose(b.max(0), a.max(0), atol=.02)
                if detail == 2:
                    np.testing.assert_array_equal(a, b)
                    self.assertEqual(n0, n1)
                else:
                    self.assertGreater(n1, n0)
                    self.assertLess(n1 - n0, 12000)

    def test_horizontal_vessel_manway_detail_is_opt_in(self):
        from af_producer.structures.platforms import vessel, S, LIGHT

        def draw(length, radius, detail, detailed, upright=False):
            k = Kit(11, detail, "vessel-test")
            vessel(k, (0, 0 if upright else radius * 1.4, 0), length, radius,
                   S(LIGHT), "test", upright=upright, detailed=detailed)
            p = np.concatenate([c[0] for c in k.chunks])
            return p, sum(len(c[6]) for c in k.chunks)

        for length, radius in ((9, 1.3), (6, .7)):
            for detail in range(3):
                with self.subTest(length=length, detail=detail):
                    old, n0 = draw(length, radius, detail, False)
                    new, n1 = draw(length, radius, detail, True)
                    self.assertTrue(np.isfinite(new).all())
                    np.testing.assert_array_equal(new, draw(length, radius, detail, True)[0])
                    np.testing.assert_allclose(new.min(0), old.min(0), atol=.03)
                    np.testing.assert_allclose(new.max(0), old.max(0), atol=.03)
                    if detail:
                        np.testing.assert_array_equal(new, old)
                        self.assertEqual(n0, n1)
                    else:
                        self.assertGreater(n1, n0)
                        self.assertLess(n1 - n0, 4000)
        np.testing.assert_array_equal(draw(12, 1.4, 0, False, True)[0],
                                      draw(12, 1.4, 0, True, True)[0])

    def test_pipework_fittings_are_deterministic_and_lod_bounded(self):
        from af_producer.structures.platforms import run, GALV
        points = [(0, 0, 0), (12, 0, 0), (12, 2, 0), (15, 2, 0)]

        def draw(detail, detailed, path=points):
            k = Kit(11, detail, "pipe-test")
            run(k, path, .18, GALV, "test", 4, detailed=detailed)
            return np.concatenate([c[0] for c in k.chunks]), sum(len(c[6]) for c in k.chunks)

        for detail in (0, 1):
            old, n0 = draw(detail, False)
            new, n1 = draw(detail, True)
            self.assertTrue(np.isfinite(new).all())
            np.testing.assert_array_equal(new, draw(detail, True)[0])
            np.testing.assert_array_equal(new, draw(detail, True, [points[0]] + points)[0])
            if detail:
                np.testing.assert_array_equal(old, new)
                self.assertEqual(n0, n1)
            else:
                self.assertGreater(n1, n0)
                self.assertLess(n1 - n0, 4000)
        # Radius .18 is intentionally culled at LOD2 in both modes.
        for detailed in (False, True):
            k = Kit(11, 2, "pipe-test")
            run(k, points, .18, GALV, "test", 4, detailed=detailed)
            self.assertFalse(k.chunks)

    def test_seeded_sets_are_stable_and_differ(self):
        again = defs.Library(defs.ROOT)
        for name, count in (("estate-shed", 6), ("farm-tank", 5), ("park-hall", 12), ("port-tank", 8), ("yard-silo", 8), ("container-load", 8), ("signal-mast", 5)):
            ids = defs.library().sets[name]; self.assertEqual(len(ids), count); digests = [defs.digest(defs.library().resolve(i)) for i in ids]
            self.assertEqual(len(set(digests)), count); self.assertEqual(digests, [defs.digest(again.resolve(i)) for i in ids])


if __name__ == "__main__":
    unittest.main()
