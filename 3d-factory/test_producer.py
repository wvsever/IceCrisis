"""Producer building blocks and orchestration rules. Needs numpy, but not Blender."""
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
import wave
import zlib

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "producer"))
from factory_paths import ASSETS
import audio
import core
import flat
import produce
import rig
try:
    import bpy  # noqa: F401
except ImportError:  # the shapes, motion and encoder below are plain numpy
    sys.modules.update(bpy=mock.MagicMock(), mathutils=mock.MagicMock())
import bear
import bear_coat
import bear_face
import bear_distal
import bear_motion
import bear_rig
import blender_io
import fish
import ice


class AdultDistalAnatomy(unittest.TestCase):
    def test_paw_relief_preserves_sole_and_is_bounded(self):
        for front in (True, False):
            digits = bear_face.toes(front)
            self.assertEqual(len(digits), 5)
            x, y, z = np.meshgrid(np.linspace(-.09, .09, 41),
                                  np.linspace(0, .11, 23),
                                  np.linspace(-.04, .18, 45), indexing="ij")
            points = np.stack([x, y, z], -1)
            offset = bear_distal.dorsal_relief(points, digits, bear_face.DIGIT_SCALE)
            self.assertTrue(np.isfinite(offset).all())
            self.assertTrue((offset[y <= .028] == 0).all())
            self.assertTrue((offset[y >= .091] == 0).all())
            self.assertGreater(offset.max(), .0005)
            self.assertLess(offset.min(), -.0005)
            self.assertGreaterEqual(offset.min(), -.0045 - 1e-12)
            self.assertLessEqual(offset.max(), .0035 + 1e-12)

    def test_wrist_hock_contour_is_local_and_preserves_contact(self):
        wrist = bear_rig.WRIST - bear_rig.SHIFT
        ankle = bear_rig.ANKLE - bear_rig.SHIFT
        points = np.array([[wrist[0], .132, wrist[2]],
                           [ankle[0], .153, ankle[2]],
                           [wrist[0], .020, wrist[2]],
                           [ankle[0], .250, ankle[2]]])
        offset = bear_distal.wrist_relief(points, wrist, ankle)
        self.assertTrue(np.isfinite(offset).all())
        self.assertGreater(offset[0], .001)
        self.assertGreater(offset[1], .001)
        np.testing.assert_array_equal(offset[2:], 0.)

    def test_pad_profile_flattens_dome_without_moving_attachment_rim(self):
        for rings, segments, height, floor in ((5, 14, .0058, .0012),
                                               (6, 22, .0066, .0010),
                                               (5, 14, .0056, .0012)):
            outline = lambda a: (.016 * np.cos(a), .012 * np.sin(a))
            v, tri = bear_face.pad(.004, .012, outline, height, floor, rings, segments)
            a = np.linspace(0, 2 * np.pi, segments, endpoint=False)
            b = np.linspace(0, 1.95, rings + 1)[1:]
            old_heights = floor + height * (1 - np.cos(b))
            heights = v[1:, 1].reshape(rings, segments)
            self.assertEqual(len(v), 1 + rings * segments)
            self.assertEqual(len(tri), (2 * rings - 1) * segments)
            self.assertEqual(v[0, 1], floor)
            np.testing.assert_allclose(heights[-1], old_heights[-1], atol=1e-12)
            np.testing.assert_allclose(v[-segments:, 0], .004 + .016 * np.cos(a) * np.sin(1.95))
            np.testing.assert_allclose(v[-segments:, 2], .012 + .012 * np.sin(a) * np.sin(1.95))
            self.assertTrue((heights[:-1] < old_heights[:-1, None]).all())
            self.assertTrue((np.diff(heights, axis=0) > 0).all())
            self.assertTrue((heights > floor).all())
            edges = v[tri[:, 1:]] - v[tri[:, :1]]
            self.assertGreater(np.linalg.norm(np.cross(edges[:, 0], edges[:, 1]), axis=1).min(), 0.)

    def test_claw_path_tracks_digit_without_changing_root_or_sagittal_profile(self):
        for front in (True, False):
            for (knuckle, end, tip), scale in zip(bear_face.toes(front), bear_face.DIGIT_SCALE):
                bend = .20 + .65 * np.linspace(0, 1, 6)
                step = np.stack([0 * bend, .10 - np.sin(bend), np.cos(bend)], 1)
                step *= (.034 if front else .029) * scale / 5
                old = np.array([end, .0375, tip + .007]) + np.cumsum(step, 0) - step[0]
                path = bear_distal.claw_path(knuckle, end, tip, scale, front)
                np.testing.assert_allclose(path[:2], old[:2], atol=1e-12)
                np.testing.assert_allclose(path[:, 1:], old[:, 1:], atol=1e-12)
                self.assertTrue((np.diff(path[:, 2]) > 0).all())
                self.assertTrue((np.diff(path[:, 1]) < 0).all())
                self.assertLessEqual(np.abs(path[:, 0] - end).max(), .0035 + 1e-12)
                self.assertAlmostEqual(path[-1, 0] - end, np.clip(.25 * (end - knuckle), -.0035, .0035))
        self.assertEqual(len(bear_face.claws()), 20)

    def test_pad_material_mirrors_and_is_chunk_independent(self):
        from bear_pad_material import pad_material, paw_coordinates
        for front in (True, False):
            x, z = np.meshgrid(np.linspace(-.04, .04, 25),
                               np.linspace(.003, .095, 27), indexing="ij")
            local = np.stack([x.ravel(), np.full(x.size, .004), z.ravel()], axis=1)
            left = bear_face.paw_place(local, front, 1)
            right = bear_face.paw_place(local, front, -1)
            recovered, actual_front = paw_coordinates(left)
            np.testing.assert_allclose(recovered, local[:, [0, 2]], atol=1e-12)
            self.assertTrue((actual_front == front).all())
            result = pad_material(left)
            mirror = pad_material(right)
            chunks = [pad_material(left[:100]), pad_material(left[100:])]
            for i, values in enumerate(result):
                self.assertTrue(np.isfinite(values).all())
                np.testing.assert_allclose(values, mirror[i], atol=1e-12)
                np.testing.assert_allclose(values, np.concatenate([c[i] for c in chunks]), atol=1e-12)
            color, rough, relief = result
            self.assertTrue(((color >= 0) & (color < .4)).all())
            self.assertTrue(((rough >= .80) & (rough <= .97)).all())
            self.assertLessEqual(np.abs(relief).max(), .00040)
            self.assertGreater(np.ptp(relief), .00010)

    def test_pad_papillae_are_bounded_and_continuous_across_cells(self):
        from bear_pad_material import papillae
        x = np.arange(-8, 9) * .0028
        uv = np.stack([x, np.full(len(x), .0011)], axis=1)
        a = papillae(uv - [1e-9, 0])
        b = papillae(uv + [1e-9, 0])
        self.assertTrue(((a >= 0) & (a <= 1)).all())
        np.testing.assert_allclose(a, b, atol=1e-5)

    def test_pad_material_is_restricted_to_pad_texels(self):
        from bear_pad_material import pad_material
        points = np.array([[.12, .003, .08], [.12, .003, .09],
                           [.12, .003, .10]])
        normals = np.tile([0., -1., 0.], (3, 1))
        kinds = np.array([bear_coat.PAD, bear_coat.FUR, bear_coat.NOSE])
        with mock.patch("bear_pad_material.pad_material", wraps=pad_material) as bake:
            color, rough, _, relief = bear_coat.coat(points, normals, kinds)
        np.testing.assert_array_equal(bake.call_args.args[0], points[:1])
        expected = pad_material(points[:1])
        np.testing.assert_allclose(color[:1], expected[0])
        np.testing.assert_allclose(rough[:1], expected[1])
        np.testing.assert_allclose(relief[:1], expected[2])

    def test_existing_heel_attachment_guard_remains_valid(self):
        bear.verify_heel_pad_embedding()


class Geometry(unittest.TestCase):
    def test_surface_nets_is_closed_outward_and_accurate(self):
        v, q = core.surface_nets(lambda p: np.linalg.norm(p, axis=-1) - 1, (-1.3,) * 3, (1.3,) * 3, .1)
        self.assertLess(np.abs(np.linalg.norm(v, axis=1) - 1).max(), 1e-3)
        directed = np.concatenate([q[:, [i, (i + 1) % 4]] for i in range(4)])
        edges = {tuple(e) for e in directed.tolist()}
        self.assertEqual(len(edges), len(directed))
        self.assertTrue(all((b, a) in edges for a, b in edges))
        a, b, c = v[q[:, 0]], v[q[:, 1]], v[q[:, 2]]
        self.assertTrue((np.einsum("ij,ij->i", np.cross(b - a, c - a), a) > 0).all())

    def test_surface_leaving_the_grid_is_refused(self):
        with self.assertRaisesRegex(ValueError, "bounds"):
            core.surface_nets(lambda p: np.linalg.norm(p, axis=-1) - 1, (-.5,) * 3, (.5,) * 3, .1)

    def test_rasterizer_interpolates_and_covers_the_triangle(self):
        uv = np.array([[0, 0], [1, 0], [0, 1.]])
        out, mask = core.rasterize(uv, np.array([[0, 1, 2]]), uv.astype(np.float32), np.array([[0, 1, 2]]), 64)
        self.assertAlmostEqual(mask.mean(), .5, delta=.02)
        # Row 0 is the top of the image, so v decreases downwards.
        np.testing.assert_allclose(out[63, 10], [10.5 / 64, .5 / 64], atol=1e-5)


