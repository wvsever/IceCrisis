"""AF-PROD / AF-LOD tests.  Everything runs on the small ``fixture`` profile."""
import contextlib
import copy
import hashlib
import io
import json
import os
import pathlib
import struct
import sys
import tempfile
import unittest

import numpy as np

from af_producer import __main__ as cli, build as b, glacier, lod
from af_producer.fields import facets
from af_producer.glb import GlbError, read_glb, validate, write_glb
from af_producer.mesh import Mesh, edge_use, signed_volume, unit
from af_producer.terrain import PROFILES, TERMINUS_Z, build_terrain, centreline


def tree_hashes(root):
    out = {}
    for d, _, names in os.walk(root):
        for n in names:
            if n != "timings.json":
                p = os.path.join(d, n)
                out[os.path.relpath(p, root)] = hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
    return out


def simple_mesh(name="AF-TERRAIN-001/tile_00_00/lod0"):
    p = np.array([[0, 0, 0], [0, 0, 1], [1, 0, 1], [1, 0, 0]], np.float32)
    return Mesh(p, np.tile(np.float32([0, 1, 0]), (4, 1)), p[:, ::2], np.array([[0, 1, 2], [0, 2, 3]]),
                "af-rock", np.full((4, 4), 255), name)


def patch_glb(data, edit):
    n = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + n]); edit(doc)
    js = json.dumps(doc).encode(); js += b" " * (-len(js) % 4)
    rest = data[20 + n:]
    return struct.pack("<III", 0x46546C67, 2, 20 + len(js) + len(rest)) + struct.pack("<II", len(js), 0x4E4F534A) + js + rest


class Fixture(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out = os.path.join(cls.tmp.name, "a")
        cls.info = b.build("fixture", out=cls.out)
        cls.profile = PROFILES["fixture"]
        cls.terrain = build_terrain("fixture")
        cls.meshes = {a: [read_glb(os.path.join(cls.out, f["path"])) for f in cls.info[a]["files"]] for a in b.ASSETS}

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()


class Build(Fixture):
    def test_deterministic(self):
        other = os.path.join(self.tmp.name, "b")
        b.build("fixture", out=other)
        self.assertEqual(tree_hashes(self.out), tree_hashes(other))

    def test_seed_changes_output(self):
        other = os.path.join(self.tmp.name, "c")
        b.build("fixture", seed=5, out=other, assets=(b.TERRAIN,))
        name = f"{b.TERRAIN}/terrain-lod0.glb"
        self.assertNotEqual(tree_hashes(self.out)[name], tree_hashes(other)[name])
        self.assertFalse(os.path.exists(os.path.join(other, b.GLACIER)))

    def test_emitted_files_validate(self):
        self.assertEqual(b.verify(self.out), [])

    def test_node_names_and_errors(self):
        for asset, levels in self.meshes.items():
            for k, meshes in enumerate(levels):
                for m in meshes:
                    self.assertRegex(m.name, rf"^{asset}/[a-z]+_\d\d(_\d\d)?/lod{k}$")
                    e = m.extras["geometricErrorMetres"]
                    self.assertTrue(e == 0 if k == 0 else e >= 0)

    def test_cli_refuses_repository_output(self):
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            cli.main(["build", "--profile", "fixture", "--out", os.path.join(os.path.dirname(__file__), "x")])


class Lods(Fixture):
    def weld(self, meshes):
        """Merge exactly equal positions; seams only close if they are bit-identical."""
        p = np.concatenate([m.positions for m in meshes]); off = np.cumsum([0] + [len(m.positions) for m in meshes])
        t = np.concatenate([m.indices + o for m, o in zip(meshes, off)])
        _, inv = np.unique(p.view(np.uint32).reshape(-1, 3), axis=0, return_inverse=True)
        return inv.reshape(-1)[t]

    def outer_edges(self, asset):
        """Boundary edge count of the uncut LOD0 surface."""
        return edge_use(self.weld(self.meshes[asset][0]))

    def test_mixed_levels_have_no_cracks(self):
        rng = np.random.default_rng(3)
        for asset in (b.TERRAIN, b.GLACIER):
            by = [{m.name.split("/")[1]: m for m in lv} for lv in self.meshes[asset]]
            ref = self.outer_edges(asset)
            self.assertEqual(ref[1:], (0, 0))
            for _ in range(3):
                pick = [by[int(rng.integers(3))][k] for k in sorted(by[0])]
                self.assertEqual(edge_use(self.weld(pick)), ref, asset)

    def test_shared_borders_are_bit_identical(self):
        for asset in (b.TERRAIN, b.GLACIER):
            seen, shared = {}, 0
            for level in self.meshes[asset]:
                for m in level:
                    raw = zip(m.positions.view("V12").ravel().tolist(), m.normals.view("V12").ravel().tolist(),
                              m.colors.view("V4").ravel().tolist())
                    for p, n, c in raw:
                        if p in seen:
                            shared += 1; self.assertEqual(seen[p], (n, c))
                        else:
                            seen[p] = (n, c)
            self.assertGreater(shared, 1000)

    def test_levels_shrink(self):
        for asset in b.ASSETS:
            t = [f["triangles"] for f in self.info[asset]["files"]]
            self.assertTrue(t[0] > t[1] >= t[2], t)

    def test_error_is_measured(self):
        """A known spike removed by a coarse level is reported at its true size."""
        n = 32; y, x = np.mgrid[0:n + 1, 0:n + 1].astype(np.float32)
        p = np.stack([x, np.zeros_like(x), y], -1); p[5, 5, 1] = .75
        g = lod.GridLod(p, 16).build((.01, 5.0))
        self.assertTrue(g.active[0][5, 5] and not g.active[1][5, 5])
        e = g.tile_errors(1)
        self.assertAlmostEqual(e[0, 0], .75, places=5); self.assertEqual(e[1, 1], 0)

    def test_grid_requires_whole_tiles(self):
        with self.assertRaises(ValueError):
            lod.GridLod(np.zeros((20, 33, 3), np.float32), 16)

    def test_terrain_faces_up(self):
        for m in self.meshes[b.TERRAIN][0][:20]:
            q = m.positions[m.indices]
            up = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, 1]
            self.assertGreater((up > 0).mean(), .97)


