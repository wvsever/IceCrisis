"""AFR-21: age controls preserve geometry and existing mask semantics."""
import unittest
import numpy as np
from af_producer.structures.kit import Kit
from af_producer.structures.weathering import WeatheringProfile


class WeatheringTest(unittest.TestCase):
    def test_age_exposure_and_maintenance(self):
        def wear(age=20, exposure=.5, maintenance=.5, salt=0., contact=0.):
            return WeatheringProfile(age, exposure, maintenance, salt, contact).wear_for("painted-steel", .3)
        self.assertEqual(wear(age=0), 0)
        self.assertGreater(wear(age=40), wear())
        self.assertGreater(wear(exposure=1), wear(exposure=0))
        self.assertGreater(wear(maintenance=0), wear(maintenance=1))
        self.assertGreater(wear(salt=1), wear())
        self.assertGreater(wear(contact=1), wear())
        self.assertLessEqual(wear(age=200, exposure=1, maintenance=0, salt=1, contact=1), .85)

    def test_material_response_and_special_channels(self):
        p = WeatheringProfile(30, exposure=1, maintenance=0, salt=1)
        self.assertGreater(p.wear_for("painted-steel", .3), p.wear_for("brick", .3))
        for surface in ("glass", "snow", "ice", "foliage"):
            self.assertEqual(p.wear_for(surface, .42), .42)
        self.assertEqual(p.wear_for("painted-steel", .3, .7), p.wear_for("painted-steel", .3, .7))

    def test_invalid_profiles(self):
        for kwargs in ({"age_years": -1}, {"age_years": float("nan")},
                       {"age_years": True}, {"age_years": 2, "salt": 1.1},
                       {"age_years": 2, "maintenance": float("inf")}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                WeatheringProfile(**kwargs)
        with self.assertRaises(ValueError):
            WeatheringProfile(2).wear_for("brick", -.1)

    def test_kit_geometry_unchanged_and_lod_stable(self):
        profile = WeatheringProfile(35, exposure=.8, maintenance=.2, salt=.7)
        values = []
        for detail in range(3):
            plain, aged = Kit(11, detail, "witness"), Kit(11, detail, "witness")
            plain.box((0, 1, 0), (2, 2, 2), "painted-steel", wear=.3)
            with aged.using(weathering=profile):
                aged.box((0, 1, 0), (2, 2, 2), "painted-steel", wear=.3)
            self.assertIsNone(aged.weathering)
            self.assertEqual(len(plain.chunks), len(aged.chunks))
            for a, b in zip(plain.chunks, aged.chunks):
                for i in (0, 1, 2, 4, 5, 6):
                    np.testing.assert_array_equal(a[i], b[i])
                np.testing.assert_array_equal(a[3][:, :3], b[3][:, :3])
                self.assertTrue(np.all(a[3][:, 3] == .3))
                self.assertTrue(np.all(b[3][:, 3] == b[3][0, 3]))
                values.append(b[3][0, 3])
        self.assertTrue(all(v == values[0] for v in values))
        self.assertNotEqual(values[0], .3)


    def test_generator_conditions_are_visual_only(self):
        # Same seed and part name are essential for matched geometry.
        from af_producer.structures.station import generator
        from af_producer.structures.surfaces import INDEX

        for detail in range(3):
            with self.subTest(detail=detail):
                def draw(condition):
                    k = Kit(11, detail, "generator")
                    generator(k, condition=condition)
                    self.assertIsNone(k.weathering)
                    return k.chunks

                baseline = draw("legacy")
                new, maintained, aged = (draw(c) for c in ("new", "maintained", "aged"))
                repeat = draw("maintained")
                self.assertEqual(len(baseline), len(new))
                self.assertEqual(len(baseline), len(maintained))
                self.assertEqual(len(baseline), len(aged))
                self.assertEqual(len(baseline), len(repeat))
                steel = 0
                for a, b, c, d, e in zip(baseline, new, maintained, aged, repeat):
                    for candidate in (b, c, d):
                        for i in (0, 1, 2, 4, 5, 6):
                            np.testing.assert_array_equal(a[i], candidate[i])
                        np.testing.assert_array_equal(a[3][:, :3], candidate[3][:, :3])
                    for left, right in zip(c, e):
                        np.testing.assert_array_equal(left, right)
                    if a[4][0] == INDEX["painted-steel"]:
                        steel += 1
                        self.assertTrue(np.all(b[3][:, 3] == 0))
                        self.assertTrue(np.all(c[3][:, 3] > b[3][:, 3]))
                        self.assertTrue(np.all(d[3][:, 3] > c[3][:, 3]))
                        self.assertTrue(np.all(d[3][:, 3] <= .85))
                    if a[4][0] in (INDEX["glass"], INDEX["snow"], INDEX["ice"]):
                        for candidate in (b, c, d):
                            np.testing.assert_array_equal(a[3], candidate[3])
                self.assertGreater(steel, 0)
                # The exposed skid already has greater local wear than the hood.
                self.assertGreater(maintained[0][3][0, 3], maintained[6][3][0, 3])

    def test_generator_catalogue_condition(self):
        from af_producer.structures.items import all_items
        part, family, options = next(entry for entry in all_items()["AF-STATION-001"]
                                     if entry[0].name == "generator")
        self.assertEqual(options["condition"], "maintained")
        self.assertEqual(family.options["condition"][1], "legacy")
        self.assertEqual(part.name, "generator")


    def test_winch_conditions_preserve_geometry_and_rope(self):
        from af_producer.structures.ships import winch
        from af_producer.structures.surfaces import INDEX

        for detail in range(3):
            with self.subTest(detail=detail):
                def draw(condition):
                    k = Kit(11, detail, "trawler")
                    winch(k, (0, 0, 0), w=1.15, r=.55, condition=condition)
                    self.assertIsNone(k.weathering)
                    return k.chunks

                baseline = draw("legacy")
                new, maintained, aged, repeat = (draw(c) for c in
                                                 ("new", "maintained", "aged", "maintained"))
                for candidate in (new, maintained, aged, repeat):
                    self.assertEqual(len(baseline), len(candidate))
                steel_count = 0
                equal_local_wear = set()
                for a, b, c, d, e in zip(baseline, new, maintained, aged, repeat):
                    for candidate in (b, c, d):
                        for i in (0, 1, 2, 4, 5, 6):
                            np.testing.assert_array_equal(a[i], candidate[i])
                        np.testing.assert_array_equal(a[3][:, :3], candidate[3][:, :3])
                    for left, right in zip(c, e):
                        np.testing.assert_array_equal(left, right)
                    if a[4][0] == INDEX["painted-steel"]:
                        steel_count += 1
                        self.assertTrue(np.all(b[3][:, 3] == 0))
                        self.assertTrue(np.all(c[3][:, 3] > 0))
                        self.assertTrue(np.all(d[3][:, 3] > c[3][:, 3]))
                        self.assertTrue(np.all(d[3][:, 3] <= .85))
                        if np.isclose(a[3][0, 3], .3):
                            equal_local_wear.add(float(c[3][0, 3]))
                    else:
                        for candidate in (b, c, d):
                            np.testing.assert_array_equal(a[3], candidate[3])
                if detail < 2:
                    self.assertGreater(steel_count, 0)
                else:
                    self.assertEqual(steel_count, 0)  # existing rope-only distant LOD
                if detail == 0:
                    # Flange and side frame have identical authored susceptibility,
                    # but must now differ because of their exposure.
                    self.assertEqual(len(equal_local_wear), 2)

    def test_winch_definition_opts_in_only_where_authored(self):
        from af_producer.structures import definitions

        library = definitions.library()
        trawler = library.resolve("stern-trawler")
        winches = next(c for c in trawler.components if c.id == "trawl-winches")
        self.assertEqual(winches.condition, "maintained")
        fishing = library.resolve("fishing-boat")
        anchor = next(c for c in fishing.components if c.id == "anchor-winch")
        self.assertEqual(anchor.condition, "legacy")


    def test_architectural_ageing_preserves_reference_and_material_types(self):
        from af_producer.structures import definitions
        from af_producer.structures.design import Settings
        from af_producer.structures.generators.terrace_office import Plan

        design = definitions.library().resolve("aguilonius-headquarters")
        self.assertEqual(design.parameters.ageing, "reference")
        k = Kit(11, 0, "office")
        plans = {condition: Plan(Settings({**design.parameters, "ageing": condition}),
                                 design.components, design.materials)
                 for condition in ("reference", "new", "maintained", "aged")}
        reference = plans["reference"]
        for slot in ("flashing", "vent-pipe", "garage-door", "terrace-edge", "stair-string"):
            for region in ("roof", "runoff", "contact"):
                original = reference.exposed_finish(k, slot, region)
                self.assertEqual(original, design.materials[slot])
                finishes = [plans[c].exposed_finish(k, slot, region)
                            for c in ("new", "maintained", "aged")]
                self.assertEqual(finishes[0].wear, 0)
                self.assertGreater(finishes[1].wear, 0)
                self.assertGreater(finishes[2].wear, finishes[1].wear)
                self.assertLessEqual(finishes[2].wear, .85)
                for finish in finishes:
                    self.assertEqual(finish.surface, original.surface)
                    self.assertEqual(finish.tint, original.tint)
        for condition, plan in plans.items():
            for slot in ("cladding", "plaster", "rain-pipe", "window-sill",
                         "window-frame", "railing", "glass-lit"):
                self.assertEqual(plan.exposed_finish(k, slot, "runoff"), design.materials[slot])
        self.assertEqual(reference.exposed_finish(k, "flashing", "runoff", .1).wear, .1)

    def test_architectural_roof_trim_and_vent_keep_geometry(self):
        from af_producer.structures import definitions
        from af_producer.structures.design import Settings
        from af_producer.structures.generators.terrace_office import Plan, fixture, roof_trim
        from af_producer.structures.surfaces import INDEX

        design = definitions.library().resolve("aguilonius-headquarters")
        vent = next(c for c in design.components if c.type == "vent-pipe")
        for detail in range(3):
            with self.subTest(detail=detail):
                def draw(condition):
                    plan = Plan(Settings({**design.parameters, "ageing": condition}),
                                design.components, design.materials)
                    k = Kit(11, detail, "office")
                    roof_trim(k, plan)
                    fixture(k, plan, vent)
                    return k.chunks

                reference, new, maintained, aged, repeat = (draw(c) for c in
                    ("reference", "new", "maintained", "aged", "maintained"))
                for candidate in (new, maintained, aged, repeat):
                    self.assertEqual(len(reference), len(candidate))
                changed = 0
                for a, b, c, d, e in zip(reference, new, maintained, aged, repeat):
                    for candidate in (b, c, d):
                        for i in (0, 1, 2, 4, 5, 6):
                            np.testing.assert_array_equal(a[i], candidate[i])
                        np.testing.assert_array_equal(a[3][:, :3], candidate[3][:, :3])
                    for left, right in zip(c, e):
                        np.testing.assert_array_equal(left, right)
                    if a[4][0] == INDEX["painted-steel"]:
                        changed += 1
                        self.assertTrue(np.all(b[3][:, 3] == 0))
                        self.assertTrue(np.all(c[3][:, 3] > 0))
                        self.assertTrue(np.all(d[3][:, 3] > c[3][:, 3]))
                    else:
                        for candidate in (b, c, d):
                            np.testing.assert_array_equal(a[3], candidate[3])
                if detail < 2:
                    self.assertGreater(changed, 0)


    def test_nonpainted_film_is_bounded_and_opt_in(self):
        tint = (.72, .70, .68)
        for surface in ("concrete", "concrete-paving", "brick", "moulded", "facade-coating"):
            with self.subTest(surface=surface):
                self.assertEqual(WeatheringProfile(0).film_tint(surface, tint, .3), tint)
                kept = WeatheringProfile(12, maintenance=.8).film_tint(surface, tint, .3)
                aged = WeatheringProfile(35, maintenance=.2).film_tint(surface, tint, .3)
                self.assertTrue(all(0 < a < k < t for a, k, t in zip(aged, kept, tint)))
                self.assertTrue(all(a >= .9 * t for a, t in zip(aged, tint)))
                self.assertEqual(aged, WeatheringProfile(35, maintenance=.2).film_tint(surface, tint, .3))
        for surface in ("glass", "snow", "ice", "foliage", "painted-steel", "brushed-stainless"):
            self.assertEqual(WeatheringProfile(30).film_tint(surface, tint, .3), tint)

    def test_office_film_preserves_wear_and_sill_geometry(self):
        from af_producer.structures import definitions
        from af_producer.structures.design import Settings
        from af_producer.structures.generators.terrace_office import Plan, fixture
        from af_producer.structures.surfaces import INDEX

        design = definitions.library().resolve("aguilonius-headquarters")
        window = next(c for c in design.components if c.id == "front-1")
        for detail in range(3):
            with self.subTest(detail=detail):
                def draw(condition):
                    plan = Plan(Settings({**design.parameters, "ageing": condition}),
                                design.components, design.materials)
                    k = Kit(11, detail, "office")
                    for slot in ("window-sill", "cladding", "brick", "paving", "plaster"):
                        finish = plan.film_finish(k, slot, "runoff")
                        self.assertEqual(finish.wear, design.materials[slot].wear)
                        self.assertEqual(finish.surface, design.materials[slot].surface)
                        if condition in ("reference", "new"):
                            self.assertEqual(finish, design.materials[slot])
                    fixture(k, plan, window)
                    return k.chunks

                reference, new, maintained, aged, repeat = (draw(c) for c in
                    ("reference", "new", "maintained", "aged", "maintained"))
                for candidate in (new, maintained, aged, repeat):
                    self.assertEqual(len(reference), len(candidate))
                changed = 0
                for a, b, c, d, e in zip(reference, new, maintained, aged, repeat):
                    for left, right in zip(a, b):
                        np.testing.assert_array_equal(left, right)
                    for left, right in zip(c, e):
                        np.testing.assert_array_equal(left, right)
                    for candidate in (c, d):
                        for i in (0, 1, 2, 4, 5, 6):
                            np.testing.assert_array_equal(a[i], candidate[i])
                        np.testing.assert_array_equal(a[3][:, 3], candidate[3][:, 3])
                    if a[4][0] == INDEX["concrete"]:
                        changed += 1
                        self.assertTrue(np.all(d[3][:, :3] < c[3][:, :3]))
                        self.assertTrue(np.all(c[3][:, :3] < a[3][:, :3]))
                    else:
                        np.testing.assert_array_equal(a[3], c[3])
                        np.testing.assert_array_equal(a[3], d[3])
                self.assertEqual(changed > 0, detail == 0)


    def test_steel_contact_scratches_are_sparse_and_repeatable(self):
        from af_producer.structures.textures_recipes import Grid, _steel_contact_scratches

        for size in (128, 512, 1024):
            with self.subTest(size=size):
                g = Grid(size, 11, 4.)
                mask = _steel_contact_scratches(g)
                self.assertEqual(mask.shape, (size, size))
                self.assertTrue(np.all(np.isfinite(mask)))
                self.assertGreater(float(mask.max()), .05)
                self.assertLessEqual(float(mask.max()), 1.)
                self.assertLess(float(np.count_nonzero(mask) / mask.size), .08)
                self.assertFalse(np.any(mask[[0, -1], :]))
                self.assertFalse(np.any(mask[:, [0, -1]]))
                np.testing.assert_array_equal(mask, _steel_contact_scratches(g))
                self.assertFalse(np.array_equal(mask, _steel_contact_scratches(Grid(size, 12, 4.))))

    def test_scratch_runoff_follows_gravity_and_wraps(self):
        from af_producer.structures.textures_recipes import Grid, _steel_scratch_runoff

        g = Grid(128, 11, 4.)
        scratches = np.zeros((128, 128), np.float32)
        scratches[124, 48] = 1.
        runoff = _steel_scratch_runoff(g, scratches, np.ones_like(scratches))
        self.assertEqual(float(runoff[124, 48]), 1.)
        self.assertGreater(float(runoff[125, 48]), float(runoff[127, 48]))
        self.assertGreater(float(runoff[0, 48]), float(runoff[2, 48]))
        self.assertGreater(float(runoff[0, 48]), float(runoff[123, 48]))
        self.assertEqual(float(runoff[:, :48].max()), 0.)
        self.assertEqual(float(runoff[:, 49:].max()), 0.)
        self.assertFalse(np.any(_steel_scratch_runoff(g, scratches, np.zeros_like(scratches))))

    def test_painted_steel_retains_ranked_area_and_prioritizes_contact(self):
        from af_producer.structures.textures import _rank, build_surface
        from af_producer.structures.textures_recipes import Grid, painted_steel, _steel_contact_scratches

        g = Grid(512, 11, 4.)
        _, _, _, _, hold = painted_steel(g)
        rank = _rank(hold)
        scratches = _steel_contact_scratches(g)
        core = scratches > .35
        self.assertTrue(np.any(core))
        self.assertLess(float(rank[core].mean()), float(rank[~core].mean()))
        for threshold in (.05, .2, .5, .85):
            self.assertAlmostEqual(float(np.mean(rank < threshold)), threshold, delta=1 / rank.size)
        maps = build_surface("painted-steel", 128, 11, 4.)
        self.assertEqual(set(maps), {"baseColor", "normal", "orm", "paint"})
        np.testing.assert_array_equal(maps["paint"][..., 0], maps["paint"][..., 1])
        np.testing.assert_array_equal(maps["paint"][..., 0], maps["paint"][..., 2])
        for name, pixels in build_surface("painted-steel", 128, 11, 4.).items():
            np.testing.assert_array_equal(pixels, maps[name])


    def test_concrete_spalls_are_sparse_joint_local_and_repeatable(self):
        from af_producer.structures.textures_recipes import Grid, _concrete_joint_chips, _round

        for size in (128, 512, 1024):
            with self.subTest(size=size):
                g = Grid(size, 11, 4.)
                mask = _concrete_joint_chips(g)
                distance = np.minimum(_round(g.u * 2) * 2., _round(g.v * 3) * 4. / 3)
                self.assertTrue(np.all(np.isfinite(mask)))
                self.assertGreater(float(mask.max()), 0.)
                self.assertLessEqual(float(mask.max()), 1.)
                self.assertLess(float(np.count_nonzero(mask) / mask.size), .10)
                self.assertFalse(np.any(mask[distance > .05]))
                np.testing.assert_array_equal(mask, _concrete_joint_chips(g))
                self.assertFalse(np.array_equal(mask, _concrete_joint_chips(Grid(size, 12, 4.))))

    def test_concrete_mineral_fringe_is_source_bound_and_periodic(self):
        from af_producer.structures.textures_recipes import Grid, _concrete_mineral_fringe

        g = Grid(128, 11, 4.)
        source = np.zeros(g.u.shape, np.float32)
        column = np.ones_like(source)
        self.assertFalse(np.any(_concrete_mineral_fringe(g, source, column)))
        source[124, 48] = 1.
        self.assertFalse(np.any(_concrete_mineral_fringe(g, source, 0 * column)))
        fringe = _concrete_mineral_fringe(g, source, column)
        self.assertTrue(np.all((fringe >= 0) & (fringe <= 1)))
        self.assertGreater(float(fringe.max()), 0.)
        np.testing.assert_allclose(
            np.roll(fringe, (9, 7), axis=(0, 1)),
            _concrete_mineral_fringe(g, np.roll(source, (9, 7), axis=(0, 1)), column),
            atol=1e-6)

    def test_concrete_weathering_preserves_material_contract(self):
        from af_producer.structures.textures import build_surface
        from af_producer.structures.textures_recipes import Grid, concrete

        for size in (128, 512):
            with self.subTest(size=size):
                albedo, height, rough, cavity, hold = concrete(Grid(size, 11, 4.))
                self.assertIsNone(hold)
                for field in (albedo, height, rough):
                    self.assertTrue(np.all(np.isfinite(field)))
                self.assertLess(float(np.ptp(height)), .04)
                maps = build_surface("concrete", size, 11, 4.)
                self.assertEqual(set(maps), {"baseColor", "normal", "orm", "paint"})
                self.assertTrue(np.all(maps["paint"] == 255))
                self.assertTrue(np.all(maps["orm"][..., 2] == 0))
                for name, pixels in build_surface("concrete", size, 11, 4.).items():
                    np.testing.assert_array_equal(pixels, maps[name])


    def test_brick_edge_damage_is_sparse_and_fades_at_fixture_resolution(self):
        from af_producer.structures.textures_recipes import Grid, _brick_edge_weathering

        for size in (128, 512, 1024):
            with self.subTest(size=size):
                g = Grid(size, 11, 4.)
                y = g.v * 60
                row, f = np.floor(y).astype(np.int32) % 60, y % 1
                x = g.u * 18 + .5 * (row % 2)
                col, e = np.floor(x).astype(np.int32) % 18, x % 1
                near = np.minimum(np.minimum(e, 1 - e) * 4 / 18,
                                  np.minimum(f, 1 - f) * 4 / 60)
                face = (near >= .004).astype(np.float32)
                mask = _brick_edge_weathering(g, near, face, e, f, row, col)
                self.assertTrue(np.all(np.isfinite(mask)))
                self.assertTrue(np.all((mask >= 0) & (mask <= 1)))
                self.assertFalse(np.any(mask[near >= .019]))
                self.assertFalse(np.any(mask[face == 0]))
                self.assertLess(float(np.count_nonzero(mask) / mask.size), .08)
                np.testing.assert_array_equal(mask,
                    _brick_edge_weathering(g, near, face, e, f, row, col))
                if size == 128:
                    self.assertFalse(np.any(mask))
                else:
                    self.assertGreater(float(mask.max()), 0.)

    def test_brick_drainage_requires_a_source_and_wraps(self):
        from af_producer.structures.textures_recipes import Grid, _brick_drainage

        g = Grid(128, 11, 4.)
        source = np.zeros(g.u.shape, np.float32)
        column = np.ones_like(source)
        self.assertTrue(all(not np.any(m) for m in _brick_drainage(g, source, column)))
        source[124, 48] = 1.
        self.assertTrue(all(not np.any(m) for m in _brick_drainage(g, source, 0 * column)))
        damp, residue = _brick_drainage(g, source, column)
        for mask in (damp, residue):
            self.assertTrue(np.all((mask >= 0) & (mask <= 1)))
            self.assertGreater(float(mask.max()), 0.)
        shifted = _brick_drainage(g, np.roll(source, (7, 9), axis=(0, 1)), column)
        for mask, other in zip((damp, residue), shifted):
            np.testing.assert_allclose(np.roll(mask, (7, 9), axis=(0, 1)), other, atol=1e-6)

    def test_brick_weathering_retains_shallow_dielectric_mortar(self):
        from af_producer.structures.textures import build_surface
        from af_producer.structures.textures_recipes import Grid, brick

        for size in (128, 512):
            with self.subTest(size=size):
                albedo, height, rough, cavity, hold = brick(Grid(size, 11, 4.))
                self.assertIsNone(hold)
                for field in (albedo, height, rough):
                    self.assertTrue(np.all(np.isfinite(field)))
                self.assertLess(float(np.ptp(height)), .008)
                self.assertTrue(np.all((rough >= .60) & (rough <= .96)))
                low, high = height <= np.quantile(height, .10), height >= np.quantile(height, .75)
                self.assertGreater(float(albedo[low].mean() / albedo[high].mean()), .70)
                self.assertGreater(float(rough[low].mean()), float(rough[high].mean()))
                maps = build_surface("brick", size, 11, 4.)
                self.assertTrue(np.all(maps["paint"] == 255))
                self.assertTrue(np.all(maps["orm"][..., 2] == 0))
                for name, pixels in build_surface("brick", size, 11, 4.).items():
                    np.testing.assert_array_equal(pixels, maps[name])


if __name__ == "__main__":
    unittest.main()