class Rig(unittest.TestCase):
    def test_two_bone_reaches_target_and_bends_toward_pole(self):
        root, target = np.zeros(3), np.array([0, -.35, .1])
        mid, end = rig.two_bone(root, target, .2, .22, np.array([0, 0, 1.]))
        np.testing.assert_allclose(end, target, atol=1e-9)
        self.assertAlmostEqual(np.linalg.norm(mid), .2)
        self.assertAlmostEqual(np.linalg.norm(end - mid), .22)
        self.assertGreater(mid[2], target[2] / 2)

    def test_two_bone_clamps_unreachable_target(self):
        _, end = rig.two_bone(np.zeros(3), np.array([0, -9., 0]), .2, .2, np.array([0, 0, 1.]))
        self.assertLess(np.linalg.norm(end), .4)

    def test_degenerate_limb_inputs_are_rejected_without_nan(self):
        root = np.zeros(3)
        target = np.array([0., -0.3, 0.])
        pole = np.array([0., 0., 1.])
        with np.errstate(all="raise"):
            for t, a, b, p in ((root, .2, .2, pole),
                               (target, .2, .2, target),
                               (target, .2, .2, np.zeros(3)),
                               (target, .2, 0., pole),
                               (target, np.inf, .2, pole),
                               (np.array([np.nan, 0., 0.]), .2, .2, pole)):
                with self.subTest(target=t, a=a, b=b, pole=p):
                    with self.assertRaises(ValueError):
                        rig.two_bone(root, t, a, b, p)
            with self.assertRaises(ValueError):
                rig.align(root, pole)

    def test_unusual_limb_proportions_preserve_segment_lengths(self):
        root = np.zeros(3)
        pole = np.array([0., 0., 1.])
        for a, b in ((.2, .001), (.001, .2), (.00001, .00001)):
            for distance in (1e-5, .15, 2.):
                target = np.array([0., -distance, 0.])
                mid, end = rig.two_bone(root, target, a, b, pole)
                self.assertAlmostEqual(np.linalg.norm(mid), a, delta=1e-9)
                self.assertAlmostEqual(np.linalg.norm(end - mid), b, delta=1e-9)
                self.assertGreater(mid[2], 0.)
                again = rig.two_bone(root, target, a, b, pole)
                np.testing.assert_array_equal([mid, end], again)

    def test_track_holds_still_between_equal_keys_and_never_overshoots(self):
        at = rig.track([(0, 0), (2, 1), (5, 1), (6, -1)])
        self.assertEqual([at(t) for t in (0, 2, 3.5, 5, 6)], [0, 1, 1, 1, -1])
        self.assertTrue(all(-1 <= at(t) <= 1 for t in np.linspace(0, 6, 61)))
        with self.assertRaisesRegex(ValueError, "order"):
            rig.track([(1, 0), (1, 1)])

    def test_spring_trails_and_settles(self):
        still = rig.spring(np.zeros((9, 3)), 3, .4, .02, 24, False)
        self.assertEqual(np.abs(still).max(), 0)
        t = np.linspace(0, 2 * np.pi, 25)[:, None]
        lag = rig.spring(np.cos(t) * [0, .05, 0], 3, .4, .02, 24, True)
        np.testing.assert_array_equal(lag[0], lag[-1])
        self.assertTrue(0 < np.abs(lag).max() <= .02)

    def test_weights_that_the_export_would_change_are_refused(self):
        obj = mock.Mock()
        for bad in ([[1 - 5e-5, 5e-5, 0, 0, 0]], [[.2] * 5]):
            with self.assertRaisesRegex(ValueError, "change in the export"):
                blender_io.bind(obj, None, list("abcde"), np.array(bad))
            blender_io.bind(obj, None, list("abcde"), rig.limit(np.array(bad)))

    def test_weight_limit(self):
        w = rig.limit(np.random.default_rng(1).random((50, 9)))
        self.assertLessEqual((w > 0).sum(1).max(), 4)
        np.testing.assert_allclose(w.sum(1), 1)


class BearDistalWeights(unittest.TestCase):
    def test_isolation_removes_unrelated_limb_pull_and_preserves_trunk(self):
        from bear_weights import isolate_distal_weights
        bones = bear_rig.skeleton()
        names = list(bones)
        points = np.array([bones[n][0] for n in
                           ("paw.L", "paw.R", "foot.L", "foot.R", "body", "head")])
        w = np.zeros((len(points), len(names)))
        for i, name in enumerate(("paw.L", "paw.R", "foot.L", "foot.R", "body", "head")):
            w[i, names.index(name)] = .65
            w[i, names.index("tail")] = .35
        corrected = isolate_distal_weights(points, names, w, bones)
        np.testing.assert_array_equal(corrected[:4, names.index("tail")], 0.)
        np.testing.assert_array_equal(corrected[4:], w[4:])
        np.testing.assert_allclose(corrected.sum(axis=1), 1.)
        np.testing.assert_array_equal(corrected, isolate_distal_weights(points, names, w, bones))
        # Isolated foreign-joint translation: the old weights drag each paw,
        # whereas the corrected weights leave each paw in place.
        translation = np.array([.1, -.02, .04])
        before = w[:4, names.index("tail"), None] * translation
        after = corrected[:4, names.index("tail"), None] * translation
        self.assertGreater(np.linalg.norm(before), 0.)
        np.testing.assert_array_equal(after, 0.)

    def test_missing_local_influence_falls_back_to_nearest_chain(self):
        from bear_weights import isolate_distal_weights
        bones = bear_rig.skeleton()
        names = list(bones)
        points = np.array([bones["paw.L"][0], bones["foot.R"][0]])
        weights = np.zeros((2, len(names)))
        weights[:, names.index("head")] = 1.
        fixed = rig.limit(isolate_distal_weights(points, names, weights, bones))
        for i, group in enumerate((("upperarm.L", "forearm.L", "paw.L", "fingers.L"),
                                   ("thigh.R", "shin.R", "foot.R", "toes.R"))):
            self.assertEqual(fixed[i, [names.index(n) for n in group]].sum(), 1.)
        self.assertTrue(np.isfinite(fixed).all())

    def test_distal_correction_fades_into_upper_body_and_is_mirrored(self):
        from bear_weights import isolate_distal_weights
        bones = bear_rig.skeleton()
        names = list(bones)
        heights = np.linspace(.10, .28, 19)
        p = np.column_stack([np.full(len(heights), .118), heights,
                             np.full(len(heights), bones["paw.L"][0][2])])
        points = np.concatenate([p, p * [-1, 1, 1]])
        weights = np.zeros((len(points), len(names)))
        weights[:, names.index("body")] = .5
        weights[:len(p), names.index("forearm.L")] = .5
        weights[len(p):, names.index("forearm.R")] = .5
        fixed = isolate_distal_weights(points, names, weights, bones)
        share = fixed[:, names.index("body")].reshape(2, -1)
        np.testing.assert_allclose(share[0], share[1], atol=1e-12)
        self.assertEqual(share[0, 0], 0.)
        self.assertEqual(share[0, -1], .5)
        self.assertTrue((np.diff(share[0]) >= -1e-12).all())
        self.assertLess(np.abs(np.diff(share[0])).max(), .15)


