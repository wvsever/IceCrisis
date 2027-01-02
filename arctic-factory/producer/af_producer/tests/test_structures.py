"""AF structures: the modelling kit, every generator and the surface sets. Run from producer/."""
import json
import tempfile
import unittest
from pathlib import Path
import numpy as np
from af_producer.glb import read_glb, validate, write_glb
from af_producer.lod import surface_distance
from af_producer.mesh import edge_use, signed_volume
from af_producer.structures import build as b
from af_producer.structures import definitions, landmark
from af_producer.structures.generators import terrace_office as offices
from af_producer.structures.assets import DEFINED, HOUSES, ITEMS, MODULES, PLATFORMS, PROPS, SHIPS, YARD, parts_of
from af_producer.structures.components.facades import staggered_joints
from af_producer.structures.components.openings import vertical_blinds
from af_producer.structures.components.roofs import solar_modules
from af_producer.structures.kit import Kit, Part, _ears, _panes, ROUND_PANE_CELL
from af_producer.structures.spruce import spruce_tree, thin
from af_producer.structures.parts import farthest
from af_producer.structures.surfaces import INDEX, SURFACES
from af_producer.structures.textures import ASSET_ID, write_library


def volume(draw):
    k = Kit(); draw(k)
    return sum(signed_volume(c[0], c[6]) for c in k.chunks)


class KitTest(unittest.TestCase):
    def test_round_pane_uv_marker_preserves_local_coordinates(self):
        for count in (16, 24, 48):
            angle = np.arange(count) * (2 * np.pi / count)
            uv = np.stack((np.cos(angle), np.sin(angle)), axis=1) * .7
            p = np.column_stack((uv, np.zeros(count)))
            n = np.tile((0, 0, 1), (count, 1))
            triangles = np.array([(0, i, i + 1) for i in range(1, count - 1)])
            packed, width, height = _panes(p, n, uv, triangles, np.arange(count))
            cell = np.floor(packed / 16)
            self.assertTrue(np.all(cell[:, 0] >= ROUND_PANE_CELL))
            np.testing.assert_allclose(packed - (cell + .5) * 16, uv, atol=1e-10)
            np.testing.assert_allclose(width, .35)
            np.testing.assert_allclose(height, .35)
            curved = np.column_stack((uv, np.ones(count)))
            packed, _, _ = _panes(p, curved, uv, triangles, np.arange(count))
            self.assertTrue(np.all(np.floor(packed[:, 0] / 16) < ROUND_PANE_CELL))
        uv = np.array([[-.7, -.7], [.7, -.7], [.7, .7], [-.7, .7]])
        p = np.column_stack((uv, np.zeros(4)))
        packed, _, _ = _panes(p, np.tile((0, 0, 1), (4, 1)), uv, np.array([[0, 1, 2], [0, 2, 3]]), np.arange(4))
        self.assertTrue(np.all(np.floor(packed[:, 0] / 16) < ROUND_PANE_CELL))

    def test_solids_are_closed_and_face_outwards(self):
        """Volume by the divergence theorem is right only for closed surfaces wound outwards."""
        n = 64; circle = n / 2 * np.sin(2 * np.pi / n)
        cases = {
            "box": (lambda k: k.box((3, 1, 2), (1, 2, 3), "timber"), 6),
            "beam": (lambda k: k.beam((0, 0, 0), (1, 2, 3), .5, .4, "timber"), 14 ** .5 * .2),
            "prism": (lambda k: k.prism([(0, 0), (2, 0), (2, 1), (1, 1), (1, 2), (0, 2)], 0, 1, "timber"), 3),
            "upright cylinder": (lambda k: k.cylinder((0, 0, 0), (0, 2, 0), 1, "timber", sides=n), 2 * circle),
            "lying cylinder": (lambda k: k.cylinder((0, 5, 0), (2, 5, 0), 1, "timber", sides=n), 2 * circle),
            "bent pipe": (lambda k: k.pipe([(0, 0, 0), (0, 3, 0), (3, 3, 0), (3, 3, 4)], .2, "metal", sides=n), 10 * circle * .04),
        }
        for name, (draw, expected) in cases.items():
            with self.subTest(name):
                self.assertAlmostEqual(volume(draw) / expected, 1, delta=.02)

        def mirrored(k):
            with k.at((4, 0, 0), yaw=30, pitch=20), k.mirror("x"):
                k.box((1, 0, 0), (1, 2, 3), "timber")
        self.assertAlmostEqual(volume(mirrored), 6, places=6)

    def test_panel_leaves_its_holes_open_and_joins_without_cracks(self):
        k = Kit(); k.panel((0, 0, 0), (6, 0, 0), (0, 3, 0), "timber", holes=[(1, 1, 2, 2), (4, .5, 5, 2.5)])
        p, *_, tri = k.chunks[0]; c = p[tri]
        area = np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1).sum() / 2
        self.assertAlmostEqual(area, 18 - 1 - 2)
        self.assertEqual(edge_use(tri)[1:], (0, 0))
        inside = (np.abs(c.mean(1)[:, 0] - 1.5) < .5) & (np.abs(c.mean(1)[:, 1] - 1.5) < .5)
        self.assertFalse(inside.any())

    def test_concave_polygon_and_crossing_refused(self):
        q = np.array([(0, 0), (4, 0), (4, 4), (2, 1), (0, 4)], float); t = q[_ears(q)]
        cross = (t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1])
        self.assertTrue((cross > 0).all()); self.assertAlmostEqual(cross.sum() / 2, 10)

    def test_random_numbers_depend_on_the_key_only(self):
        a, c = Kit(3, 0, "x"), Kit(3, 2, "x"); a.rand("other")
        self.assertEqual(a.rand("k"), c.rand("k")); self.assertNotEqual(a.rand("k"), Kit(4, 0, "x").rand("k"))
        v = np.array([a.rand(i) for i in range(4000)])
        self.assertTrue(v.min() >= 0 and v.max() < 1 and abs(v.mean() - .5) < .03)

    def test_masks(self):
        """Snow lies on the roof, not under it; the covered corner is darker; the surface index survives a round trip."""
        def shed(k):
            k.box((0, 3, 0), (4, .2, 4), "roofing"); k.box((0, .1, 0), (4, .2, 4), "timber"); k.box((9, 1, 0), (1, 1, 1), "glass", wear=.5)
        k = Kit(); shed(k); m = k.mesh(Part("shed", "Shed", "land", shed), (32, 40_000)); m.name = "AF-PROP-001/shed/lod0"
        up = m.normals[:, 1] > .9
        top, floor = up & (m.positions[:, 1] > 3), up & (np.abs(m.positions[:, 1] - .2) < .01) & (np.abs(m.positions[:, [0, 2]]).max(1) < 1.5)
        self.assertGreater(m.colors[top, 0].min(), 200); self.assertLess(m.colors[floor, 0].max(), 60)
        self.assertLess(m.colors[floor, 1].mean(), m.colors[top, 1].mean() - 40)
        self.assertEqual(set(m.colors[:, 3]), {INDEX["roofing"], INDEX["timber"], INDEX["glass"]})
        again = read_glb(write_glb([m]))[0]
        self.assertTrue(np.array_equal(again.tints, m.tints) and np.array_equal(again.colors, m.colors)); self.assertEqual(validate([again]), [])
        again.tints = None
        self.assertRegex(validate([again])[0], "belong together")


    def test_sea_only_wets_what_it_reaches(self):
        """The shader lays no snow on wet surfaces, so a yard that stands in the sea on an apron must say that it is dry."""
        def deck(k):
            k.add([(-2, 0, 2), (2, 0, 2), (2, 0, -2), (-2, 0, -2)], [(0, 1, 2), (0, 2, 3)], [(0, 1, 0)] * 4, [(0, 0)] * 4, "concrete", snow=[0, 1, 1, 0])
        k = Kit(); deck(k); wet, dry = (k.mesh(Part("deck", "Deck", "water", deck, dry=x), (8, 2000)).colors for x in (False, True))
        self.assertGreater(wet[:, 2].min(), 200); self.assertEqual(set(dry[:, 2]), {1}); self.assertEqual(sorted(dry[:, 0]), [0, 0, 255, 255])


class SpruceTest(unittest.TestCase):
    def test_levels_are_the_same_tree_within_budget(self):
        made = []
        for detail, most in ((0, 110_000), (1, 50_000), (2, 5_000)):
            k = Kit(11, detail, "tree"); spruce_tree(k, 15.5, 3.35); p = np.concatenate([c[0] for c in k.chunks])
            self.assertTrue(np.isfinite(p).all()); self.assertLess(sum(len(c[6]) for c in k.chunks), most); made.append((p.min(0), p.max(0)))
            self.assertLess(max(np.abs(c[2]).max() for c in k.chunks), 512)          # the small package has room for texture positions up to 2048
        for lo, hi in made[1:]:
            self.assertLess(np.abs(np.array([lo, hi]) - made[0]).max(), .8)

    def test_both_sides_of_a_leaf_lie_apart(self):
        """In one plane a path tracer shades either of them, and a depth buffer flickers."""
        p = np.array([[(0, 0, 0), (1, 0, 0), (0, 0, 1)], [(0, 0, 0), (0, 0, 1), (1, 0, 0)]], float); up = np.tile((0, 1.0, 0), (2, 1))
        self.assertTrue(np.allclose(thin(p, up), (0, .001, 0)))


def _drifts(k):
    offices.office_drifts(k, landmark.headquarters())