class Landscape(Fixture):
    def test_channel_width(self):
        w = b.channel_widths(self.terrain)
        self.assertLessEqual(w[0, 0], -6950); self.assertGreaterEqual(w[-1, 0], 990)
        self.assertGreaterEqual((w[:, 2] - w[:, 1]).min(), 700)

    def test_channel_is_deep_and_origin_is_water(self):
        z = np.arange(-6900, 1000, 40.0)
        self.assertLess(self.terrain.height_at(centreline(z), z).max(), -30)
        self.assertLess(self.terrain.heightAt(0, 0), 0); self.assertAlmostEqual(float(centreline(0)), 0, places=9)

    def test_wall_heights(self):
        t = self.terrain
        for z0 in range(-7000, -1000, 1000):
            z = np.arange(z0, z0 + 1000, 50.0)[:, None]
            for side in (-1, 1):
                x = centreline(z) + side * np.arange(400, 2600, 40.0)
                self.assertGreater(t.height_at(x, np.broadcast_to(z, x.shape)).max(), 700, (z0, side))
        self.assertLess(t.h.max(), 1900)

    def test_height_at_matches_mesh(self):
        p = self.terrain.positions()[20:-20:7, 20:-20:7].reshape(-1, 3)
        e = np.abs(self.terrain.height_at(p[:, 0], p[:, 2]) - p[:, 1])
        self.assertLess(np.percentile(e, 99), .5)

    def test_extent(self):
        lo, hi = self.info[b.TERRAIN]["bounds"]
        self.assertEqual((lo[0], lo[2], hi[0], hi[2]), (-6000, -11000, 6000, 1000))

    def test_anchors(self):
        a = {q["id"]: q["position"] for q in self.info[b.TERRAIN]["anchors"]}
        self.assertEqual(a["channel-start"], [0, 0, 0])
        self.assertIn("shore-landing-3", a)

    def test_terminus(self):
        g = self.info[b.GLACIER]
        c = g["crestHeightMetres"]
        self.assertGreaterEqual(c["min"], 30); self.assertLessEqual(c["max"], 90)
        self.assertLess(abs(g["frontZ"]["max"] - TERMINUS_Z), 160)
        self.assertGreater(g["maxCrevasseDepthMetres"], 15)

    def test_seracs_differ_in_size(self):
        _, size = glacier._uneven(np.arange(-40, 40, .01), 3)
        i = np.flatnonzero(np.diff(size)); widths = np.diff(i)
        self.assertGreater(widths.max() / widths.min(), 3); self.assertGreater(widths.std() / widths.mean(), .35)

    def test_glacier_mask_a_separates_debris_from_ice(self):
        m = glacier.build_glacier(self.terrain, self.profile)[1] / 255
        debris = (m[..., 3] < .2).mean()
        self.assertGreater(debris, .01); self.assertLess(debris, .4)       # moraines, not a dirty glacier
        self.assertGreater((m[..., 3] > .3).mean(), .5); self.assertLess((m[..., 3] > .7).mean(), .35)

    def test_fracture_blocks_have_sharp_joints(self):
        x = np.linspace(0, 20, 4001, dtype=np.float32)
        offset, tilt, gap = facets(x, np.full_like(x, .4), 1)
        jump = np.abs(np.diff(offset)) > 0
        self.assertGreater(jump.sum(), 10); self.assertLess(gap[:-1][jump].max(), .02)
        self.assertLess(np.abs(np.diff(tilt))[~jump].max(), .02)

    def test_glacier_margins_are_buried(self):
        p = glacier.build_glacier(self.terrain, self.profile)[0]
        nf = self.profile.glacier[0] // 6
        for col in (0, -1):
            e = p[nf:, col]
            buried = e[:, 1] < self.terrain.height_at(e[:, 0], e[:, 2]) + 1
            self.assertTrue((buried | (e[:, 1] < -20)).all())