class BearSurface(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        v, q = core.surface_nets(bear.field, (-.27, -.02, -.72), (.27, .82, .62), .016)
        cls.v = core.largest_component(v, q)[0].astype(np.float64)
        n = core.gradient(bear.field, cls.v.astype(np.float32), .002).astype(np.float64)
        cls.n = n / np.linalg.norm(n, axis=1, keepdims=True)
        cls.q = cls.v - bear_rig.SHIFT
        cls.hair = bear_coat.hair(cls.v, cls.n)

    def test_the_neck_is_drawn_out_without_touching_the_legs_or_bending_the_head(self):
        at = bear_rig.at
        still = np.array([at(0, .49, .02), at(.118, .020, .290), at(.128, .295, .105), at(0, .50, -.30)])
        np.testing.assert_array_equal(bear.reach(still), still)
        head = np.array([bear_rig.EYE, at(.089, .726, .346), at(0, .668, .625), at(0, .608, .555)])
        np.testing.assert_allclose(bear.reach(head), bear.NAPE + bear.NECK_STRETCH + bear.HEAD_SCALE * (head - bear.NAPE), atol=1e-9)

    def test_body_keeps_the_size_that_the_game_collides_with(self):
        size = np.ptp(self.v, axis=0)
        self.assertTrue(.30 < size[0] < .42 and .72 < size[1] < .80 and .98 < size[2] < 1.08, size)
        self.assertAlmostEqual(self.v[:, 1].min(), .0065, delta=.004)  # the pads fill the rest

    def test_hair_is_finite_bounded_and_points_away_from_the_skin(self):
        length = np.linalg.norm(self.hair, axis=1)
        self.assertTrue(np.isfinite(self.hair).all())
        self.assertLess(length.max(), .10)
        furry = bear_coat.bare(self.q) < .5
        self.assertGreater(length[furry].min(), .003)
        rise = (self.hair * self.n).sum(1)[furry] / length[furry]
        self.assertTrue((rise > .25).all() and (rise < .70).all())

    def test_hair_lengths_follow_the_parts_of_the_body(self):
        length, (x, y, z) = np.linalg.norm(self.hair, axis=1), self.q.T
        muzzle = length[(z > .55) & (y > .655)].mean()
        back = length[(y > .63) & (np.abs(z) < .1)].mean()
        belly = length[(self.n[:, 1] < -.9) & (y > .2) & (np.abs(z + .05) < .08)].mean()
        self.assertTrue(muzzle < .015 < .035 < back < .055 < .065 < belly, (muzzle, back, belly))

    def test_pb08_regional_groom_fields_on_current_rest_surface(self):
        fields = bear_coat.grooming_fields(self.v, self.n)
        self.assertEqual(bear_coat.GROOM_FIELD_VERSION, 1)
        np.testing.assert_array_equal(fields["tip_m"], self.hair)
        for key, values in fields.items():
            self.assertTrue(np.isfinite(values).all(), key)
            if key != "tip_m":
                self.assertEqual(values.shape, (len(self.v),), key)
                self.assertTrue((values >= 0).all(), key)
                self.assertTrue((values <= 1).all(), key)
        self.assertTrue((fields["underfur_length_m"] <= fields["guard_length_m"]).all())
        self.assertTrue((fields["underfur_density"] >= fields["guard_density"]).all())
        x, y, z = self.q.T
        back = (y > .63) & (np.abs(z) < .1)
        muzzle = (z > .55) & (y > .655)
        paw = y < .055
        for key in ("guard_length_m", "guard_density"):
            self.assertGreater(fields[key][back].mean(), fields[key][muzzle].mean(), key)
            self.assertGreater(fields[key][back].mean(), fields[key][paw].mean(), key)
        self.assertGreater(fields["wet_clumping"][back].mean(), fields["dry_clumping"][back].mean())
        self.assertTrue((fields["snow_retention"][self.n[:, 1] <= 0] == 0).all())
        np.testing.assert_allclose(np.linalg.norm(bear_coat.lay(self.v, self.n), axis=1), 1, atol=1e-6)
        np.testing.assert_allclose(np.sum(bear_coat.lay(self.v, self.n) * self.n, axis=1), 0, atol=1e-6)

    def test_pb08_small_batches_are_shape_safe_and_deterministic(self):
        p = self.v[:3]
        n = self.n[:3]
        first = bear_coat.grooming_fields(p, n)
        second = bear_coat.grooming_fields(p, n)
        self.assertEqual(first["tip_m"].shape, (3, 3))
        for key in first:
            np.testing.assert_array_equal(first[key], second[key])
            if key != "tip_m":
                self.assertEqual(first[key].shape, (3,))
        for key in first:
            np.testing.assert_allclose(first[key], np.concatenate([
                bear_coat.grooming_fields(p[i:i+1], n[i:i+1])[key] for i in range(3)
            ], axis=0), atol=1e-7)

    def test_pb08_density_respects_exposed_facial_skin(self):
        points = np.stack([bear_rig.EYE, bear_rig.at(0, .668, .625)])
        fields = bear_coat.grooming_fields(points, np.tile([0., 0., 1.], (2, 1)))
        for key in ("guard_length_m", "underfur_length_m", "guard_density", "underfur_density", "snow_retention"):
            np.testing.assert_array_equal(fields[key], np.zeros(2))

    def test_bare_skin_carries_no_hair(self):
        points = np.stack([bear_rig.EYE, bear_rig.at(0, .668, .625)])
        self.assertEqual(np.abs(bear_coat.hair(points, np.tile([0, 0, 1.], (2, 1)))).max(), 0)

    def test_the_mouth_lining_moves_as_one_where_it_touches(self):
        points = np.array([[0, 0, 0], [0, 0, 0], [0, 0, 1e-5], [0, 0, 1e-3], [.1, 0, 0]])
        np.testing.assert_array_equal(bear_face.close_corners(points, np.array([0, .3, .2, .4, .5])), [0, 0, 0, .4, .5])

    def test_closed_lids_meet_and_cover_the_opening_and_open_ones_clear_it(self):
        upper, lower = bear_face.lid(True), bear_face.lid(False)
        turned = [(p[0] - bear_rig.EYE) @ rig.rx(a).T for p, a in ((upper, bear_rig.LID_CLOSED), (lower, bear_rig.LIDLOW_CLOSED))]
        np.testing.assert_allclose(turned[0][:13], turned[1][:13], atol=1e-9)  # the first row is the edge
        az, el = bear_face.opening(np.linspace(0, 2 * np.pi, 60))
        edge = bear_face.seam(az)
        self.assertTrue((el.max() < 46) and (el.min() > -58) and (np.abs(az) < 62).all() and (edge < 25).all())
        for (points, *_), sign in ((upper, 1), (lower, -1)):
            d = (points[:13] - bear_rig.EYE) / np.linalg.norm(points[:13] - bear_rig.EYE, axis=1)[:, None]
            across = np.degrees(np.arctan2(d @ bear_face.OUT, d @ bear_face.GAZE))
            height = np.interp(az, across, np.degrees(np.arcsin(d @ bear_face.UP)))
            half = sign * (el - edge) > 5
            self.assertTrue((sign * (height - el)[half] > -2).all(), (sign * (height - el)[half]).min())

    def test_lids_clear_cornea_through_sampled_blinks(self):
        # Check vertices, edge midpoints and triangle centres, not just
        # the closed seam. Both mirrored sides have identical distances.
        for upper, angle in ((True, bear_rig.LID_CLOSED), (False, bear_rig.LIDLOW_CLOSED)):
            v, tri, _, _ = bear_face.lid(upper)
            triangles = (v - bear_rig.EYE)[tri]
            samples = np.concatenate([v - bear_rig.EYE, triangles.mean(1),
                                      ((triangles + np.roll(triangles, 1, axis=1)) / 2).reshape(-1, 3)])
            for t in np.linspace(0, 1, 33):
                p = samples @ rig.rx(angle * t).T
                radius = np.linalg.norm(p, axis=1)
                polar = np.arccos(np.clip((p @ bear_face.GAZE) / radius, -1, 1))
                self.assertGreater((radius - bear_face.cornea_radius(polar)).min(), .0001, (upper, t))

    def test_eye_mesh_and_dark_brown_texture_are_deterministic(self):
        v, tri, uv, n = bear_face.eye()
        radius = np.linalg.norm(v - bear_rig.EYE, axis=1)
        polar = np.arccos(np.clip(((v - bear_rig.EYE) @ bear_face.GAZE) / radius, -1, 1))
        np.testing.assert_allclose(radius, bear_face.cornea_radius(polar), atol=1e-8)
        self.assertTrue(np.isfinite(n).all() and uv.min() >= 0 and uv.max() <= 1)
        self.assertEqual(len(uv), 3 * len(tri))
        self.assertLess(len(tri), 800)  # bounded per-eye geometry, not a frame-time budget
        tex = bear_face.eye_texture()
        np.testing.assert_array_equal(tex, bear_face.eye_texture())
        self.assertEqual(tex.shape, (256, 256, 3))
        iris = tex[128, 164].astype(int)
        pupil = tex[128, 128].astype(int)
        self.assertTrue(iris[0] > iris[1] > iris[2])
        self.assertGreater(iris.sum(), pupil.sum())

    def test_mouth_parts_hang_from_their_own_joints(self):
        parts = bear_face.jaws()
        count = {joint: sum(j == joint for _, j in parts) for joint in ("head", "jaw", "tongue")}
        self.assertEqual(count, {"head": 17, "jaw": 17, "tongue": 1})
        for (v, t, uv, n), _ in parts:
            self.assertTrue(np.isfinite(n).all() and uv.min() >= 0 and uv.max() <= 1)
            self.assertEqual(len(uv), 3 * len(t))
            self.assertLess(bear.field(v.astype(np.float32)).max(), 0)  # inside the closed mouth

    def test_orbital_opening_retains_posterior_skull_and_bilateral_symmetry(self):
        eye = bear_rig.EYE
        points = np.stack([eye + .014 * bear_face.GAZE,
                           eye + .018 * bear_face.GAZE,
                           eye - .024 * bear_face.GAZE])
        distance = bear.field(points)
        self.assertTrue((distance[:2] > .002).all(), distance)
        self.assertLess(distance[2], 0.)
        np.testing.assert_allclose(distance, bear.field(points * [-1, 1, 1]), atol=1e-7)

    def test_ear_bowl_is_open_but_retains_rim_and_posterior_wall(self):
        points = np.stack([bear_rig.at(.092, .733, .360),
                           bear_rig.at(.092, .733, .344),
                           bear_rig.at(.086, .745, .346)])
        distance = bear.field(points)
        self.assertGreater(distance[0], .002)
        self.assertTrue((distance[1:] < 0.).all(), distance)
        np.testing.assert_allclose(distance, bear.field(points * [-1, 1, 1]), atol=1e-7)

    def test_facial_recesses_preserve_remote_skin_and_mouth_seam(self):
        points = np.array([[.15, .55, -.10], [.11, .13, .20],
                           [.03, bear_face.mouth(.59), .59]])
        original = np.full(len(points), -.006)
        np.testing.assert_allclose(bear.facial_recesses(points, original), original, atol=1e-7)

    def test_muzzle_follicles_are_lateral_bounded_and_asymmetric(self):
        points = np.array([[.035, .650, .570], [-.035, .650, .570],
                           [0., .650, .570], [.035, .650, .570],
                           [.035, .630, .450], [.035, .620, .570]])
        normals = np.array([[1., 0, 0], [-1., 0, 0], [1., 0, 0],
                            [-1., 0, 0], [1., 0, 0], [1., 0, 0]])
        mask = bear_coat.follicle_mask(points, normals)
        self.assertAlmostEqual(mask[0], 1.)
        self.assertLess(mask[1], .25)
        np.testing.assert_array_equal(mask[2:], 0.)
        np.testing.assert_array_equal(mask, bear_coat.follicle_mask(points, normals))
        self.assertTrue(((mask >= 0) & (mask <= 1)).all())

    def test_ear_bowl_keeps_pale_rim_and_shorter_inner_fur(self):
        q = np.array([[.092, .733, .358], [-.092, .733, .358],
                      [.105, .733, .358], [.092, .733, .340],
                      [.092, .733, .358]])
        n = np.array([[0., 0, 1], [0., 0, 1], [0., 0, 1], [0., 0, 1], [0., 0, -1]])
        mask = bear_coat.ear_recess(q, n)
        np.testing.assert_allclose(mask, [1., 1., 0., 0., 0.])
        p = q + bear_rig.SHIFT
        color, roughness, occlusion, relief = bear_coat.coat(p, n, np.full(len(q), bear_coat.FUR))
        self.assertLess(color[0].mean(), color[2].mean())
        self.assertTrue(np.isfinite([*color.ravel(), *roughness, *occlusion, *relief]).all())
        hair = np.linalg.norm(bear_coat.hair(p, n), axis=1)
        self.assertLess(hair[0], .65 * hair[2])

    def test_ten_pads_and_claws_belong_to_each_pair_of_paws(self):
        claws = bear_face.claws()
        self.assertEqual(len(claws), 20)
        for (v, _, _, _), joint in claws:
            self.assertEqual(np.sign(v[:, 0]).min(), np.sign(v[:, 0]).max())
            self.assertEqual(np.sign(v[0, 0]), bear_rig.side_of(joint))
            self.assertGreater(v[:, 1].min(), 0)
        self.assertGreater(bear_face.pads()[0][:, 1].min(), 0)

    def test_locks_are_rooted_in_long_hair_and_leave_the_skin(self):
        w = np.eye(3)[np.arange(len(self.v)) % 3]
        v, tri, uv, normal, weight = bear_coat.locks(self.v, self.n, self.hair, w, 200)
        self.assertEqual((len(v), len(tri), len(uv)), (1600, 1200, 3600))
        self.assertTrue(np.isfinite(v).all() and np.isfinite(normal).all())
        depth = bear.field(v.astype(np.float32)).reshape(200, 4, 2).mean(2)
        self.assertLess(np.abs(depth[:, 0]).max(), .012)
        self.assertGreater(np.median(depth[:, 3]), .012)


class BearMotion(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.bones = bear_rig.skeleton()
        cls.targets = []

        def reach(root, target, a, b, pole):
            cls.targets.append(np.linalg.norm(target - root) / (a + b))
            return rig.two_bone(root, target, a, b, pole)
        with mock.patch.object(bear_motion, "two_bone", reach):
            cls.clips = bear_motion.clips(cls.bones)

    # Frames at 24 per second that the game's timing relies on; idle loops by its own length.
    FRAMES = {"walk": 27, "run": 14, "gallop": 31, "crouch": 15, "launch": 10, "airborne": 25, "catch": 15, "land": 21, "swim": 33, "climb": 41}

    def path(self, clip, bone):
        return np.array([pose.pos[bone] for pose in self.clips[clip]])

    def ground(self, tip):
        return self.bones[tip][0][1] + 1e-6

    def test_clips_keep_their_lengths(self):
        lengths = {name: len(poses) for name, poses in self.clips.items()}
        self.assertTrue(97 <= lengths.pop("idle") <= 289)
        self.assertEqual(lengths, self.FRAMES)

    def test_loops_close_and_documented_transitions_meet(self):
        loops = ("idle", "walk", "run", "gallop", "airborne", "swim")
        chains = (("idle", "crouch", "launch", "airborne", "catch", "airborne", "land", "idle"), ("swim", "climb", "idle"))
        for a, b in [(c, c) for c in loops] + [pair for c in chains for pair in zip(c, c[1:])]:
            end, start = self.clips[a][-1], self.clips[b][0]
            for bone in self.bones:
                np.testing.assert_allclose(end.rot[bone], start.rot[bone], atol=1e-9, err_msg=f"{a} -> {b}: {bone}")
                np.testing.assert_allclose(end.pos[bone], start.pos[bone], atol=1e-9, err_msg=f"{a} -> {b}: {bone}")

    def test_gait_swing_matches_stance_velocity_at_both_contacts(self):
        # The canonical walk and lope have different duty factors. Check the
        # continuous target curve, not just the exported 24 Hz sample positions.
        h = 1e-6
        for duty, speed, frames in ((.72, .39, 26), (.43, 1.85, 13)):
            stride = speed * frames / bear_motion.FPS * duty
            def forward(t):
                return bear_motion.step(t, duty, stride, .06)[0]
            expected = -stride / duty
            for contact in (0., duty, 1.):
                with self.subTest(duty=duty, contact=contact):
                    at = forward(contact)
                    self.assertAlmostEqual((at - forward(contact - h)) / h, expected, delta=1e-4)
                    self.assertAlmostEqual((forward(contact + h) - at) / h, expected, delta=1e-4)
            self.assertAlmostEqual(forward(0) - forward(duty), stride)
            self.assertAlmostEqual(forward(0), forward(1))

    def test_gait_lateral_and_toe_velocity_settle_at_contacts(self):
        # Fore/hind channels for both authored gaits: preserve the excursion,
        # but match the zero lateral and toe-turn velocity of stance.
        h = 1e-6
        for duty, speed, frames, out, toe, base in (
                (.72, .39, 26, .036, -.16, -.012),
                (.72, .39, 26, .012, .06, -.006),
                (.43, 1.85, 13, .020, -.10, -.028),
                (.43, 1.85, 13, .015, .05, .022)):
            stride = speed * frames / bear_motion.FPS * duty

            def channels(t):
                return np.array(bear_motion.step(t, duty, stride, .06,
                                                 out=out, toe=toe, base=base)[3:])

            for contact in (0., duty, 1.):
                with self.subTest(duty=duty, toe=toe, contact=contact):
                    at = channels(contact)
                    np.testing.assert_allclose(at, (base, 0), atol=1e-12)
                    np.testing.assert_allclose((at - channels(contact - h)) / h, 0, atol=1e-4)
                    np.testing.assert_allclose((channels(contact + h) - at) / h, 0, atol=1e-4)
            np.testing.assert_allclose(channels((duty + 1) / 2), (base + out, toe), atol=1e-12)

    def test_gait_swing_lift_has_bounded_contact_acceleration(self):
        # Exclude the separate authored heel-strike rise to isolate clearance.
        h = 1e-5
        for duty, speed, frames, lift in ((.72, .39, 26, .060),
                                         (.72, .39, 26, .050),
                                         (.43, 1.85, 13, .085),
                                         (.43, 1.85, 13, .065)):
            stride = speed * frames / bear_motion.FPS * duty

            def height(t):
                return bear_motion.step(t, duty, stride, lift)[1]

            for contact, sign in ((duty, 1), (1., -1)):
                with self.subTest(duty=duty, lift=lift, contact=contact):
                    at = height(contact)
                    one, two = height(contact + sign*h), height(contact + sign*2*h)
                    self.assertAlmostEqual(at, 0., delta=1e-12)
                    self.assertLess(abs((two - 2*one + at) / h**2), .01)
            # Central clearance and peak phase are deliberately unchanged.
            for u in (.15, .25, .5**(1/.85), .75, .85):
                expected = lift * np.sin(np.pi * u**.85)**1.5
                self.assertAlmostEqual(height(duty + (1-duty)*u), expected, delta=1e-12)
            for u in np.linspace(0, 1, 101):
                self.assertGreaterEqual(height(duty + (1-duty)*u), 0.)

    def test_planted_paws_move_back_at_the_documented_speed(self):
        for clip, speed, least in (("walk", .39, 15), ("run", 1.85, 4), ("gallop", bear_motion.GALLOP * 24 / 30, 6)):
            for tip in ("fingers.L", "fingers.R", "toes.L", "toes.R"):
                p = self.path(clip, tip)
                down = p[:, 1] < self.ground(tip)
                planted = down[:-1] & down[1:]
                self.assertGreaterEqual(planted.sum(), least, (clip, tip))
                np.testing.assert_allclose(np.diff(p[:, 2])[planted] * 24, -speed, atol=.01, err_msg=f"{clip} {tip}")
                self.assertLess(np.ptp(p[down, 0]), 1e-9, (clip, tip))

    def test_a_cub_moves_in_its_own_way_over_ground_that_does_not_slip(self):
        bones = bear_rig.export_skeleton(reach=bear_rig.reach_young)
        young = bear_motion.clips(bones, True)
        adult = bear_motion.clips(bones)
        self.assertEqual({k: len(v) for k, v in young.items()}, {k: len(v) for k, v in adult.items() if k != "gallop"})
        for clip, metres, least in (("walk", bear_motion.YOUNG_WALK, 13), ("run", bear_motion.YOUNG_RUN, 3)):
            speed = metres * 24 / (len(young[clip]) - 1)
            for tip in ("fingers.L", "fingers.R", "toes.L", "toes.R"):
                p = np.array([pose.pos[tip] for pose in young[clip]])
                down = p[:, 1] < bones[tip][0][1] + 1e-6
                planted = down[:-1] & down[1:]
                self.assertGreaterEqual(planted.sum(), least, (clip, tip))
                np.testing.assert_allclose(np.diff(p[:, 2])[planted] * 24, -speed, atol=.01, err_msg=f"{clip} {tip}")
        for tip in ("fingers.L", "fingers.R", "toes.L", "toes.R"):
            p = np.array([pose.pos[tip] for pose in young["idle"]])
            down = p[:, 1] < bones[tip][0][1] + 1e-6
            self.assertLess(np.abs(np.diff(p, axis=0)[down[:-1] & down[1:]]).max(), 1e-3, tip)
        # It sits: the rump comes down to the snow and the shoulders stay up. Every clip that follows another still meets it.
        hips, shoulders = (np.array([pose.pos[b][1] for pose in young["idle"]]) for b in ("thigh.L", "upperarm.L"))
        self.assertLess(hips[120], .5 * hips[0])
        self.assertGreater(shoulders[120], .8 * shoulders[0])
        for a, b in (("idle", "idle"), ("walk", "walk"), ("run", "run"), ("airborne", "airborne"), ("swim", "swim"), ("idle", "crouch"), ("crouch", "launch"), ("launch", "airborne"),
                     ("airborne", "catch"), ("catch", "airborne"), ("airborne", "land"), ("land", "idle"), ("swim", "climb"), ("climb", "idle")):
            for bone in bones:
                np.testing.assert_allclose(young[a][-1].rot[bone], young[b][0].rot[bone], atol=1e-9, err_msg=f"{a} -> {b}: {bone}")
                np.testing.assert_allclose(young[a][-1].pos[bone], young[b][0].pos[bone], atol=1e-9, err_msg=f"{a} -> {b}: {bone}")

    def test_a_cub_hops_paddles_and_scrambles_without_slips_pops_or_legs_that_are_too_long(self):
        bones, real, longest = bear_rig.export_skeleton(reach=bear_rig.reach_young), bear_motion.two_bone, []

        def reach(root, target, la, lb, pole):
            longest.append(np.linalg.norm(np.asarray(target) - root) / (la + lb))
            return real(root, target, la, lb, pole)
        with mock.patch.object(bear_motion, "two_bone", reach):
            young = bear_motion.clips(bones, True)
        self.assertLess(max(longest), 1.0)
        tips = ("fingers.L", "fingers.R", "toes.L", "toes.R")
        path = lambda clip, tip: np.array([pose.pos[tip] for pose in young[clip]])
        for clip in ("launch", "land"):
            for tip in tips:
                p = path(clip, tip)
                down = p[:, 1] < bones[tip][0][1] + 1e-6
                self.assertLess(np.abs(np.diff(p, axis=0)[down[:-1] & down[1:]]).max(initial=0), 1e-3, (clip, tip))
                self.assertGreater(p[:, 1].min(), bones[tip][0][1] - 1e-6, (clip, tip))
        # It lands on its fore paws with the rump still in the air, and its nose stays out of the snow.
        ground = {tip: path("land", tip)[:, 1] - bones[tip][0][1] for tip in tips}
        self.assertTrue(all(ground[t][5] < 1e-6 for t in tips[:2])); self.assertTrue(all(ground[t][7] > .1 for t in tips[2:])); self.assertTrue(all(ground[t][11] < 1e-6 for t in tips[2:]))
        self.assertGreater(min(pose.point("jaw", bones["jaw"][1])[1] for pose in young["land"]), .10)
        # Two strokes in the time of the adult's one, and the head stays up out of the water.
        fore = path("swim", "fingers.L")[:-1, 2]
        np.testing.assert_allclose(fore[:16], fore[16:], atol=.02)
        self.assertGreater(min(pose.point("jaw", bones["jaw"][1])[1] for pose in young["swim"]), -bear_motion.SWIM_HEIGHT + .03)
        self.assertLess(np.ptp([pose.pos["head"][1] for pose in young["swim"]]), .06)
        # Its fore paws hold the edge while it slips and kicks.
        for tip in tips[:2]:
            held = np.array([pose.pos[tip] + [0, above, ahead] for pose, (ahead, above) in ((young["climb"][f], bear_motion.climb_path(f)) for f in range(10, 19))])
            self.assertLess(np.ptp(held[:, 2]), .02, tip)
        most = {"launch": .85, "airborne": .5, "land": .85, "swim": .75, "climb": .85}
        for clip, limit in most.items():
            for bone, (_, _, parent) in bones.items():
                if parent is None or bone.startswith(("lid", "ear")):
                    continue
                local = np.array([pose.rot[parent].T @ pose.rot[bone] for pose in young[clip]])
                turn = np.arccos(np.clip((np.einsum("nij,nij->n", local[:-1], local[1:]) - 1) / 2, -1, 1))
                self.assertLess(turn.max(), limit, (clip, bone, int(turn.argmax())))

    def test_a_cubs_lips_leave_its_nose_and_chin_alone(self):
        z = np.linspace(.44, .62, 40)
        for y in (.575, .655, .70):
            self.assertEqual(np.abs(bear_rig.young_lips(np.stack([0 * z, 0 * z + y, z], 1))).max(), 0)
        middle, beside, corner = bear_rig.young_lips(np.array([[0, .622, .60], [.022, .619, .59], [.03, .622, .505]]))
        self.assertGreater(middle, beside + .004)
        self.assertGreater(corner, beside + .004)

    def test_standing_paws_never_slide(self):
        for clip in ("idle", "crouch", "launch", "land"):
            for tip in ("fingers.L", "fingers.R", "toes.L", "toes.R"):
                p = self.path(clip, tip)
                down = p[:, 1] < self.ground(tip)
                planted = down[:-1] & down[1:]
                self.assertLess(np.abs(np.diff(p, axis=0)[planted]).max(initial=0), 1e-3, (clip, tip))

    def test_landing_puts_the_paws_down_on_time(self):
        for tip, frame in (("fingers.L", 4), ("fingers.R", 4), ("toes.L", 7), ("toes.R", 7)):
            pose = self.clips["land"][frame]
            self.assertLess(pose.pos[tip][1], self.ground(tip), tip)
            paw = {"fingers": "paw.", "toes": "foot."}[tip[:-2]] + tip[-1]
            self.assertAlmostEqual(pose.rot[paw][1, 1], 1, places=3, msg=tip)  # flat

    def test_climbing_paws_hold_the_ice_along_the_path_of_the_game(self):
        game = ASSETS / "game/src/simulation"
        source = (game / "constants.ts").read_text() + (game / "shapes.ts").read_text()

        def constants(name):
            return [float(x) for x in re.findall(rf"\b{name}: (-?[\d.]+)", source)]
        (swim,), (clearance,), (inset,) = constants("swimHeight"), constants("bodyClearance"), constants("climbInset")
        self.assertIn("climbTime: 40 / 24", source)
        tops = constants("top")
        self.assertGreaterEqual(len(tops), 2)
        for top in tops:
            held = {tip: [] for tip in ("fingers.L", "fingers.R", "toes.L", "toes.R")}
            for frame, pose in enumerate(self.clips["climb"]):
                # stepClimb: up over the first 70 % of the time, forward over the last 70 %.
                up, along = (float(core.smoothstep(a, b, frame / 40)) for a, b in ((0, .7), (.3, 1)))
                origin = np.array([0, (swim - top) * (1 - up), -clearance + (clearance + inset) * along])
                for tip in held:
                    held[tip].append(pose.pos[tip] + origin - [0, self.bones[tip][0][1], 0])
            for tip, points in held.items():
                points = np.array(points)
                on = (np.abs(points[:, 1]) < .015) & (points[:, 2] > 0)
                step = np.linalg.norm(np.diff(points[:, [0, 2]], axis=0), axis=1)
                still = on[:-1] & on[1:] & (step < .015)
                first = int(np.argmax(still))
                self.assertTrue(still.any(), tip)
                if tip.startswith("fingers"):
                    self.assertLessEqual(first, 9, tip)  # soon after the start, 18-23 cm inside the edge: so far that the forearm lies over it
                    self.assertTrue(.18 <= points[first, 2] <= .23, (tip, points[first]))
                    self.assertGreaterEqual(int(np.argmin(still[first:])), 14, tip)
                # Every hold keeps to the one point it began on.
                begin = None
                for i, held_now in enumerate(still):
                    begin = (i if begin is None else begin) if held_now else None
                    if begin is not None:
                        self.assertLess(np.linalg.norm(points[i + 1] - points[begin]), .015, (tip, begin, i))

    def climb_over_ice(self, name, frame):
        ahead, above = bear_motion.climb_path(frame)
        return self.clips["climb"][frame].pos[name] + [0, above, ahead]

    def test_climbing_bear_leans_on_its_forearms_before_it_rises(self):
        for frame in range(41):
            wrists = [self.climb_over_ice("paw." + side, frame) for side in "LR"]
            low = [w for w in wrists if w[2] > 0 and 0 < w[1] < .10]  # flat paws, not claws with the wrist in the air
            chest = self.climb_over_ice("chest", frame)
            if frame >= 9:
                self.assertTrue(low, frame)  # one foreleg carries at any time
            if frame <= 6:
                self.assertLess(chest[1], .02, frame)  # not above the ice before a paw holds
        for frame in range(9, 13):  # the pull begins with both forearms flat, the elbows at the edge
            for side in "LR":
                self.assertLess(self.climb_over_ice("paw." + side, frame)[1], .10, (side, frame))
                self.assertLess(self.climb_over_ice("forearm." + side, frame)[1], .16, (side, frame))

    def test_climbing_trunk_moves_steadily_up_and_onto_the_ice(self):
        path = np.array([self.climb_over_ice("body", frame) for frame in range(41)])
        steps = np.diff(path, axis=0)
        self.assertGreater(steps[2:, 2].min(), 0)
        self.assertGreater(steps[:, 1].min(), -.012)
        self.assertLess(np.linalg.norm(steps, axis=1).max(), .10)
        self.assertLess(np.linalg.norm(np.diff(steps, axis=0), axis=1).max(), .05)

    def test_climbing_hind_legs_do_not_swing_out_sideways(self):
        for frame, pose in enumerate(self.clips["climb"]):
            for side, m in (("L", 1), ("R", -1)):
                self.assertLess(m * pose.pos["foot." + side][0], .26, (side, frame))

    def test_joints_never_pop(self):
        most = {"idle": .3, "walk": .7, "run": .95, "gallop": .65, "crouch": .35, "launch": .65, "airborne": .4, "catch": .45, "land": .75, "swim": .4, "climb": .7}
        for clip, poses in self.clips.items():
            for bone, (_, _, parent) in self.bones.items():
                if parent is None or bone.startswith("lid"):  # a blink is quicker than any limb
                    continue
                local = np.array([pose.rot[parent].T @ pose.rot[bone] for pose in poses])
                turn = np.arccos(np.clip((np.einsum("nij,nij->n", local[:-1], local[1:]) - 1) / 2, -1, 1))
                self.assertLess(turn.max(), most[clip], (clip, bone, int(turn.argmax())))

    def test_jaws_open_wide_and_snap_shut(self):
        jaw = [np.arccos(np.clip((np.trace(p.rot["head"].T @ p.rot["jaw"]) - 1) / 2, -1, 1)) for p in self.clips["catch"]]
        self.assertGreaterEqual(jaw[4], .42)
        self.assertLess(jaw[6], .12)

    def test_swimming_paddle_reversals_have_continuous_velocity(self):
        h = 1e-6
        for t in (0., .5, 1.):
            with self.subTest(phase=t):
                at = np.array(bear_motion.swim_forepaw(t))
                before = np.array(bear_motion.swim_forepaw(t - h))
                after = np.array(bear_motion.swim_forepaw(t + h))
                np.testing.assert_allclose((at - before) / h, (after - at) / h, atol=1e-4)
        np.testing.assert_allclose(bear_motion.swim_forepaw(0), (.325, .280, .278, .035, 0), atol=1e-12)
        np.testing.assert_allclose(bear_motion.swim_forepaw(.5), (-.105, -.120, 2.278, .035, 0), atol=1e-12)

    def test_swimming_pull_is_deeper_and_wider_than_recovery(self):
        samples = np.array([bear_motion.swim_forepaw(t / 1000) for t in range(1001)])
        self.assertGreater(np.ptp(samples[:, 1]), .25)
        self.assertGreater(np.ptp(samples[:, 0]), .40)
        # From the forward reach to the trailing reversal, the paddle moves back;
        # recovery moves forward with the paw raised and closer to the body.
        self.assertTrue((np.diff(samples[:501, 0]) <= 1e-12).all())
        self.assertTrue((np.diff(samples[500:, 0]) >= -1e-12).all())
        # At the same reach the pulling paw is the deeper and the wider one.
        reach = np.linspace(-.10, .32, 60)
        pull, recovery = samples[500::-1], samples[500:]
        for channel, sign in ((1, 1), (3, -1)):
            gap = np.interp(reach, recovery[:, 0], recovery[:, channel]) - np.interp(reach, pull[:, 0], pull[:, channel])
            self.assertGreater((sign * gap).min(), 0)

    def test_swimming_bear_lies_low_with_its_nose_clear(self):
        nose, water = bear_rig.at(0, .667, .613), -bear_motion.SWIM_HEIGHT
        for pose in self.clips["swim"]:
            self.assertGreater(pose.point("head", nose)[1], water + .04)
            self.assertLess(pose.point("head", bear_rig.at(0, 0.737, 0.473))[1], water + .25)

    def test_swimming_bear_sinks_its_rump_and_keeps_its_head_steady(self):
        water, swim = -bear_motion.SWIM_HEIGHT, self.clips["swim"]
        back, eyes = bear_rig.at(0, .60, -.45), bear_rig.at(0, .737, .473)
        self.assertLess(max(p.point("pelvis", back)[1] for p in swim), water + .03)
        trunk = np.array([p.rot["chest"][1, 0] for p in swim])
        level = np.array([p.rot["head"][1, 0] for p in swim])
        self.assertGreater(np.ptp(trunk), .15)
        self.assertLess(np.ptp(level), .5 * np.ptp(trunk))
        self.assertLess(np.ptp([p.point("head", eyes)[1] for p in swim]), .06)

    def test_every_canonical_frame_preserves_rigid_limb_segments(self):
        # Actual author-space poses, not the simplified gameplay proxy.
        chains = [
            tuple(name + "." + side for name in limb)
            for side in ("L", "R")
            for limb in (("upperarm", "forearm", "paw", "fingers"),
                         ("thigh", "shin", "foot", "toes"))
        ]
        for clip, poses in self.clips.items():
            for frame, pose in enumerate(poses):
                for name in self.bones:
                    with self.subTest(clip=clip, frame=frame, bone=name):
                        rotation = pose.rot[name]
                        self.assertTrue(np.isfinite(pose.pos[name]).all())
                        np.testing.assert_allclose(rotation.T @ rotation, np.eye(3), atol=1e-9)
                        self.assertAlmostEqual(np.linalg.det(rotation), 1., delta=1e-9)
                for chain in chains:
                    for parent, child in zip(chain, chain[1:]):
                        rest = np.linalg.norm(self.bones[child][0] - self.bones[parent][0])
                        actual = np.linalg.norm(pose.pos[child] - pose.pos[parent])
                        self.assertAlmostEqual(actual, rest, delta=1e-9,
                                               msg=f"{clip} frame {frame}: {parent} -> {child}")

    def test_limbs_never_overreach_or_collapse(self):
        self.assertLess(max(self.targets), .998)  # beyond this two_bone clamps and the paw slips
        self.assertGreater(min(self.targets), .3)


def decode_png(data):
    """Independent straightforward decoder for the encoder's own output."""
    w, h, kind = int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big"), data[25]
    c = {0: 1, 2: 3, 6: 4}[kind]
    size = int.from_bytes(data[33:37], "big")
    raw = np.frombuffer(zlib.decompress(data[41:41 + size]), np.uint8).reshape(h, w * c + 1).tolist()
    prior, rows = [0] * (w * c), []
    for filter_, *row in raw:
        for i in range(w * c):
            a, b, d = row[i - c] if i >= c else 0, prior[i], prior[i - c] if i >= c else 0
            p = a + b - d
            paeth = min((a, b, d), key=lambda v: abs(p - v))  # min keeps the first on a tie, as PNG requires
            row[i] = (row[i] + (0, a, b, (a + b) // 2, paeth)[filter_]) & 255
        rows.append(row)
        prior = row
    return np.array(rows, np.uint8).reshape(h, w, c)


class Png(unittest.TestCase):
    def test_pixels_survive_every_filter_plan_and_block_edge(self):
        rng = np.random.default_rng(9)
        y, x = np.mgrid[0:300, 0:40]
        ramp = np.stack([x * 3 + y, x * y // 40, 255 - y], -1).astype(np.uint8)
        for a in (ramp, ramp[..., :1], rng.integers(0, 256, (300, 11, 4), np.uint8), np.zeros((1, 1, 3), np.uint8),
                  np.repeat(rng.integers(0, 256, (1, 40, 3), np.uint8), 300, 0)):
            np.testing.assert_array_equal(decode_png(core.png_bytes(a)), a)
        np.testing.assert_array_equal(decode_png(core.png_bytes(ramp[..., 0]))[..., 0], ramp[..., 0])


class Flat(unittest.TestCase):
    def test_coarse_values_stay_within_half_a_step(self):
        a = np.arange(256, dtype=np.uint8)
        for step in (3, 4, 5):
            b = flat.coarse(a, step)
            self.assertLessEqual(np.abs(a.astype(int) - b).max(), step // 2)
            self.assertEqual(b[128], 128)  # a flat normal stays exactly flat

    def test_effect_cells_have_clear_gutters_and_light_hidden_texels(self):
        maps, layout = flat.snow_particles(cell=64)
        for a in map(decode_png, maps["sheet"]):
            cell = a.shape[0] // layout["rows"]
            cells = a.reshape(layout["rows"], cell, layout["columns"], cell, 4).swapaxes(1, 2)
            for edge in (cells[:, :, 0], cells[:, :, -1], cells[:, :, :, 0], cells[:, :, :, -1]):
                self.assertEqual(edge[..., 3].max(), 0)
            self.assertTrue((cells[..., 3].max((2, 3)) > 200).all())
            self.assertGreaterEqual(a[a[..., 3] == 0].reshape(-1, 4)[:, :3].min(), 245)

    def test_tileable_sources_have_no_seam(self):
        wave = flat.spectrum(5, 1.8, 1, 20, size=128)
        for image in (wave, flat.cells(6, 5, 128, .1)[0], flat.warp(wave, 3 * wave, 2 * wave)):
            inner = np.abs(np.diff(image, axis=1)).max()
            self.assertLess(np.abs(image[:, 0] - image[:, -1]).max(), inner * 1.5)

    def test_normals_are_unit_and_opengl_oriented(self):
        y, x = np.mgrid[0:64, 0:64] / 64 * 2 * np.pi
        n = core.tile_normal(np.sin(x) + np.sin(y), 2 * np.pi / 64)
        np.testing.assert_allclose(np.linalg.norm(n, axis=-1), 1, atol=1e-6)
        self.assertLess(n[32, 0, 0], 0)  # rising to the right leans left
        self.assertGreater(n[0, 16, 1], 0)  # rising down the image leans up

    def test_hud_regions_do_not_overlap(self):
        used = np.zeros((1024, 1024), int)
        for x, y, w, h in flat.HUD_REGIONS.values():
            self.assertTrue(x + w <= 1024 and y + h <= 1024)
            used[y:y + h, x:x + w] += 1
        self.assertEqual(used.max(), 1)


class Audio(unittest.TestCase):
    def test_effects_are_deterministic_and_never_clip(self):
        for name, make in audio.GAMEPLAY.items():
            x = make()
            np.testing.assert_array_equal(x, make(), name)
            self.assertLess(np.abs(x).max(), .75)
            self.assertLess(abs(x[-1]), 1e-6)
            self.assertLess(np.abs(x[-audio.RATE // 50:]).max(), .003, name)  # it has died away, not been cut off

    def test_effects_sit_above_the_ambience_at_similar_loudness(self):
        levels = {name: audio.loudness(make()) for name, make in audio.GAMEPLAY.items()}
        self.assertLess(max(levels.values()) - min(levels.values()), 6, levels)
        self.assertGreater(min(levels.values()), audio.loudness(audio.ambience(10)) + 6)

    def test_ambience_loops_without_a_click(self):
        x = audio.ambience(10)
        self.assertLess(np.abs(x[0] - x[-1]).max(), np.abs(np.diff(x, axis=0)).max())


class Encoders(unittest.TestCase):
    def test_wav_reads_back(self):
        samples = np.random.default_rng(3).uniform(-1, 1, (500, 2))
        with wave.open(io.BytesIO(core.wav_bytes(samples, 44100))) as f:
            self.assertEqual(f.getparams()[:4], (2, 2, 44100, 500))
            read = np.frombuffer(f.readframes(500), "<i2").reshape(-1, 2) / 32767
        np.testing.assert_allclose(read, samples, atol=1 / 32767)


class Textures(unittest.TestCase):
    def test_huffman_codes_are_prefix_free_bounded_and_avoid_all_ones(self):
        counts = [1, 1]
        while len(counts) < 24:  # Fibonacci counts force the deepest possible tree
            counts.append(counts[-1] + counts[-2])
        _, code, length = blender_io.huffman(np.repeat(np.arange(24), counts))
        words = [format(code[i], "0%db" % length[i]) for i in range(24)]
        self.assertLessEqual(max(map(len, words)), 16)
        self.assertFalse(any(a != b and b.startswith(a) for a in words for b in words))
        self.assertTrue(all("0" in w for w in words))

    def test_jpeg_is_deterministic_baseline_without_chroma_subsampling(self):
        y, x = np.mgrid[0:45, 0:70]
        pixels = core.to8(np.stack([x / 70, y / 45, .5 + .5 * np.sin(x * .4)], -1))
        data = blender_io.jpeg_bytes(pixels, 95)
        self.assertEqual(data, blender_io.jpeg_bytes(pixels, 95))
        frame = data.index(b"\xff\xc0")
        self.assertEqual(data[frame + 4:frame + 19], bytes([8, 0, 45, 0, 70, 3, 1, 17, 0, 2, 17, 1, 3, 17, 1]))
        scan = data[data.index(b"\xff\xda") + 14:]
        self.assertTrue(scan.endswith(b"\xff\xd9"))
        self.assertTrue(all(b == 0 for a, b in zip(scan[:-2], scan[1:-2]) if a == 255))
        try:
            from PIL import Image
        except ImportError:
            return
        import io
        seen = np.asarray(Image.open(io.BytesIO(data))).astype(int)
        self.assertLess(np.abs(seen - pixels).max(), 12)


class Fish(unittest.TestCase):
    def test_clips_move_in_place_loop_and_keep_the_spine_connected(self):
        bones = fish.skeleton()
        made = fish.clips(bones)
        self.assertEqual({k: len(v) for k, v in made.items()}, {"swim": 25, "leap": 30})
        for name in bones:
            np.testing.assert_allclose(made["swim"][0].rot[name], made["swim"][-1].rot[name], atol=1e-9)
        for pose in made["swim"] + made["leap"]:
            self.assertLess(np.linalg.norm(pose.pos["root"]), .02)
            for a, b in zip(fish.CHAIN, fish.CHAIN[1:]):
                np.testing.assert_allclose(pose.point(a, bones[a][1]), pose.pos[b], atol=1e-9)
        # The tail sweeps much further than the head.
        reach = {b: np.ptp([p.point(b, bones[b][1])[0] for p in made["swim"]]) for b in ("head", "tail.tip")}
        self.assertGreater(reach["tail.tip"], 3 * reach["head"])

    def test_fins_are_rooted_in_the_body_and_thin_at_the_edge(self):
        for (v, tri, uv, n, height), _ in fish.fins():
            half = len(v) // 2
            thickness = np.linalg.norm(v[:half] - v[half:], axis=1)
            self.assertLess(thickness.max(), .003)
            self.assertLess(thickness[height[:half] == 1].max(), 1e-6)
            root = v[height == 0]
            t = np.clip((fish.NOSE - root[:, 2]) / (fish.NOSE - fish.ROOT), 0, 1)
            up, down, _, lift = fish.stations(t)
            self.assertTrue((root[:, 1] < up + lift + .002).all() and (root[:, 1] > lift - down - .002).all())


class Ice(unittest.TestCase):
    def test_floes_keep_the_waterline_at_zero_and_a_walkable_top(self):
        for spec in ice.FLOES.values():
            field = ice.floe_field(spec)
            x, z = np.meshgrid(np.linspace(-1.2, 1.2, 9), np.linspace(-1.2, 1.2, 9))
            at = lambda y: field(np.stack([x, np.full_like(x, y), z], -1).astype(np.float32))
            self.assertTrue((at(0.) < 0).all() and (at(.12) < 0).all() and (at(.40) > 0).all() and (at(-1.4) > 0).all())

    def test_floes_differ_in_plan(self):
        turn = np.linspace(0, 2 * np.pi, 180, endpoint=False)
        way = np.stack([np.cos(turn), 0 * turn, np.sin(turn)], 1)
        reach = {}
        for name, spec in ice.FLOES.items():
            steps = np.linspace(.5, 4, 176)
            inside = ice.outline((way[:, None] * steps[:, None]).astype(np.float32), spec) < 0
            reach[name[-1]] = steps[(inside * np.arange(len(steps))).max(1)]
        across = {k: r[:90] + r[90:] for k, r in reach.items()}
        self.assertEqual("".join(sorted(reach)), "abcde")
        self.assertGreater(across["c"].max() / across["c"].min(), 1.8)
        for other in "abde":
            self.assertLess(across[other].max() / across[other].min(), 1.6, other)
        area = {k: (r ** 2).mean() * np.pi for k, r in reach.items()}
        self.assertLess(area["d"], min(area["a"], area["b"]))
        self.assertGreater(area["e"], max(area["a"], area["b"]))

    def test_blocks_on_the_rim_leave_the_middle_of_the_floe_free(self):
        spec = ice.FLOES["ice-floe-d"]
        blocks = ice.rubble(spec)
        self.assertEqual(len(blocks), spec["rubble"][2])
        for at, size, axes in blocks:
            np.testing.assert_allclose(axes @ axes.T, np.eye(3), atol=1e-9)
            self.assertGreater(ice.outline(at, spec), -.2)
            self.assertLess(size.max(), .45)
        # Above the snow there is something at the rim and nothing in the middle.
        field, turn = ice.floe_field(spec), np.linspace(0, 2 * np.pi, 120, endpoint=False)
        ring = lambda r, y: field(np.stack([r * np.cos(turn), np.full(120, y), r * np.sin(turn)], 1).astype(np.float32))
        self.assertTrue((ring(1.6, .38) > 0).all())
        self.assertTrue(any((ring(r, .38) < 0).any() for r in np.arange(2.0, 2.5, .05)))

    def test_iceberg_wall_does_not_spread_into_a_shelf_at_the_water(self):
        field = ice.berg_field()
        for a in np.linspace(0, 2 * np.pi, 12, endpoint=False):
            ray = np.linspace(0, 16, 1200)[:, None] * [np.cos(a), 0, np.sin(a)]
            reach = [ray[(field((ray + [0, y, 0]).astype(np.float32)) < 0).nonzero()[0].max()] for y in (.35, 2.)]
            self.assertLess(np.linalg.norm(reach[0]) - np.linalg.norm(reach[1]), 1.6)


class Orchestrator(unittest.TestCase):
    def test_every_manifest_asset_has_a_producer(self):
        source = (HERE / "producer" / "worker.py").read_text()
        known = set(flat.MATERIALS) | set(flat.EFFECTS)
        for asset in produce.SPECS:
            self.assertTrue(asset in known or '"%s"' % asset in source, asset)

    def test_output_inside_the_repository_is_refused(self):
        run = subprocess.run([sys.executable, str(HERE / "produce.py"), "--blender", "unused", "--out",
                              str(ASSETS / "candidates" / "refused")], capture_output=True, text=True)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("outside the repository", run.stderr)
        self.assertFalse((ASSETS / "candidates" / "refused").exists())

    def test_symlinked_output_into_the_repository_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp).resolve() / "out"
            (Path(tmp) / "elsewhere").mkdir(), out.mkdir()
            (out / "candidates").symlink_to(Path(tmp) / "elsewhere")
            with self.assertRaisesRegex(ValueError, "escapes"):
                produce.install(Path(tmp), out, produce.SPECS["game-hud"])

    def test_damaged_existing_revision_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            out, blender = Path(tmp).resolve(), Path(tmp) / "python"
            blender.write_text('#!/bin/sh\nwhile [ "$1" != "--python" ]; do shift; done\nshift\nexec "%s" "$@"\n' % sys.executable)
            blender.chmod(0o755)
            row = produce.produce("game-hud", blender, out, "Test", "Test license")
            self.assertEqual(produce.produce("game-hud", blender, out, "Test", "Test license")["revision"], row["revision"])
            (out / row["path"] / "hud.png").write_bytes(b"partial")
            with self.assertRaisesRegex(ValueError, "Canonical validator"):
                produce.produce("game-hud", blender, out, "Test", "Test license")
            self.assertEqual([p.name for p in (out / row["path"]).parent.iterdir()], [row["revision"]])

    def test_failed_worker_exits_nonzero(self):
        with tempfile.TemporaryDirectory() as tmp:
            run = subprocess.run([sys.executable, str(HERE / "produce.py"), "--blender", "/bin/false", "--out", tmp,
                                  "--asset", "game-hud", "--asset", "game-hud"], capture_output=True, text=True)
            self.assertEqual(run.returncode, 1)
            self.assertEqual(run.stdout.count("FAIL"), 1)
            self.assertIn("game-hud", json.loads((Path(tmp) / "production.json").read_text())["failures"])

    def test_master_that_does_not_reproduce_its_runtime_is_refused(self):
        def worker(blender, home, *args):
            if "--reexport" in args:
                args[-1].write_bytes(b"different")
            else:
                folder = args[args.index("--folder") + 1]
                (folder / "model.glb").write_bytes(b"original")
                (folder / "facts.json").write_text(json.dumps({"report": {"blender": produce.BLENDER}}))
        with tempfile.TemporaryDirectory() as tmp, mock.patch.object(produce, "blender_worker", worker):
            with self.assertRaisesRegex(ValueError, "does not reproduce"):
                produce.produce("iceberg", Path("unused"), Path(tmp).resolve(), "Test", "Test license")
            self.assertEqual(list(Path(tmp).iterdir()), [])

    def test_produced_hud_passes_and_tampering_fails_canonical_validation(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "asset"
            folder.mkdir()
            worker = [sys.executable, str(HERE / "producer" / "worker.py"), "--", "--asset", "game-hud", "--folder", str(folder)]
            subprocess.run(worker, check=True)
            facts = json.loads((folder / "facts.json").read_text())
            (folder / "facts.json").unlink()
            m = produce.describe("game-hud", folder, facts, "Test", "Test license")
            (folder / "candidate.json").write_text(json.dumps(m))
            final = folder.rename(Path(tmp) / m["revision"])
            self.assertEqual(json.loads(produce.node(produce.VALIDATE, final, "game-hud"))["revision"], m["revision"])
            with (final / "hud.png").open("ab") as f:
                f.write(b"x")
            with self.assertRaisesRegex(ValueError, "checksum"):
                produce.node(produce.VALIDATE, final, "game-hud")


class GroomRootDistribution(unittest.TestCase):
    def test_weighted_roots_cover_distinct_cells_before_repeating(self):
        # Unequal candidate density, plus a forbidden candidate in another cell.
        points = np.array([[.001, 0, 0], [.002, 0, 0], [.003, 0, 0],
                           [.021, 0, 0], [.041, 0, 0], [.061, 0, 0]])
        weights = np.array([1., 1., 1., .2, .4, 0.])
        def pick(count):
            return bear_coat.lock_roots(points, weights, count, np.random.default_rng(42), cell=.01)
        first = pick(3)
        np.testing.assert_array_equal(first, pick(3))
        self.assertEqual(len(np.unique(np.floor(points[first, 0] / .01))), 3)
        self.assertNotIn(5, first)
        all_roots = pick(5)
        self.assertEqual(len(np.unique(all_roots)), 5)
        np.testing.assert_array_equal(all_roots[:3], first)
        self.assertEqual(len(pick(0)), 0)
        with self.assertRaisesRegex(ValueError, "not enough eligible"):
            pick(6)

    def test_card_roots_follow_anatomical_weight_within_one_cell(self):
        points = np.array([[.001, 0, 0], [.002, 0, 0]])
        weights = np.array([1., .01])
        picks = [bear_coat.lock_roots(points, weights, 1, np.random.default_rng(seed))[0]
                 for seed in range(64)]
        self.assertGreater(picks.count(0), 55)

    def test_card_sampling_is_finite_and_repeatable(self):
        points = np.array([[.001, 0, 0], [.021, 0, 0], [np.nan, 0, 0]])
        weights = np.array([1., np.nan, 1.])
        result = bear_coat.lock_roots(points, weights, 1, np.random.default_rng(7))
        np.testing.assert_array_equal(result, [0])
        with self.assertRaisesRegex(ValueError, "invalid fur lock sampling"):
            bear_coat.lock_roots(points, weights, 1, np.random.default_rng(7), cell=0)



class AdultRigInterface(unittest.TestCase):
    def test_versioned_rest_landmarks_and_hierarchy(self):
        from bear_rig_contract import landmarks, validate_rest
        bones = bear_rig.skeleton()
        contract = landmarks(bones)
        self.assertEqual(contract["version"], "1.0.0")
        self.assertEqual(set(contract["paw_chains"]), {"FL", "FR", "HL", "HR"})
        self.assertEqual(contract["joints"]["head"]["parent"], "neck2")
        broken = dict(bones)
        a, b, parent = broken["paw.L"]
        broken["paw.L"] = (a + np.array([.01, 0, 0]), b, parent)
        with self.assertRaisesRegex(ValueError, "disconnected"):
            validate_rest(broken)
        broken = dict(bones)
        broken["head"] = (bones["head"][0], bones["head"][1], "body")
        with self.assertRaisesRegex(ValueError, "parent"):
            validate_rest(broken)

    def test_neutral_pose_diagnostics_and_negative_rotation(self):
        from bear_rig_contract import pose_diagnostics
        bones = bear_rig.skeleton()
        p = bear_motion.solve(bones, bear_motion.NEUTRAL)
        result = pose_diagnostics(bones, p)
        self.assertLess(result["max_rotation_error"], 1e-8)
        for paw in result["paws"].values():
            self.assertLess(paw["max_joint_gap_m"], 1e-8)
        p.rot["head"][0, 0] = np.nan
        with self.assertRaisesRegex(ValueError, "invalid pose"):
            pose_diagnostics(bones, p)

    def test_export_skeleton_matches_existing_mesh_transform(self):
        from bear_rig_contract import landmarks
        author = bear_rig.skeleton()
        exported = bear_rig.export_skeleton(author)
        for name, (head, tail, parent) in author.items():
            a, b, p = exported[name]
            np.testing.assert_array_equal(a, bear.reach(head))
            np.testing.assert_array_equal(b, bear.reach(tail))
            self.assertEqual(p, parent)
        self.assertGreater(np.linalg.norm(exported["head"][0] - author["head"][0]), .01)
        for name in ("paw.L", "foot.R", "root"):
            np.testing.assert_array_equal(exported[name][0], author[name][0])
        self.assertEqual(landmarks(exported), landmarks(bear_rig.export_skeleton()))

    def test_export_pose_joint_integrity_for_all_clips(self):
        from bear_rig_contract import CLIPS, pose_diagnostics
        bones = bear_rig.export_skeleton()
        motions = bear_motion.clips(bones)
        self.assertEqual(tuple(motions), CLIPS)
        for name, frames in motions.items():
            for i, p in enumerate(frames):
                with self.subTest(clip=name, frame=i):
                    result = pose_diagnostics(bones, p)
                    self.assertLess(result["max_rotation_error"], 1e-8)
                    for paw in result["paws"].values():
                        self.assertLess(paw["max_joint_gap_m"], 1e-8)

    def test_skin_contract_rejects_invalid_weights(self):
        from bear_rig_contract import skin_diagnostics
        bones = bear_rig.skeleton()
        names = ["body", "chest", "head", "neck1", "neck2"]
        self.assertEqual(skin_diagnostics(names, [[.5, .5, 0, 0, 0]], bones)["max_influences"], 2)
        for weights in ([[.2] * 5], [[.3, .3, 0, 0, 0]], [[np.nan, 0, 0, 0, 0]]):
            with self.assertRaises(ValueError):
                skin_diagnostics(names, weights, bones)


if __name__ == "__main__":
    unittest.main()