class OfficeTest(unittest.TestCase):
    def test_entrance_paving_and_drift_clearance(self):
        hq = landmark.headquarters()
        from af_producer.structures.houses_snow import drifts
        for detail in (0, 1, 2):
            k = Kit(11, detail, "entrance-paving")
            offices.entrance_paving(k, hq)
            surface = [c for c in k.chunks if np.allclose(c[3][0, :3], hq.finishes["paving"].tint)
                       and np.all(c[1][:, 1] > .99)]
            self.assertEqual(len(surface), len(hq.paving.areas))
            for c, (x0, z0, x1, z1) in zip(surface, hq.paving.areas):
                xyz = c[0]
                self.assertTrue(np.all(np.isfinite(xyz)))
                self.assertTrue(np.all(c[4] == INDEX["concrete-paving"]))
                self.assertTrue(np.allclose(xyz[:, 1], hq.paving.top))
                np.testing.assert_allclose(xyz[:, [0, 2]].min(axis=0), (x0, z0))
                np.testing.assert_allclose(xyz[:, [0, 2]].max(axis=0), (x1, z1))
                self.assertTrue(np.allclose(c[5], 0))
                self.assertTrue(np.all(hq.drift_limit(xyz[:, 0], xyz[:, 2]) < hq.paving.top))
                # Both landing sections are outside the entrance extension.
                self.assertTrue(z0 >= 13.0 or x0 >= 1.0)
            joints = [c for c in k.chunks if np.allclose(c[3][0, :3], hq.finishes["paving-joint"].tint)]
            self.assertEqual(bool(joints), detail == 0)
            for c in joints:
                self.assertTrue(np.all(c[1][:, 1] > .99))
            if detail < 2:
                drift = Kit(11, detail, "office-entry-drift")
                lie = drifts(drift, [(-9, -8, 9, 8), (-11, 8, 1, 13)],
                             (.5, .86), .62, 1.5, height_limit=hq.drift_limit)
                for x, z in ((-1.5, 13.15), (-1.5, 14.0), (1.15, 10.6), (2.1, 11.0)):
                    self.assertLess(lie(x, z), hq.paving.top)
        self.assertTrue(np.isinf(hq.paving_drift_limit(6., 6.)))

    def test_garage_snow_exclusion_from_apron_and_drift_skirts(self):
        hq = landmark.headquarters()
        # The garage apron and drifting snow are separate generators from
        # the garage itself. Verify their actual emitted triangles, including
        # cut skirts, at every LOD in common office-local coordinates.
        for detail in (0, 1, 2):
            for draw, offset in ((landmark._parking_apron, 30.0), (_drifts, 0.0)):
                with self.subTest(detail=detail, producer=draw.__name__):
                    k = Kit(11, detail, "garage-snow")
                    draw(k)
                    self.assertTrue(k.chunks)
                    checked = 0
                    for c in k.chunks:
                        if c[4][0] != INDEX["snow"]:
                            continue
                        tri = c[0][c[6]]
                        checked += len(tri)
                        # Vertices, edge midpoints and interior barycentric
                        # samples catch bridges across the nonconvex drive.
                        for i in range(5):
                            for j in range(5 - i):
                                a, b = i / 4, j / 4
                                p = a * tri[:, 0] + b * tri[:, 1] + (1 - a - b) * tri[:, 2]
                                distance = hq.drive.snow_distance(p[:, 0], p[:, 2] - offset)
                                self.assertGreaterEqual(float(distance.min()), -.005)
                    self.assertGreater(checked, 0)
        # Recessed door and approach are excluded, but ordinary yard snow
        # remains permitted. The original drive geometry is not extended.
        self.assertLess(float(hq.drive.snow_distance(hq.half - hq.door.recess, hq.drive.z)), 0)
        self.assertGreater(float(hq.drive.snow_distance(0, -15)), 0)
        self.assertGreater(float(hq.drive.outside(hq.half - hq.door.recess, hq.drive.z)), 0)

    def test_continuous_railing_preserves_corners_and_ends_at_all_lods(self):
        from af_producer.structures.components.access import continuous_railing
        from af_producer.structures.design import Finish
        finish = Finish("brushed-stainless", (.96, .96, .96), .15)
        hq = landmark.headquarters()
        points = np.array([(hq.half, hq.terrace + .14, hq.near - .1),
                           (hq.half, hq.terrace + .14, -hq.back),
                           (-hq.half, hq.terrace + .14, -hq.back)])
        counts = []
        for detail in (0, 1, 2):
            with self.subTest(detail=detail):
                k = Kit(11, detail, "terrace-rail")
                continuous_railing(k, points, hq.rail, 1.75, finish, 6, .02)
                self.assertTrue(k.chunks)
                counts.append(sum(len(c[6]) for c in k.chunks))
                for q in points:
                    posts = [c for c in k.chunks
                             if np.ptp(c[0][:, 0]) < .06
                             and np.ptp(c[0][:, 2]) < .06
                             and np.ptp(c[0][:, 1]) >= hq.rail - .001
                             and abs(c[0][:, 0].mean() - q[0]) < .03
                             and abs(c[0][:, 2].mean() - q[2]) < .03]
                    self.assertTrue(posts, q)
                vertices = np.concatenate([c[0] for c in k.chunks])
                self.assertAlmostEqual(float(vertices[:, 0].max()), hq.half, delta=.06)
                self.assertAlmostEqual(float(vertices[:, 0].min()), -hq.half, delta=.06)
                self.assertAlmostEqual(float(vertices[:, 1].max()),
                                       hq.terrace + .14 + hq.rail, delta=.06)
                # Existing geometry and triangle counts must not change at
                # close and medium detail.
                if detail < 2:
                    original = Kit(11, detail, "terrace-rail")
                    original.rail(points, hq.rail, 1.75, *finish, 6, .02)
                    self.assertEqual(len(k.chunks), len(original.chunks))
                    for a, b in zip(k.chunks, original.chunks):
                        np.testing.assert_array_equal(a[0], b[0])
                        np.testing.assert_array_equal(a[6], b[6])
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])

    def test_steel_stair_treads_and_terminal_rails_survive_all_lods(self):
        from af_producer.structures.components.access import continuous_steel_stairs
        from af_producer.structures.design import Finish
        looks = {"string": Finish("painted-steel", (.4, .45, .5), .2),
                 "tread": Finish("metal", (.7, .72, .73), .3),
                 "rail": Finish("brushed-stainless", (.96, .96, .96), .15)}
        for steps in (24, 17):
            counts = []
            x, z, top, width, going = -9., -7.25, 4.6, 1.15, .245
            for detail in (0, 1, 2):
                with self.subTest(steps=steps, detail=detail):
                    k = Kit(11, detail, "stairs")
                    continuous_steel_stairs(k, x, z, top, looks, width, steps, going)
                    treads = [c for c in k.chunks if c[4][0] == INDEX["metal"]
                              and np.all(c[1][:, 1] > .99)]
                    self.assertEqual(len(treads), steps)
                    ys = sorted(float(c[0][0, 1]) for c in treads)
                    np.testing.assert_allclose(ys, sorted(
                        top - top / steps * (i + 1) + .0225 for i in range(steps)), atol=1e-6)
                    for c in treads:
                        self.assertAlmostEqual(float(np.ptp(c[0][:, 0])), going + .03)
                        self.assertAlmostEqual(float(np.ptp(c[0][:, 2])), width)
                    rails = [c for c in k.chunks if c[4][0] == INDEX["brushed-stainless"]]
                    self.assertTrue(rails)
                    for side in (-1, 1):
                        for end, y in ((x, top), (x - steps * going, 0.)):
                            # A vertical terminal post has narrow X extent
                            # and spans the entire handrail height.
                            posts = [c for c in rails
                                     if np.ptp(c[0][:, 0]) < .06
                                     and np.ptp(c[0][:, 1]) > 1.
                                     and abs(c[0][:, 0].mean() - end) < .03
                                     and abs(c[0][:, 2].mean() - (z + side * width / 2)) < .03]
                            self.assertTrue(posts, (side, end, y))
                    counts.append(sum(len(c[6]) for c in k.chunks))
            self.assertGreater(counts[0], counts[1])
            self.assertGreater(counts[1], counts[2])

    def test_retaining_snow_cap_has_supported_continuous_crown(self):
        from af_producer.structures.components.access import (
            retaining_snow_profile, RETAINING_WALL_WIDTH,
            RETAINING_SNOW_SHOULDER, RETAINING_SNOW_BURIAL,
        )
        drive = landmark.headquarters().drive
        top = .10
        for detail in (0, 1):
            for way in (-1, 1):
                with self.subTest(detail=detail, side=way):
                    k = Kit(11, detail, "retaining-snow")
                    s = np.unique(np.r_[np.linspace(0, drive.long, (44, 14)[detail]), drive.straight])
                    if way > 0:
                        s = s[s > drive.bay[2] - drive.bay[0] - .2]
                    g = retaining_snow_profile(k, drive, s, way * drive.half, way, top)
                    profile = g[::-way]  # inner lip -> crown -> outer lip
                    self.assertTrue(np.all(np.isfinite(g)))
                    np.testing.assert_allclose(profile[0, :, 1], top - .025)
                    np.testing.assert_allclose(profile[-1, :, 1], top - RETAINING_SNOW_BURIAL - .04)
                    np.testing.assert_allclose(profile[-2, :, 1], top - RETAINING_SNOW_BURIAL)
                    # On the headquarters apron, away from its remote outer
                    # boundary, the terrain height is at least -0.08 m.
                    # The shoulder must pass below it, not end in open air.
                    self.assertLess(float(profile[-2, :, 1].max()), -.08)
                    self.assertGreater(RETAINING_SNOW_SHOULDER, .75 * .30 + .03 + .30)
                    # The shoulder must descend monotonically beyond the
                    # coping, rather than form another raised strip.
                    self.assertTrue(np.all(np.diff(profile[-4:-1, :, 1], axis=0) <= 0))
                    # Verify every transverse row on the wall's nominal width.
                    # At both ends it still covers the coping, not a zero-height
                    # taper buried in it.
                    for row in profile[1:-1]:
                        ix = int(np.argmin(np.abs(s - drive.straight)))
                        x, z = drive.at(s[ix], way * drive.half)
                        offset = np.hypot(row[ix, 0] - x, row[ix, 2] - z)
                        if offset <= RETAINING_WALL_WIDTH + 1e-6:
                            self.assertTrue(np.all(row[:, 1] > top))
                    x, z = drive.at(s, way * drive.half)
                    np.testing.assert_allclose(profile[1, :, 0], x)
                    np.testing.assert_allclose(profile[1, :, 2], z)
                    x, z = drive.at(s, way * (drive.half + RETAINING_SNOW_SHOULDER))
                    np.testing.assert_allclose(profile[-2, :, 0], x)
                    np.testing.assert_allclose(profile[-2, :, 2], z)
                    # Exercise actual triangulation and upward top winding.
                    k.grid(g[1:-1], "snow", (1, 1, 1), .1, crease=80)
                    self.assertTrue(k.chunks)
                    tri = k.chunks[0][0][k.chunks[0][6]]
                    normals = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
                    self.assertTrue(np.all(normals[:, 1] > 0))

    def test_garage_plinth_snow_distance_covers_contiguous_excavation(self):
        hq = landmark.headquarters()
        drive = hq.drive
        u = np.linspace(-drive.bay[3] + .01, -(drive.z - drive.half) - .01, 101)
        self.assertTrue(np.all(drive.plinth_snow_distance(u) < 0))
        self.assertLess(float(drive.plinth_snow_distance(-drive.bay[1])), 0)
        self.assertGreater(float(drive.plinth_snow_distance(0)), 0)
        self.assertGreater(float(drive.plinth_snow_distance(hq.back)), 0)

    def test_garage_door_reveal_and_wall_snow_clearance(self):
        hq = landmark.headquarters()
        u, floor, w, h = (*hq.door.position[:2], hq.door.width, hq.door.height); u0, u1, head = u - w / 2, u + w / 2, floor + h
        for detail in (0, 1, 2):
            with self.subTest(detail=detail):
                k = Kit(11, detail, "garage-door")
                offices.fixture(k, hq, hq.door)
                door = [c for c in k.chunks if c[4][0] == INDEX["painted-steel"]
                        and np.allclose(c[3][0, :3], hq.finishes["garage-door"].tint)]
                self.assertEqual(len(door), 1)
                xyz = door[0][0]
                depth = -hq.door.recess if detail < 2 else .03
                np.testing.assert_allclose(xyz.min(axis=0), (u0, floor, depth))
                np.testing.assert_allclose(xyz.max(axis=0), (u1, head, depth))
                self.assertTrue(np.all(door[0][1][:, 2] > .99))
                self.assertTrue(all(np.allclose(c[5], 0) for c in k.chunks))
                reveals = [c for c in k.chunks if c[4][0] == INDEX["moulded"]
                           and np.allclose(c[3][0, :3], hq.finishes["plaster"].tint)]
                self.assertEqual(len(reveals), 4 if detail < 2 else 0)
                for c in reveals:
                    self.assertAlmostEqual(float(np.ptp(c[0][:, 2])), hq.door.recess)
                if detail == 2:
                    continue
                # Check actual generated wall and its attached snow, not just
                # the opening descriptor. Right facade has local u = -world z.
                k = Kit(11, detail, "office")
                offices.draw(k, hq)
                wall_count = snow_count = 0
                for c in k.chunks:
                    p = c[0]
                    if (c[4][0] == INDEX["moulded"] and np.allclose(c[3][0, :3], hq.finishes["plaster"].tint)
                            and np.allclose(p[:, 0], hq.half)):
                        wall_count += 1
                        m = p[c[6]].mean(axis=1)
                        self.assertFalse(np.any((-m[:, 2] > u0 + 1e-5)
                                                & (-m[:, 2] < u1 - 1e-5)
                                                & (m[:, 1] > floor + 1e-5)
                                                & (m[:, 1] < head - 1e-5)))
                    if (c[4][0] == INDEX["snow"] and np.all(p[:, 0] >= hq.half - .01)
                            and np.all(p[:, 0] <= hq.half + .07)
                            and np.all(p[:, 1] >= -.151) and np.all(p[:, 1] <= 1.001)):
                        snow_count += 1
                        self.assertFalse(np.any((-p[:, 2] > u0 + .02)
                                                & (-p[:, 2] < u1 - .02)))
                        # No grade-level wall snow may bridge the low garage or canopy bay.
                        tri = p[c[6]]
                        for i in range(5):
                            for j in range(5 - i):
                                a, b = i / 4, j / 4
                                u = -(a * tri[:, 0, 2] + b * tri[:, 1, 2]
                                      + (1 - a - b) * tri[:, 2, 2])
                                self.assertGreaterEqual(
                                    float(hq.drive.plinth_snow_distance(u).min()), -.005)
                self.assertGreater(wall_count, 0)
                self.assertGreater(snow_count, 0)

    def test_entrance_shutter_is_visible_at_every_lod(self):
        hq = landmark.headquarters()
        (u, y, w, h), = hq.openings("entrance-front")
        black = (.12, .125, .135)
        counts = []
        for detail in (0, 1, 2):
            k = Kit(11, detail, "entrance-shutter")
            offices.entrance_front(k, hq)
            for c in k.chunks:
                self.assertTrue(np.all(np.isfinite(c[0])))
            face = [c for c in k.chunks if np.allclose(c[3][0, :3], hq.finishes["shutter"].tint)]
            self.assertEqual(len(face), 1)
            xyz = face[0][0]
            self.assertAlmostEqual(float(np.ptp(xyz[:, 0])), w, places=6)
            self.assertAlmostEqual(float(np.ptp(xyz[:, 1])), h, places=6)
            self.assertTrue(np.allclose(xyz[:, 2], -.075 if detail < 2 else .004))
            self.assertTrue(np.all(face[0][1][:, 2] > .99))
            self.assertTrue(np.allclose(face[0][5], 0))
            casing = [c for c in k.chunks if np.allclose(c[3][0, :3], hq.finishes["shutter-casing"].tint)]
            self.assertTrue(casing)
            head = np.concatenate([c[0] for c in casing])
            self.assertGreater(float(head[:, 1].max()), y + h)
            self.assertGreater(float(np.ptp(head[:, 0])), w)
            self.assertTrue(all(c[4][0] != INDEX["glass"] for c in k.chunks))
            wall_chunks = [c for c in k.chunks if np.allclose(c[3][0, :3], black)]
            self.assertTrue(wall_chunks)
            wall_triangles = np.concatenate([c[0][c[6]] for c in wall_chunks])
            area = .5 * np.linalg.norm(np.cross(wall_triangles[:, 1] - wall_triangles[:, 0],
                                                wall_triangles[:, 2] - wall_triangles[:, 0]), axis=1).sum()
            # At close and medium LOD only the shutter opening is cut out.
            # The former second aperture must be fully restored as solid wall.
            expected = 12.0 * (4.1 - hq.low) - (w * h if detail < 2 else 0)
            self.assertAlmostEqual(float(area), expected, places=5)
            if detail < 2:
                wall = wall_triangles.mean(axis=1)
                inside = ((np.abs(wall[:, 0] - u) < w / 2 - 1e-6)
                          & (wall[:, 1] > y + 1e-6)
                          & (wall[:, 1] < y + h - 1e-6))
                self.assertFalse(np.any(inside), "wall occludes shutter")
            slats = [c for c in k.chunks
                     if np.allclose(c[3][0, :3], np.asarray(hq.finishes["shutter"].tint) * .86)]
            counts.append(len(slats))
        self.assertGreater(counts[0], 10)
        self.assertEqual(counts[1:], [0, 0])

    def test_rectangular_window_profiles_and_closed_panes_survive_lods(self):
        hq = landmark.headquarters()
        fixtures = [c for c in hq.components.values() if c.type == "window"]
        self.assertTrue(fixtures)
        for c in fixtures:
            u, y = c.position[:2]
            w, h, panes = c.width, c.height, c.panes
            for detail in (1, 2):
                with self.subTest(fixture=c.id, detail=detail):
                    k = Kit(11, detail, "window-profiles")
                    offices.fixture(k, hq, c)
                    glass = [p for p in k.chunks if p[4][0] == INDEX["glass"]]
                    self.assertEqual(len(glass), 1)
                    z = -c.recess if detail == 1 else .004
                    np.testing.assert_allclose(glass[0][0][:, 2], z, atol=1e-6)
                    frame = hq.finishes["window-frame"]
                    profiles = [p for p in k.chunks if p[4][0] == INDEX[frame.surface]
                                and np.allclose(p[3][0, :3], frame.tint)
                                and np.all(p[1][:, 2] > .99)]
                    self.assertEqual(len(profiles), panes + 3)
                    for i, p in enumerate(profiles):
                        xyz = p[0]
                        self.assertTrue(np.allclose(p[5], 0))
                        self.assertTrue(np.all(xyz[:, 2] > z))
                        self.assertGreaterEqual(float(xyz[:, 0].min()), u - w / 2 - 1e-6)
                        self.assertLessEqual(float(xyz[:, 0].max()), u + w / 2 + 1e-6)
                        self.assertGreaterEqual(float(xyz[:, 1].min()), y - 1e-6)
                        self.assertLessEqual(float(xyz[:, 1].max()), y + h + 1e-6)
                        if i >= 4:
                            self.assertAlmostEqual(float(np.ptp(xyz[:, 0])), .07, places=6)
                            self.assertAlmostEqual(float((xyz[:, 0].min() + xyz[:, 0].max()) / 2),
                                                   u - w / 2 + (i - 3) * w / panes, places=6)
                    shutter = hq.finishes["window-shutter"]
                    shutters = [p for p in k.chunks if p[4][0] == INDEX[shutter.surface]
                                and np.allclose(p[3][0, :3], shutter.tint)]
                    self.assertEqual(len(shutters), len(c.closedPanes))
                    for p, pane in zip(shutters, sorted(c.closedPanes)):
                        xyz = p[0]
                        self.assertTrue(np.allclose(p[5], 0))
                        self.assertAlmostEqual(float((xyz[:, 0].min() + xyz[:, 0].max()) / 2),
                                               u - w / 2 + (pane + .5) * w / panes, places=6)
                        self.assertTrue(np.all(xyz[:, 2] > z))
                        self.assertTrue(np.all(xyz[:, 2] < profiles[0][0][0, 2]))

    def test_street_window_band_retains_aluminium_profiles(self):
        hq = landmark.headquarters()
        band = hq.components["band-1"]; u, y, w, h, panes = *band.position[:2], band.width, band.height, band.panes
        counts = []
        for detail in (0, 1, 2):
            k = Kit(11, detail, "street-band")
            offices.fixture(k, hq, band)
            frames = [c for c in k.chunks if c[4][0] == INDEX["coated-aluminium"]
                      and np.allclose(c[3][0, :3], hq.finishes["band-frame"].tint)]
            # Each close-up box emits five faces; flat LOD profiles emit one.
            per_profile = 5 if detail == 0 else 1
            self.assertEqual(len(frames), (panes + 3) * per_profile)
            counts.append(sum(len(c[6]) for c in frames))
            glass = [c for c in k.chunks if c[4][0] == INDEX["glass"]]
            self.assertEqual(len(glass), 1)
            for i in range(panes + 3):
                group = frames[i * per_profile:(i + 1) * per_profile]
                xyz = np.concatenate([c[0] for c in group])
                self.assertTrue(np.all(np.isfinite(xyz)))
                self.assertGreaterEqual(float(xyz[:, 0].min()), u - w / 2 - 1e-8)
                self.assertLessEqual(float(xyz[:, 0].max()), u + w / 2 + 1e-8)
                self.assertGreater(float(xyz[:, 2].max()), float(glass[0][0][:, 2].max()))
                self.assertTrue(all(np.allclose(c[5], 0) for c in group))
                if i >= 4:
                    self.assertAlmostEqual(float(np.ptp(xyz[:, 0])), hq.components["band-1"].mullion, places=6)
                    self.assertAlmostEqual(float((xyz[:, 0].min() + xyz[:, 0].max()) / 2), u - w / 2 + (i - 3) * w / panes, places=6)
        self.assertGreater(counts[0], counts[1])

    def test_round_frame_faces_outwards(self):
        hq = landmark.headquarters()
        for detail in (0, 1, 2):
            k = Kit(11, detail, "office-round")
            offices.fixture(k, hq, hq.components["round-1"])
            frames = [c for c in k.chunks if c[4][0] == INDEX["coated-aluminium"]
                      and np.allclose(c[3][0, :3], hq.finishes["round-frame"].tint)]
            self.assertGreaterEqual(len(frames), 2)
            c = frames[0]
            tri = c[0][c[6]]
            normal = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            facing = np.abs(normal[:, 2]) > .9 * np.linalg.norm(normal, axis=1)
            self.assertGreater(int(facing.sum()), 12)
            self.assertTrue(np.all(normal[facing, 2] > 0))
            self.assertTrue(np.allclose(c[5], 0))
            # The only internal profile is the horizontal centre bar.
            c = hq.components["round-1"]; (u, y), r = c.position[:2], c.radius
            bar = np.concatenate([c[0] for c in frames[1:]])
            self.assertAlmostEqual(float(np.ptp(bar[:, 1])), .09, places=5)
            self.assertAlmostEqual(float((bar[:, 1].min() + bar[:, 1].max()) / 2), y, places=5)
            self.assertGreater(float(np.ptp(bar[:, 0])), 1.9 * r)


    def test_gable_cladding_pattern_remains_visible_at_every_lod(self):
        hq = landmark.headquarters()
        cladding = hq.components["gable-cladding"]
        counts = []
        for detail in (0, 1, 2):
            polygons = list(staggered_joints(hq.run, hq.hang, hq.eave, hq.ridge, cladding.upright, cladding.level, cladding.widths[detail]))
            counts.append(len(polygons))
            self.assertGreaterEqual(len(polygons), 10)
            k = Kit(11, detail, "gable-joints")
            offices.gable(k, hq)
            joints = [c for c in k.chunks if np.allclose(c[3][0, :3], hq.finishes["gable-joint"].tint)]
            self.assertEqual(len(joints), len(polygons))
            for polygon in polygons:
                xyz = np.asarray(polygon)
                self.assertTrue(np.all(np.isfinite(xyz)))
                self.assertTrue(np.all(np.abs(xyz[:, 0]) <= hq.run + 1e-8))
                self.assertTrue(np.all(xyz[:, 1] >= hq.hang - 1e-8))
                roof = hq.ridge - (hq.ridge - hq.eave) * np.abs(xyz[:, 0]) / hq.run
                self.assertTrue(np.all(xyz[:, 1] <= roof + 1e-8))
            for chunk in joints:
                self.assertTrue(np.all(chunk[1][:, 2] > .99))
        self.assertEqual(counts[0], counts[1])
        self.assertEqual(counts[1], counts[2])
        self.assertLess(cladding.widths[0], cladding.widths[2])
        self.assertTrue(all(j < w for j, w in zip(hq.finishes["gable-joint"].tint, hq.finishes["cladding"].tint)))

    def test_solar_module_grid_survives_intermediate_lod(self):
        hq = landmark.headquarters()
        long = hq.gable + .1 + hq.half + .12
        n, rows = hq.roof.columns, hq.roof.rows
        w, h = (long - .5) / n, hq.roof.moduleLength
        counts = []
        for detail in (0, 1, 2):
            k = Kit(11, detail, "solar-modules")
            solar_modules(k, long, 1, n, rows, h, hq.finishes["flashing"])
            counts.append(sum(len(c[6]) for c in k.chunks))
            solar = [c for c in k.chunks if c[4][0] == INDEX["solar"]]
            self.assertEqual(len(solar), n * rows if detail < 2 else 1)
            for i, chunk in enumerate(solar):
                points, normals = chunk[:2]
                self.assertTrue(np.all(np.isfinite(points)))
                self.assertTrue(np.all(normals[:, 1] > .99))
                if detail < 2:
                    r, c = divmod(i, n)
                    x0, z0 = -long / 2 + .25 + c * w, .12 + r * h
                    self.assertGreater(float(points[:, 0].min()), x0)
                    self.assertLess(float(points[:, 0].max()), x0 + w)
                    self.assertGreater(float(points[:, 2].min()), z0)
                    self.assertLess(float(points[:, 2].max()), z0 + h)
            steel = [c for c in k.chunks if c[4][0] == INDEX["painted-steel"]]
            if detail < 2:
                self.assertTrue(steel)
                self.assertLess(max(float(c[0][:, 1].max()) for c in steel),
                                min(float(c[0][:, 1].min()) for c in solar))
            else:
                self.assertFalse(steel)
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])

    def test_roof_trim_and_downpipe_geometry(self):
        hq = landmark.headquarters()
        counts = []
        for detail in (0, 1, 2):
            k = Kit(11, detail, "office-roof-trim")
            offices.roof_trim(k, hq)
            points = np.concatenate([c[0] for c in k.chunks])
            counts.append(sum(len(c[6]) for c in k.chunks))
            self.assertTrue(np.all(np.isfinite(points)))
            self.assertLess(float(points[:, 0].max()), hq.gable + .20)
            self.assertLess(float(points[:, 1].max()), hq.ridge + .20)
            self.assertGreater(float(points[:, 1].max()), hq.ridge)
            if detail < 2:
                pipe = np.concatenate([c[0] for c in k.chunks if c[4][0] == INDEX["moulded"]])
                self.assertLess(float(pipe[:, 1].min()), .16)
                self.assertGreater(float(pipe[:, 1].max()), hq.eave)
                self.assertGreater(float(pipe[:, 0].min()), 6.9 + .8 + hq.components["round-1"].trim)
                self.assertLess(float(pipe[:, 0].max()), hq.half)
                self.assertGreater(float(pipe[:, 2].min()), hq.back)
            else:
                self.assertGreater(float(points[:, 1].min()), hq.eave - .2)
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])

    def test_cellar_drift_clearance(self):
        hq = landmark.headquarters()
        from af_producer.structures.houses_snow import drifts
        for u, y, w, _ in [x for x in hq.openings("parking-front") if x[1] < hq.foot]:
            x = np.linspace(-u - w / 2, -u + w / 2, 11)
            for z in (-hq.back, -hq.back - .75):
                self.assertTrue(np.all(hq.drift_limit(x, z) <= y - .11))
        self.assertTrue(np.isinf(hq.drift_limit(0., hq.back)))
        # Exercise the actual mesh generator, not only the limit function.
        for detail in (0, 1):
            k = Kit(11, detail, "office-drift")
            lie = drifts(k, [(-hq.half, -hq.back, hq.half, hq.back)],
                         (.5, .86), .62, 1.5, height_limit=hq.drift_limit)
            for u, y, _, _ in [x for x in hq.openings("parking-front") if x[1] < hq.foot]:
                self.assertLessEqual(lie(-u, -hq.back - .35), y - .1)

    def test_round_glazing_recess_and_opening(self):
        hq = landmark.headquarters()
        c = hq.components["round-1"]; (u, y), r = c.position[:2], c.radius
        for detail in (0, 1, 2):
            with self.subTest(detail=detail):
                k = Kit(11, detail, "office-round")
                offices.fixture(k, hq, hq.components["round-1"])
                glass = np.concatenate([c[0] for c in k.chunks if c[4][0] == INDEX["glass"]])
                expected = -hq.components["round-1"].recess if detail < 2 else .004
                self.assertTrue(np.allclose(glass[:, 2], expected))
                self.assertTrue(np.all(np.isfinite(glass)))
                self.assertTrue(np.allclose(np.hypot(glass[:, 0] - u, glass[:, 1] - y), r))
                self.assertAlmostEqual(float(np.ptp(glass[:, 0])), 2 * r, places=5)
                self.assertAlmostEqual(float(np.ptp(glass[:, 1])), 2 * r, places=5)
                for chunk in (c for c in k.chunks if c[4][0] == INDEX["glass"]):
                    xyz, normals, uv = chunk[:3]
                    packed, _, _ = _panes(xyz, normals, uv, chunk[6], np.arange(len(xyz)))
                    self.assertTrue(np.all(np.floor(packed[:, 0] / 16) >= ROUND_PANE_CELL))
                    self.assertLess(float(np.corrcoef(xyz[:, 1], uv[:, 1])[0, 1]), -.99)
                if detail < 2:
                    brick = np.concatenate([c[0] for c in k.chunks if c[4][0] == INDEX["brick"]])
                    self.assertAlmostEqual(float(brick[:, 2].min()), -hq.components["round-1"].recess, places=5)
                    self.assertAlmostEqual(float(brick[:, 2].max()), 0.0, places=5)


    def test_street_wall_does_not_cover_round_openings(self):
        hq = landmark.headquarters()
        for detail in (0, 1):
            k = Kit(11, detail, "office")
            offices.draw(k, hq)
            for c in (c for c in k.chunks if c[4][0] == INDEX["brick"]):
                middle = c[0][c[6]].mean(axis=1)
                wall = middle[np.abs(middle[:, 2] - hq.back) < 1e-5]
                for u, y, r in [(*c.position[:2], c.radius) for c in hq.on("street-front", "round-window")]:
                    self.assertFalse(np.any(np.hypot(wall[:, 0] - u, wall[:, 1] - y) < r * .98),
                                     "solid brick overlaps recessed circular glazing")


    def test_vertical_louvers_fit_window_opening(self):
        hq = landmark.headquarters()
        k = Kit(11, 0, "office-blinds")
        vertical_blinds(k, 4.7, 5.0, 5.6, 1.35, 4, -.14, [hq.finishes["blind-light"].tint])
        points = np.concatenate([c[0] for c in k.chunks])
        self.assertGreater(len(points), 100)
        self.assertTrue(np.all(np.isfinite(points)))
        self.assertGreater(points[:, 0].min(), 4.7 - 5.6 / 2)
        self.assertLess(points[:, 0].max(), 4.7 + 5.6 / 2)
        self.assertGreater(points[:, 1].min(), 5.0)
        self.assertLess(points[:, 1].max(), 6.35)
        self.assertLess(points[:, 2].max(), 0.0)

    def test_snow_on_the_wall_faces_outwards(self):
        """A path tracer shows both sides of a face, the games only the front."""
        hq = landmark.headquarters()
        for detail in (0, 1):
            k = Kit(11, detail, "office"); offices.draw(k, hq); seen = out = 0
            for c in (c for c in k.chunks if c[4][0] == INDEX["snow"]):
                p = c[0][c[6]]; middle = p.mean(1); n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); deep = middle[:, 2] + hq.back
                on = (deep < -.005) & (deep > -.08) & (middle[:, 1] < 1) & (np.abs(n[:, 2]) > .7 * np.linalg.norm(n, axis=1)); seen += on.sum(); out += (n[on, 2] < 0).sum()
            self.assertGreater(seen, 100); self.assertGreater(out, .95 * seen)          # the rest are rims