class SeaIce(Fixture):
    def test_floes_are_watertight(self):
        for level in self.meshes[b.SEAICE]:
            self.assertGreaterEqual(len(level), 8)
            for m in level:
                self.assertEqual(edge_use(m.indices), (0, 0, 0), m.name)
                self.assertGreater(signed_volume(m.positions, m.indices), 0, m.name)
                self.assertLess(m.positions[:, 1].min(), 0); self.assertGreater(m.positions[:, 1].max(), .1)

    def test_placements_keep_the_channel_clear(self):
        info = self.info[b.SEAICE]; r = {f["part"]: f["radiusMetres"] for f in info["floes"]}
        self.assertGreater(len(info["placements"]), 60)
        q = np.array([[p["x"], p["z"], r[p["part"]] * p["scale"]] for p in info["placements"]])
        gap = np.abs(q[:, 0] - centreline(q[:, 1])) - q[:, 2]
        self.assertGreater(gap.min(), info["clearChannelHalfWidthMetres"] - .01)
        self.assertLess(self.terrain.height_at(q[:, 0], q[:, 1]).max(), 0)


class Glb(unittest.TestCase):
    def test_round_trip(self):
        m = simple_mesh(); data = write_glb([m])
        self.assertEqual(data, write_glb([copy.deepcopy(m)]))
        r = read_glb(data)[0]
        for k in ("positions", "normals", "uvs", "indices", "colors"):
            np.testing.assert_array_equal(getattr(r, k), getattr(m, k))
        self.assertEqual((r.name, r.material), (m.name, m.material)); self.assertEqual(validate([r]), [])

    def test_writer_rejects(self):
        with self.assertRaises(GlbError):
            write_glb([simple_mesh(), simple_mesh()])
        with self.assertRaises(GlbError):
            write_glb([])
        m = simple_mesh(); m.indices[0, 0] = 9
        with self.assertRaises(GlbError):
            write_glb([m])

    def test_reader_rejects(self):
        d = write_glb([simple_mesh()])
        cases = {"magic": b"xxxx" + d[4:], "short": d[:10], "cut": d[:-4], "padded": d + b"\0\0\0\0",
                 "uri": patch_glb(d, lambda j: j["buffers"][0].update(uri="a.bin")),
                 "extension": patch_glb(d, lambda j: j.update(extensionsUsed=["KHR_x"])),
                 "accessor": patch_glb(d, lambda j: j["accessors"][0].update(count=400)),
                 "version": patch_glb(d, lambda j: j["asset"].update(version="1.0"))}
        for name, bad in cases.items():
            with self.subTest(name), self.assertRaises(GlbError):
                read_glb(bad)

    def test_validator_finds_defects(self):
        def nan(m): m.positions[0, 0] = np.nan
        def index(m): m.indices[0, 0] = 7
        def normal(m): m.normals[1] *= 2
        def flat(m): m.indices[1] = [0, 0, 1]
        def bounds(m): m.declared_bounds = [[0, 0, 0], [5, 5, 5]]
        def material(m): m.material = "other"
        for f, word in ((nan, "finite"), (index, "range"), (normal, "unit"), (flat, "degenerate"),
                        (bounds, "bounds"), (material, "material")):
            m = simple_mesh(); f(m)
            self.assertIn(word, " ".join(validate([m])), f.__name__)

    def test_unit_normals(self):
        self.assertTrue(np.allclose(unit([[3, 4, 0], [0, 0, 0]]), [[.6, .8, 0], [0, 1, 0]]))


if __name__ == "__main__":
    sys.exit(unittest.main())