class OfficeDefinitionTest(unittest.TestCase):
    """The same generator draws other offices, and refuses what cannot be built."""
    OTHER = """
schemaVersion: 1
id: other-office
extends: aguilonius-headquarters
title: Another office
part: {name: other_office}
parameters:
  masonry: {length: 22}
  upperFloor: {ridge: 10.6, overhang: 2}
  garage: {lane: {turn: 15.2}, bay: [11, -4, 14.6, -.5]}
materials: {brick: {tint: [.42, .16, .12]}}
changes: {remove: [front-4]}
"""

    def resolved(self, text, name="other-office"):
        with tempfile.TemporaryDirectory() as scratch:
            source = definitions.library(); file = source.root / source.file["aguilonius-headquarters"]
            Path(scratch, "base.yaml").write_bytes(file.read_bytes()); Path(scratch, "other.yaml").write_text(text, encoding="utf-8")
            return definitions.Library(scratch).resolve(name)

    def test_another_office_from_yaml_alone(self):
        office, counts = self.resolved(self.OTHER), []
        for detail in (0, 1, 2):
            k = Kit(11, detail, "other_office"); office.draw(k); points = np.concatenate([c[0] for c in k.chunks]); counts.append(sum(len(c[6]) for c in k.chunks))
            self.assertTrue(np.isfinite(points).all()); self.assertGreater(float(points[:, 1].max()), 10.6)
            self.assertTrue(any(c[4][0] == INDEX["brick"] and np.allclose(c[3][0, :3], (.42, .16, .12)) for c in k.chunks))
        self.assertEqual(counts, sorted(counts, reverse=True))
        self.assertEqual(landmark.headquarters().half, 9.0)               # the headquarters did not change with it

    def test_impossible_offices_are_refused(self):
        change = lambda text: self.OTHER.replace("remove: [front-4]", text)
        cases = {"does not fit": change("set: {front-1: {position: [-10.6, 2.3, 0]}}"), "overlaps front-1": change("set: {front-2: {position: [-6, 2.3, 0]}}"),
                 "no kamado on": change("set: {cooker: {host: gable}}"), "without rotation": change("set: {front-1: {rotation: {yaw: 5}}}"),
                 "one garage-door": change("remove: [garage-door]"), "heights must rise": self.OTHER.replace("ridge: 10.6", "ridge: 7"),
                 "never randomized": self.OTHER + "variants: {count: 1, seed: 1, fields: {parameters.masonry.length: {min: 20, max: 24}}}\n"}
        for message, text in cases.items():
            with self.subTest(message), self.assertRaisesRegex(definitions.DefinitionError, message):
                self.resolved(text, "other-office-001" if "variants" in text else "other-office")


class ChargerTest(unittest.TestCase):
    """Preserve the visible state and mounting of the Charge Rage scenery."""

    def test_charger_states_and_foundations_at_each_lod(self):
        from af_producer.structures import landmark as lm
        for draw, powered in ((lm.charger, True), (lm.charger_hit, False),
                              (lm.charger_broken, False)):
            for detail in (0, 1, 2):
                with self.subTest(state=draw.__name__, detail=detail):
                    k = Kit(11, detail, draw.__name__)
                    draw(k)
                    self.assertTrue(k.chunks)
                    for chunk in k.chunks:
                        self.assertTrue(np.isfinite(chunk[0]).all())
                        self.assertTrue(np.isfinite(chunk[1]).all())
                    concrete = [c[0] for c in k.chunks if c[4][0] == INDEX["concrete"]]
                    self.assertTrue(concrete, "missing foundation")
                    p = np.concatenate(concrete)
                    np.testing.assert_allclose(p.min(axis=0), (-.275, -1.10, -.25), atol=1e-6)
                    np.testing.assert_allclose(p.max(axis=0), (.275, .04, .25), atol=1e-6)
                    # Only the working post carries an illuminated status ring.
                    self.assertEqual(any(c[4][0] == INDEX["glass"] for c in k.chunks), powered)

    def test_intact_post_retains_upright_enclosure_and_status_ring(self):
        from af_producer.structures import landmark as lm
        for detail in (0, 1, 2):
            with self.subTest(detail=detail):
                k = Kit(11, detail, "charger")
                lm.charger(k)
                ring = np.concatenate([c[0] for c in k.chunks if c[4][0] == INDEX["glass"]])
                self.assertGreater(float(np.ptp(ring[:, 0])), .10)
                self.assertGreater(float(np.ptp(ring[:, 1])), .10)
                self.assertAlmostEqual(float(ring[:, 1].min() + ring[:, 1].max()) / 2,
                                       lm.H - .17, places=5)
                self.assertTrue(np.all(ring[:, 2] < -.12))
                body = np.concatenate([c[0] for c in k.chunks
                                       if c[4][0] == INDEX["moulded"]
                                       and np.allclose(c[3][0, :3], lm.POST)])
                self.assertLess(float(body[:, 1].min()), .10)
                self.assertGreaterEqual(float(body[:, 1].max()), lm.H - .05)
                self.assertLessEqual(float(np.abs(body[:, 0]).max()), .15)

    def test_charging_lead_is_continuous_and_docked(self):
        from af_producer.structures import landmark as lm
        for detail in (0, 1):
            path = lm._charging_cable_path(lm.H, detail)
            np.testing.assert_allclose(path[0], (-.11, lm.H - .52, .065))
            np.testing.assert_allclose(path[-1], (-.185, lm.H - .52, -.065))
            self.assertTrue(np.all(np.linalg.norm(np.diff(path, axis=0), axis=1) > 0))
            self.assertGreater(float(path[:, 1].min()), .20)
            self.assertLess(float(path[:, 1].min()), .30)
            self.assertTrue(np.all(path[:, 0] <= -.10))
            k = Kit(11, detail, "connector")
            lm._charging_connector(k, lm.H, True)
            lead = [c for c in k.chunks if np.allclose(c[3][0, :3], lm.CABLE_TINT)]
            self.assertTrue(lead)
            p = np.concatenate([c[0] for c in lead])
            self.assertLess(float(p[:, 1].min()), .30)
            self.assertTrue(all(np.allclose(c[5], 0) for c in k.chunks))
            # The destroyed post has only its cradle, not an intact hanging cable.
            broken = Kit(11, detail, "connector")
            lm._charging_connector(broken, lm.H, False)
            self.assertFalse(any(np.allclose(c[3][0, :3], lm.CABLE_TINT) for c in broken.chunks))

    def test_chamfered_enclosure_preserves_nominal_bounds(self):
        from af_producer.structures import landmark as lm
        k = Kit(11, 0, "enclosure")
        lm._chamfered_post(k, (0, .7, 0), (.20, 1.32, .15), "moulded", lm.POST, .12)
        p = np.concatenate([c[0] for c in k.chunks])
        np.testing.assert_allclose(p.min(axis=0), (-.10, .04, -.075), atol=1e-6)
        np.testing.assert_allclose(p.max(axis=0), (.10, 1.36, .075), atol=1e-6)
        self.assertGreater(sum(len(c[6]) for c in k.chunks), 12)
        self.assertAlmostEqual(volume(lambda q: lm._chamfered_post(
            q, (0, .7, 0), (.20, 1.32, .15), "moulded", lm.POST, .12)),
            (.20 * .15 - 2 * .006 ** 2) * 1.32, places=6)


class YardLampTest(unittest.TestCase):
    def test_optical_aperture_and_service_access_across_lods(self):
        from af_producer.structures import landmark as lm
        counts = []
        for detail in (0, 1, 2):
            with self.subTest(detail=detail):
                k = Kit(11, detail, "yard_lamp")
                lm.yard_lamp(k)
                self.assertTrue(all(np.isfinite(c[0]).all() and np.isfinite(c[1]).all()
                                    for c in k.chunks))
                points = np.concatenate([c[0] for c in k.chunks])
                self.assertLessEqual(float(points[:, 1].min()), lm.LOW + 1e-6)
                glass = [c for c in k.chunks if c[4][0] == INDEX["glass"]]
                self.assertEqual(len(glass), 1)
                lens = glass[0]
                self.assertTrue(np.all(lens[1][:, 1] < -.99))
                self.assertTrue(np.allclose(lens[5], 0))
                self.assertAlmostEqual(float(np.ptp(lens[0][:, 0])), .184 if detail < 2 else .20, places=6)
                self.assertAlmostEqual(float(np.ptp(lens[0][:, 2])), .424 if detail < 2 else .42, places=6)
                self.assertTrue(np.allclose(lens[0][:, 1], lm.LAMP_HEIGHT - (.013 if detail < 2 else .009)))
                service = [c for c in k.chunks if np.allclose(c[3][0, :3], lm.LAMP_SERVICE)]
                self.assertEqual(bool(service), detail < 2)
                if service:
                    p = np.concatenate([c[0] for c in service])
                    self.assertGreater(float(p[:, 2].max()), .05)
                    self.assertAlmostEqual(float(np.ptp(p[:, 1])), .30, places=6)
                counts.append(sum(len(c[6]) for c in k.chunks))
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])


class FenceGateTest(unittest.TestCase):
    def test_gate_frame_and_ground_track_keep_nominal_span(self):
        from af_producer.structures import landmark as lm
        counts = []
        for detail in (0, 1, 2):
            with self.subTest(detail=detail):
                k = Kit(11, detail, "gate-leaf")
                lm._sliding_gate_leaf(k)
                self.assertTrue(all(np.isfinite(c[0]).all() for c in k.chunks))
                frame = np.concatenate([c[0] for c in k.chunks
                                        if np.allclose(c[3][0, :3], lm.GATE_FRAME)])
                self.assertAlmostEqual(float(frame[:, 0].min()), 0., places=6)
                self.assertAlmostEqual(float(frame[:, 0].max()), 6., places=6)
                self.assertGreater(float(frame[:, 1].max()), 1.46)
                track = [c for c in k.chunks if np.allclose(c[3][0, :3], lm.GATE_TRACK)
                         and np.ptp(c[0][:, 0]) > 5.9]
                self.assertTrue(track)
                self.assertTrue(all(np.allclose(c[5], 0) for c in track))
                self.assertAlmostEqual(max(float(c[0][:, 1].max()) for c in track), .012, places=6)
                wheels = [c[0] for c in k.chunks
                          if np.allclose(c[3][0, :3], lm.GATE_ROLLER)]
                self.assertEqual(bool(wheels), detail < 2)
                if wheels:
                    p = np.concatenate(wheels)
                    self.assertAlmostEqual(float(p[:, 1].min()), .012, places=6)
                    self.assertGreater(float(np.ptp(p[:, 0])), 4.4)
                counts.append(sum(len(c[6]) for c in k.chunks))
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])

    def test_gate_guide_pair_straddles_leaf_and_receiver(self):
        from af_producer.structures import landmark as lm
        for detail in (0, 1, 2):
            k = Kit(11, detail, "guides")
            lm._sliding_gate_guides(k)
            if detail == 2:
                self.assertFalse(k.chunks)
                continue
            rollers = [c[0] for c in k.chunks if np.allclose(c[3][0, :3], lm.GATE_ROLLER)]
            self.assertTrue(rollers)
            p = np.concatenate(rollers)
            self.assertTrue(np.all(np.abs(p[:, 2]) >= .0325 - 1e-6))
            self.assertTrue(np.any(p[:, 2] > 0) and np.any(p[:, 2] < 0))
            self.assertLess(float(p[:, 1].min()), 1.46)
            self.assertGreater(float(p[:, 1].max()), 1.46)
            catcher = [c[0] for c in k.chunks if float(c[0][:, 0].min()) > 5.9]
            self.assertTrue(catcher)
            self.assertTrue(all(np.allclose(c[5], 0) for c in k.chunks))

    def test_fence_connections_attach_at_both_rail_heights(self):
        from af_producer.structures import landmark as lm
        for detail in (0, 1, 2):
            k = Kit(11, detail, "rail-shoes")
            lm._fence_connections(k)
            if detail == 2:
                self.assertFalse(k.chunks)
                continue
            brackets = np.concatenate([c[0] for c in k.chunks
                                       if np.allclose(c[3][0, :3], lm.FENCE_BRACKET)])
            self.assertLess(float(brackets[:, 0].min()), .06)
            self.assertGreater(float(brackets[:, 0].max()), .06)
            self.assertLess(float(brackets[:, 1].min()), .16)
            self.assertGreater(float(brackets[:, 1].max()), 1.38)


class InfrastructureSnowTest(unittest.TestCase):
    def test_fence_deposits_are_shallow_and_separate_at_every_lod(self):
        from af_producer.structures import landmark as lm
        counts = []
        for detail in (0, 1, 2):
            with self.subTest(detail=detail):
                k = Kit(11, detail, "fence")
                lm._fence_ground_snow(k)
                self.assertEqual(len(k.chunks), 2)
                for c in k.chunks:
                    self.assertTrue(np.all(c[4] == INDEX["snow"]))
                    self.assertTrue(np.isfinite(c[0]).all())
                    self.assertLess(float(c[0][:, 1].min()), 0)
                    self.assertGreater(float(c[0][:, 1].max()), .025)
                    self.assertLess(float(c[0][:, 1].max()), .25)
                # Raised snow, unlike the buried rim, must leave a visible gap.
                a, b = [c[0][c[0][:, 1] > .01] for c in k.chunks]
                self.assertLess(float(a[:, 0].max()), float(b[:, 0].min()))
                counts.append(sum(len(c[6]) for c in k.chunks))
                duplicate = Kit(11, detail, "fence")
                lm._fence_ground_snow(duplicate)
                for one, two in zip(k.chunks, duplicate.chunks):
                    np.testing.assert_array_equal(one[0], two[0])
        self.assertGreater(counts[0], counts[1])
        self.assertGreater(counts[1], counts[2])

    def test_gate_deposits_leave_track_and_central_opening_clear(self):
        from af_producer.structures import landmark as lm
        for detail in (0, 1, 2):
            with self.subTest(detail=detail):
                k = Kit(11, detail, "gate")
                lm._gate_ground_snow(k)
                self.assertEqual(len(k.chunks), 2)
                p = np.concatenate([c[0] for c in k.chunks])
                self.assertTrue(np.isfinite(p).all())
                self.assertGreater(float(p[:, 2].min()), .06)
                self.assertFalse(np.any((p[:, 0] > 1.5) & (p[:, 0] < 4.5)))
                self.assertLess(float(p[:, 1].max()), .20)


DRAWN = tuple(asset for asset in MODULES if asset not in (*ITEMS, *DEFINED))  # test_items and test_definitions build the others


class ErrorTest(unittest.TestCase):
    def test_farthest_equals_the_largest_exact_distance(self):
        rng = np.random.default_rng(3)
        for points, triangles, size, spread in ((1, 1, 5, 1), (40, 3, 200, 300), (700, 900, 2, 100), (900, 300, 60, 20)):
            tri = (rng.normal(size=(triangles, 1, 3)) * spread + rng.normal(size=(triangles, 3, 3)) * size).astype(np.float32)
            p = (rng.normal(size=(points, 3)) * spread).astype(np.float32)
            self.assertEqual(farthest(p, tri), float(surface_distance(p, tri).max()))
        self.assertEqual(farthest(tri[:, 0], tri), float(surface_distance(tri[:, 0], tri).max()))


class ChosenTest(unittest.TestCase):
    def test_parts_can_be_limited_for_one_asset(self):
        from af_producer.structures.build import chosen
        made = chosen((HOUSES, PROPS), ["AF-HOUSE-001/hut"])
        self.assertEqual([p for a, p in made if a == HOUSES], ["hut"]); self.assertEqual([p for a, p in made if a == PROPS], [p.name for p in parts_of(PROPS)])
        self.assertEqual(chosen((HOUSES, PROPS), ["hut"]), [(HOUSES, "hut")])
        for wrong in ("AF-HOUSE-001/castle", "AF-SHIP-001/trawler"):
            with self.assertRaisesRegex(ValueError, "there is no part"):
                chosen((HOUSES, PROPS), [wrong])


class ShipCorrosionRunoffTest(unittest.TestCase):
    def test_runoff_profiles_are_deterministic_bounded_and_fade(self):
        from af_producer.structures.ships_details import corrosion_runoff, runoff_colours
        k = Kit(3, 0, "runoff")
        paint, rust = np.array((.65, .60, .55)), np.array((.34, .17, .09))
        for length, width, strength in ((.1, .07, .3), (2.4, .45, .9), (4.2, 1.3, 1)):
            with self.subTest(length=length, width=width):
                args = (k, "test", length, width, strength)
                down, offsets, wash, core = corrosion_runoff(*args)
                for a, b in zip((down, offsets, wash, core), corrosion_runoff(*args)):
                    np.testing.assert_array_equal(a, b)
                self.assertEqual(offsets.shape, (9, 7))
                self.assertAlmostEqual(down[-1], length)
                self.assertTrue(np.all(np.diff(down) > 0))
                self.assertTrue(np.all(np.diff(offsets, axis=1) > 0))
                self.assertLessEqual(np.abs(offsets).max(), width / 2)
                for value in (wash, core):
                    self.assertTrue(np.all((value >= 0) & (value <= 1)))
                    np.testing.assert_array_equal(value[:, [0, -1]], 0)
                    np.testing.assert_array_equal(value[-1], 0)
                    self.assertTrue(np.all(np.diff(value[:, 3]) <= 0))
                colour, amount = runoff_colours(paint, rust, wash, core)
                np.testing.assert_allclose(colour[-1], np.broadcast_to(paint, (7, 3)))
                np.testing.assert_allclose(colour[:, 0], np.broadcast_to(paint, (9, 3)))
                self.assertLess(colour[0, 3].mean(), colour[0, 1].mean())
                self.assertTrue(np.all((amount >= 0) & (amount <= 1)))
        with self.assertRaises(ValueError):
            corrosion_runoff(k, "bad", 0, .1, .5)

    def test_shell_runoff_terminates_above_water_and_wall_retains_lods(self):
        from unittest.mock import patch
        from types import SimpleNamespace
        from af_producer.structures import ships_details as s
        h = SimpleNamespace(runs=1., rusty=(.34, .17, .09), lift=.01,
                            s_of=lambda z, y: z, shade=lambda k, z, y: np.ones_like(z))
        def plate(h, side, z, y, lift):
            z, y = np.broadcast_arrays(z, y)
            return np.stack((np.full_like(z, side), y, z), -1), np.broadcast_to((side, 0, 0), z.shape + (3,))
        calls = []
        def capture(k, p, n, uv, surface, tint, wear):
            calls.append((p, tint, wear))
        paint = (.65, .60, .55)
        with patch.object(s, "on_plate", side_effect=plate), patch.object(s, "sheet", side_effect=capture):
            s.streak(Kit(3, 0, "runoff"), h, 1, 0, .7, 4., .2, .8, paint)
            s.stain(Kit(3, 0, "runoff"), (0, 2, 0), 1., .2, .8, paint)
            for detail in (1, 2):
                k = Kit(3, detail, "runoff")
                s.streak(k, h, 1, 0, .7, 4., .2, .8, paint)
                s.stain(k, (0, 2, 0), 1., .2, .8, paint)
        self.assertEqual(len(calls), 2)
        p, tint, wear = calls[0]
        self.assertGreater(p[..., 1].min(), .25)
        np.testing.assert_allclose(tint[-1], np.broadcast_to(paint, (7, 3)))
        np.testing.assert_allclose(wear[-1], .1)
        p, tint, wear = calls[1]
        np.testing.assert_allclose(p[..., 2], .004)
        np.testing.assert_allclose(tint[-1], np.broadcast_to(paint, (7, 3)))
        np.testing.assert_allclose(wear[-1], .09)


class ShipSprayOpticsTest(unittest.TestCase):
    def test_thin_glaze_retains_paint_and_thick_spray_becomes_milky(self):
        from af_producer.structures.ships_details import FROST, MILK, spray_optics
        paint = (.65, .12, .09)
        depth = np.array([-.02, 0, .001, .01, .025, .04, .055, .15])
        tint, wear = spray_optics(depth, paint)
        np.testing.assert_allclose(tint[:3], np.broadcast_to(paint, (3, 3)))
        np.testing.assert_allclose(tint[-2:], np.broadcast_to(FROST, (2, 3)))
        self.assertTrue(np.all(np.diff(wear) >= 0))
        self.assertLess(wear[2], .08)
        self.assertGreater(wear[4], .08)
        self.assertLess(wear[4], .5)
        self.assertAlmostEqual(wear[-1], MILK)
        self.assertTrue(np.all((tint >= 0) & (tint <= 1)))
        self.assertTrue(np.all((wear >= 0) & (wear <= 1)))

    def test_broadcasts_hull_and_cap_tints_over_signed_depth_grid(self):
        from af_producer.structures.ships_details import spray_optics
        depth = np.array([[-.01, .004, .02], [0, .03, .12]])
        paint = np.array([[[.65, .1, .08]], [[.92, .91, .88]]])
        tint, wear = spray_optics(depth, paint)
        self.assertEqual(tint.shape, (2, 3, 3))
        self.assertEqual(wear.shape, (2, 3))
        np.testing.assert_allclose(tint[:, 0], paint[:, 0])
        for a, b in zip(spray_optics(depth, paint), (tint, wear)):
            np.testing.assert_array_equal(a, b)
        self.assertGreater(wear[1, 2], wear[1, 1])

    def test_crust_uses_depth_for_ice_only_without_changing_geometry(self):
        from unittest.mock import patch
        from af_producer.structures import ships_details as s
        u, v = np.meshgrid(np.linspace(0, .4, 5), np.linspace(0, .4, 5))
        base = np.stack((u, np.zeros_like(u), v), -1)
        normal = np.broadcast_to((0, 1, 0), base.shape)
        uv = np.stack((u, v), -1)
        e = np.broadcast_to(np.linspace(-.2, 1, 5), u.shape)
        calls = []
        def capture(k, p, n, uv, surface, tint, wear, keep):
            calls.append((p.copy(), tint.copy(), wear.copy(), keep.copy()))
        with patch.object(s, "sheet", side_effect=capture):
            for surface in ("ice", "snow"):
                s.crust(Kit(3, 0, "test"), base, normal, None, .12, uv,
                        "test", under=(.65, .1, .08), surface=surface, e=e)
        self.assertEqual(len(calls), 2)
        ice, snow = calls
        np.testing.assert_array_equal(ice[0], snow[0])
        np.testing.assert_array_equal(ice[3], snow[3])
        np.testing.assert_allclose(ice[2][:, 0], .035)
        self.assertTrue(np.all(snow[2] >= s.MILK))
        self.assertTrue(np.all(ice[2][:, -1] > .5))


class ShipBridgeBackingTest(unittest.TestCase):
    def test_backing_partitions_clear_pane_without_overlaps(self):
        from af_producer.structures.ships_details import bridge_backing
        k = Kit(3, 0, "bridge")
        screens = 0
        for j in range(64):
            key = ("bridge-front", j)
            patches = list(bridge_backing(k, key))
            self.assertLessEqual(len(patches), 11)
            self.assertGreaterEqual(len(patches), 7)
            area = 0.0
            for i, (bounds, tint, light) in enumerate(patches):
                x0, y0, x1, y1 = bounds
                self.assertTrue(0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1)
                self.assertTrue(np.all((np.asarray(tint) >= 0) & (np.asarray(tint) <= 1)))
                area += (x1 - x0) * (y1 - y0)
                for other, _, _ in patches[:i]:
                    a, b, c, d = other
                    overlap = max(0, min(c, x1) - max(a, x0)) * max(0, min(d, y1) - max(b, y0))
                    self.assertLess(overlap, 1e-12)
                if light:
                    screens += 1
                    self.assertLess(y1, .24)
                    self.assertLess((x1 - x0) * (y1 - y0), .02)
                    self.assertLess(light, .1)
            self.assertAlmostEqual(area, 1.0, places=12)
        self.assertGreater(screens, 0)
        self.assertLess(screens, 64)

    def test_adjacent_windows_share_sightlines_and_map_to_tapered_pane(self):
        from af_producer.structures.ships_details import bridge_backing, pane_view
        k = Kit(3, 0, "bridge")
        q = np.array([[0, 0, -.11], [1, 0, -.11], [1.2, 1.4, -.11], [-.1, 1.4, -.11]])
        def sightlines(patches):
            # Two brighter far-window regions per side; the adjacent panes
            # share their horizontal bands even with different post positions.
            return sorted({(b[1], b[3]) for b, t, light in patches if t[0] > .20 and t[2] - t[0] > .07 and not light})
        first = list(bridge_backing(k, ("bridge-front", 0)))
        self.assertEqual(len(sightlines(first)), 2)
        for j in range(1, 8):
            patches = list(bridge_backing(k, ("bridge-front", j)))
            self.assertEqual(sightlines(first), sightlines(patches))
        def polygon_area(p):
            return abs(np.sum(np.cross(p, np.roll(p, -1, axis=0))[:, 2])) / 2
        for mode in ("bridge", "cabin"):
            key = ("bridge-front", 1)
            a = list(pane_view(k, q, key, mode))
            b = list(pane_view(k, q, key, mode))
            self.assertEqual(len(a), len(b))
            for (p, t, l), (p2, t2, l2) in zip(a, b):
                np.testing.assert_array_equal(p, p2)
                np.testing.assert_array_equal(t, t2)
                self.assertEqual(l, l2)
                np.testing.assert_allclose(p[:, 2], -.11)
            self.assertAlmostEqual(sum(polygon_area(p) for p, _, _ in a), polygon_area(q), places=12)


class ShipWiperTest(unittest.TestCase):
    def test_pantograph_linkage_and_clear_glass(self):
        from af_producer.structures.ships_details import pantograph_layout
        panes = [
            np.array([[0, 0, -.11], [1.2, 0, -.11], [1.2, 1, -.11], [0, 1, -.11]]),
            np.array([[0, 0, -.11], [.65, 0, -.11], [.95, 1.4, -.11], [-.2, 1.4, -.11]]),
            np.array([[0, 0, -.11], [.36, 0, -.11], [.32, .48, -.11], [.02, .48, -.11]]),
        ]
        for q in panes:
            for park in (-1, .24, .5, .76, 2):
                with self.subTest(q=q.tolist(), park=park):
                    pivots, ends, blade, normal, width, height = pantograph_layout(q, park)
                    np.testing.assert_allclose(pivots[1] - pivots[0], ends[1] - ends[0], atol=1e-12)
                    np.testing.assert_allclose(ends[1] - pivots[1], ends[0] - pivots[0], atol=1e-12)
                    np.testing.assert_allclose((blade - q[0]) @ normal, .014, atol=1e-12)
                    self.assertTrue(np.all((pivots - q[0]) @ normal > (ends - q[0]) @ normal))
                    self.assertTrue(np.all((ends - q[0]) @ normal > .014))
                    self.assertGreater(width, 0)
                    self.assertGreater(height, 0)
                    # In-plane projection: every blade point remains within
                    # the convex clear pane, even when parked near its sides.
                    for point in blade - normal * .014:
                        edges = np.roll(q, -1, axis=0) - q
                        self.assertTrue(np.all(np.cross(edges, point - q) @ normal > 0))
                    self.assertLessEqual(np.linalg.norm(blade[1] - blade[0]), .8 * max(
                        np.linalg.norm(q[3] - q[0]), np.linalg.norm(q[2] - q[1])))

    def test_wiper_geometry_is_finite_deterministic_and_close_lod_only(self):
        from af_producer.structures.ships_details import wiper, pantograph_layout
        q = np.array([[0, 0, -.11], [.8, 0, -.11], [.95, 1, -.11], [-.1, 1, -.11]])
        with self.assertRaises(ValueError):
            pantograph_layout(np.zeros((4, 3)), .5)
        a, b = Kit(3, 0, "wiper"), Kit(3, 0, "wiper")
        for k in (a, b):
            wiper(k, q, "bridge")
        self.assertGreater(len(a.chunks), 0)
        self.assertEqual(len(a.chunks), len(b.chunks))
        for x, y in zip(a.chunks, b.chunks):
            self.assertTrue(np.isfinite(x[0]).all())
            self.assertTrue(np.array_equal(x[0], y[0]))
            self.assertTrue(np.array_equal(x[6], y[6]))
        self.assertLess(sum(len(c[6]) for c in a.chunks), 1000)
        for detail in (1, 2):
            k = Kit(3, detail, "wiper")
            wiper(k, q, "bridge")
            self.assertEqual(len(k.chunks), 0)


class ShipWinchTest(unittest.TestCase):
    def test_winding_is_continuous_and_fits_between_flange_faces(self):
        from af_producer.structures.ships import winch_winding
        # Small rescue-boat windlass through the largest supply-ship drum.
        for w, r in ((.4, .14), (.5, .16), (.42, .15), (1.15, .55),
                     (1.265, .42), (1.65, .42), (2.2, .42), (2.6, .75), (2, .55)):
            with self.subTest(w=w, r=r):
                points, cable = winch_winding(w, r)
                self.assertTrue(np.isfinite(points).all())
                self.assertTrue(np.array_equal(points, winch_winding(w, r)[0]))
                self.assertGreater(cable, 0)
                self.assertLessEqual(len(points), 641)
                self.assertEqual((len(points) - 1) % 16, 0)
                self.assertTrue((np.diff(points[:, 0]) > 0).all())
                self.assertGreaterEqual(points[0, 0] - cable, -w / 2 + .03)
                self.assertLessEqual(points[-1, 0] + cable, w / 2 - .03)
                radial = np.linalg.norm(points[:, 1:] - (1.5 * r, 0), axis=1)
                np.testing.assert_allclose(radial + cable, .72 * r, atol=1e-12)
                pitch = points[16, 0] - points[0, 0]
                self.assertGreaterEqual(pitch, 2 * cable - 1e-12)
                self.assertLessEqual(pitch, 3 * cable + 1e-12)

    def test_winch_mesh_is_deterministic_and_distant_lods_stay_smaller(self):
        from af_producer.structures.ships import winch
        levels = []
        for detail in (0, 1, 2):
            k = Kit(3, detail, "winch")
            winch(k, (0, 0, 0), w=2.6, r=.75)
            p = np.concatenate([c[0] for c in k.chunks])
            self.assertTrue(np.isfinite(p).all())
            levels.append(sum(len(c[6]) for c in k.chunks))
            # All winding is within the original flange radius; the
            # motor, base and supports define the unchanged overall bounds.
            self.assertLessEqual(p[:, 1].max(), 2.5 * .75 + 1e-6)
        self.assertGreater(levels[0], levels[1])
        self.assertGreater(levels[1], levels[2])
        self.assertLess(levels[0], 12000)
        a, b = Kit(3, 0, "winch"), Kit(3, 0, "winch")
        for k in (a, b):
            winch(k, (0, 0, 0), w=2.6, r=.75)
        self.assertEqual(len(a.chunks), len(b.chunks))
        for x, y in zip(a.chunks, b.chunks):
            self.assertTrue(np.array_equal(x[0], y[0]))
            self.assertTrue(np.array_equal(x[6], y[6]))


class AssetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        scratch = tempfile.TemporaryDirectory(); cls.addClassCleanup(scratch.cleanup)
        cls.root = Path(scratch.name)
        cls.info = b.build("fixture", out=str(cls.root / "a"), assets=(*DRAWN, YARD))

    def test_every_part_has_three_shrinking_levels_and_measured_errors(self):
        for asset in DRAWN:
            self.assertEqual([p["part"] for p in self.info[asset]["parts"]], sorted(p.name for p in parts_of(asset)))
            for part in self.info[asset]["parts"]:
                with self.subTest(part["part"]):
                    triangles, errors = ([level[key] for level in part["lods"]] for key in ("triangles", "geometricErrorMetres"))
                    self.assertEqual(len(triangles), 3); self.assertGreater(triangles[0], 2 * triangles[1]); self.assertGreater(triangles[1], triangles[2])
                    self.assertEqual(errors[0], 0); self.assertTrue(0 < errors[1] <= errors[2] < 5, errors)

    def test_parts_reach_below_ground_or_water(self):
        """Terrain is uneven and the sea has no hull-shaped hole, so nothing may end at Y = 0."""
        surface_only = {"snowmobile_sled", "crates_pile", "boat_ashore", "container_red", "container_blue", "container_white", "container_stack"}
        for asset in DRAWN:
            for part in self.info[asset]["parts"]:
                if part["part"] not in surface_only:
                    self.assertLess(part["bounds"][0][1], -.8, part["part"])

    def test_files_are_valid_and_a_second_build_is_identical(self):
        subset = {SHIPS: "fishing_boat", HOUSES: "hut", PROPS: "drying_rack", PLATFORMS: "platform_wellhead"}
        for run in ("b", "c"):
            b.build("fixture", out=str(self.root / run), assets=tuple(subset), parts=list(subset.values()), workers=1 if run == "c" else None)
        for asset in subset:
            stem = asset.split("-")[1].lower()
            for k in range(3):
                name = f"{asset}/{stem}-lod{k}.glb"
                self.assertEqual((self.root / "b" / name).read_bytes(), (self.root / "c" / name).read_bytes(), name)
        for asset in (*DRAWN, YARD):
            for k in range(3):
                meshes = read_glb(str(self.root / "a" / asset / f"{asset.split('-')[1].lower()}-lod{k}.glb"))
                self.assertEqual(validate(meshes), [])
                for m in meshes:
                    self.assertEqual(m.tints is not None, m.material == "af-structure")
                    if m.tints is not None:
                        self.assertLess(int(m.colors[:, 3].max()), len(SURFACES))


class SurfaceTest(unittest.TestCase):
    def test_paving_has_no_cast_wall_relief_and_preserves_dielectric_channels(self):
        from af_producer.structures.textures import build_surface
        from af_producer.structures.textures_recipes import Grid, concrete_paving

        self.assertEqual(INDEX["concrete-paving"], 19)
        for size in (128, 512, 1024):
            with self.subTest(size=size):
                albedo, height, rough, cavity, hold = concrete_paving(Grid(size, 11, 4.0))
                self.assertTrue(np.all(np.isfinite(height)))
                self.assertLess(float(np.ptp(height)), .006)
                self.assertLess(float(np.ptp(albedo)), .25)
                self.assertTrue(np.all((rough >= .65) & (rough <= .90)))
                self.assertIsNone(hold)
                maps = build_surface("concrete-paving", size, 11, 4.0)
                self.assertEqual(int(maps["orm"][..., 2].max()), 0)
                self.assertEqual(int(maps["paint"].min()), 255)
                self.assertGreater(int(maps["normal"][..., 2].min()), 235)
                for key, pixels in build_surface("concrete-paving", size, 11, 4.0).items():
                    np.testing.assert_array_equal(pixels, maps[key])


    def test_solar_cells_are_dark_beneath_smooth_dielectric_glass(self):
        from af_producer.structures.textures import build_surface
        from af_producer.structures.textures_recipes import Grid, solar
        from af_producer.materials import srgb_to_linear

        self.assertEqual(INDEX["solar"], 13)
        for size in (128, 512, 1024):
            with self.subTest(size=size):
                albedo, height, rough, cavity, hold = solar(Grid(size, 11, 4.0))
                self.assertLess(float(np.ptp(height)), .0003)
                self.assertLess(float(albedo.mean()), .065)
                self.assertIsNone(hold)
                self.assertTrue(np.all((rough >= .15) & (rough <= .32)))
                maps = build_surface("solar", size, 11, 4.0)
                linear = srgb_to_linear(maps["baseColor"] / 255.0)
                self.assertLess(float(linear.mean()), .065)
                self.assertGreater(float(linear.mean()), .02)
                self.assertGreater(float(linear[..., 2].mean()), float(linear[..., 0].mean()))
                self.assertEqual(int(maps["orm"][..., 2].max()), 0)
                self.assertEqual(int(maps["paint"].min()), 255)
                self.assertGreater(int(maps["normal"][..., 2].min()), 250)
                for key, pixels in build_surface("solar", size, 11, 4.0).items():
                    np.testing.assert_array_equal(pixels, maps[key])


    def test_stainless_satin_finish_preserves_conductor_reflectance(self):
        from af_producer.structures.textures import build_surface
        from af_producer.structures.textures_recipes import Grid, brushed_stainless

        for size in (128, 512, 1024):
            with self.subTest(size=size):
                albedo, height, rough, cavity, hold = brushed_stainless(Grid(size, 11, 4.0))
                np.testing.assert_allclose(albedo.mean(axis=(0, 1)), [.56, .57, .58], atol=.015)
                self.assertGreater(float(rough.mean()), .44)
                self.assertLess(float(rough.mean()), .48)
                self.assertLess(float(np.ptp(height)), .0002)
                self.assertIsNone(hold)
                maps = build_surface("brushed-stainless", size, 11, 4.0)
                self.assertTrue(np.all(maps["orm"][..., 2] == 255))
                self.assertGreaterEqual(int(maps["orm"][..., 1].min()), round(.38 * 255))
                self.assertLessEqual(int(maps["orm"][..., 1].max()), round(.54 * 255))

    def test_architectural_metals_have_distinct_pbr_channels(self):
        from af_producer.structures.textures import build_surface
        self.assertEqual(INDEX["coated-aluminium"], 17)
        self.assertEqual(INDEX["brushed-stainless"], 18)
        for size in (128, 512):
            with self.subTest(size=size):
                for name, metallic in (("coated-aluminium", 0), ("brushed-stainless", 255)):
                    maps = build_surface(name, size, 11, 4.0)
                    self.assertTrue(np.all(maps["orm"][..., 2] == metallic))
                    self.assertEqual(int(maps["paint"].min()), 255)
                    self.assertGreater(int(maps["normal"][..., 2].min()), 250)
                    for key, pixels in build_surface(name, size, 11, 4.0).items():
                        np.testing.assert_array_equal(pixels, maps[key])


    def test_facade_coating_is_a_clean_dielectric(self):
        from af_producer.structures.textures import build_surface
        from af_producer.structures.textures_recipes import Grid, facade_coating
        self.assertEqual(INDEX["facade-coating"], 16)
        for size in (128, 512):
            with self.subTest(size=size):
                albedo, height, rough, cavity, hold = facade_coating(Grid(size, 11, 4.0))
                self.assertLess(float(np.ptp(height)), .0003)
                self.assertLess(float(np.ptp(albedo)), .10)
                self.assertIsNone(hold)
                self.assertTrue(np.all((rough >= .40) & (rough <= .60)))
                maps = build_surface("facade-coating", size, 11, 4.0)
                for key, pixels in build_surface("facade-coating", size, 11, 4.0).items():
                    np.testing.assert_array_equal(pixels, maps[key])
                self.assertEqual(int(maps["orm"][..., 2].max()), 0)
                self.assertEqual(int(maps["paint"].min()), 255)
                self.assertGreater(int(maps["normal"][..., 2].min()), 250)

    def test_office_cladding_uses_coating_at_all_lods(self):
        hq = landmark.headquarters()
        for detail in (0, 1, 2):
            k = Kit(11, detail, "office")
            offices.draw(k, hq)
            coated = [c for c in k.chunks if c[4][0] == INDEX["facade-coating"]]
            for name in ("cladding", "entrance-wall"):
                tint = hq.finishes[name].tint
                self.assertTrue(any(np.allclose(c[3][0, :3], tint) for c in coated), name)

    def test_brick_mortar_is_shallow_mineral_and_deterministic(self):
        from af_producer.structures.textures_recipes import Grid, brick
        from af_producer.structures.textures import build_surface

        for size in (128, 512):
            with self.subTest(size=size):
                albedo, height, rough, cavity, hold = brick(Grid(size, 11, 4.0))
                self.assertTrue(np.isfinite(height).all())
                self.assertLess(float(np.ptp(height)), .008)
                self.assertGreater(float(np.ptp(height)), .001)
                self.assertIsNone(hold)
                self.assertGreaterEqual(float(albedo.min()), .12)
                self.assertLessEqual(float(albedo.max()), .85)
                low, high = height <= np.quantile(height, .10), height >= np.quantile(height, .75)
                self.assertGreater(float(rough[low].mean()), float(rough[high].mean()))
                self.assertGreater(float(albedo[low].mean() / albedo[high].mean()), .70)
                maps = build_surface("brick", size, 11, 4.0)
                repeat = build_surface("brick", size, 11, 4.0)
                for key in maps:
                    np.testing.assert_array_equal(maps[key], repeat[key])
                normal = maps["normal"].astype(float) / 127.5 - 1
                self.assertLess(float(np.abs(np.linalg.norm(normal, axis=-1) - 1).max()), .01)
                self.assertTrue(np.all(normal[..., 2] > 0))
                self.assertEqual(int(maps["orm"][..., 2].max()), 0)

    def test_sets_are_complete_and_repeatable(self):
        with tempfile.TemporaryDirectory() as one, tempfile.TemporaryDirectory() as two:
            meta = write_library(one, "fixture"); write_library(two, "fixture")
            self.assertEqual(json.loads((Path(one) / "materials.json").read_text(encoding="utf-8"))["assetId"], ASSET_ID)
            self.assertEqual({m["name"]: m["surfaceIndex"] for m in meta["materials"]}, {n: i for i, (n, tile) in enumerate(SURFACES) if tile})
            for m in meta["materials"]:
                for record in m["maps"].values():
                    self.assertEqual((Path(one) / record["path"]).read_bytes(), (Path(two) / record["path"]).read_bytes())


if __name__ == "__main__":
    unittest.main()
