"""AF-PROD / AF-LOD tests.  Everything runs on the small ``fixture`` profile."""
import contextlib
import copy
import hashlib
import io
import json
import os
import shutil
import pathlib
import struct
import sys
import tempfile
import unittest
from collections import Counter
from types import SimpleNamespace
import zlib

import numpy as np

from af_producer import __main__ as cli, bergs, build as b, erosion, fracture, glacier, ledges, lod, seaice, shore
from af_producer.fields import facets
from af_producer.glb import GlbError, read_glb, validate, write_glb
from af_producer.mesh import Mesh, creases, edge_use, signed_volume, unit, vertex_normals
from af_producer.terrain import PROFILES, TERMINUS_Z, build_terrain, centreline


def tree_hashes(root):
    out = {}
    for d, _, names in os.walk(root):
        for n in names:
            if n != "timings.json":
                p = os.path.join(d, n)
                out[os.path.relpath(p, root)] = hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
    return out


def read_png(path):
    """Bytes of a PNG written by encode_png as (H, W, bytes per pixel); 16-bit grey has its high byte first."""
    data = pathlib.Path(path).read_bytes(); w, h, depth, colour = struct.unpack_from(">IIBB", data, 16)
    k = {0: 2, 2: 3}[colour]; raw = np.frombuffer(zlib.decompress(data[data.index(b"IDAT") + 4:-16]), np.uint8).reshape(h, 1 + w * k)
    assert depth == (16 if colour == 0 else 8)
    out = np.zeros((h, w * k), np.uint8)
    for r in range(h):                                       # filters 1 (left) and 2 (up) are the only ones used
        line = raw[r, 1:]
        out[r] = line + out[r - 1] if raw[r, 0] == 2 and r else line if raw[r, 0] == 2 else np.cumsum(line.reshape(w, k), 0, np.uint8).ravel()
    return out.reshape(h, w, k)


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


def welded(p, tri):
    """Triangles over unique positions; vertices are split where normals differ."""
    return np.unique(np.round(p.astype(np.float64), 5), axis=0, return_inverse=True)[1].reshape(-1)[tri]


# One canonical baseline per unittest module invocation. Test classes get
# private copies of both the files and metadata; independent builds in Build
# still execute the actual producer and check reproducibility.
def setUpModule():
    global _fixture_out, _fixture_info
    scratch = tempfile.TemporaryDirectory()
    unittest.addModuleCleanup(scratch.cleanup)
    _fixture_out = os.path.join(scratch.name, "baseline")
    _fixture_info = b.build("fixture", out=_fixture_out)


class Fixture(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.tmp.cleanup)
        cls.out = os.path.join(cls.tmp.name, "a")
        shutil.copytree(_fixture_out, cls.out)
        cls.info = copy.deepcopy(_fixture_info)
        cls.profile = PROFILES["fixture"]
        cls.terrain = build_terrain("fixture")
        cls.meshes = {a: [read_glb(os.path.join(cls.out, f["path"])) for f in cls.info[a]["files"]] for a in b.ASSETS}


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

    def test_split_terrain_preserves_meshes_and_metadata(self):
        with tempfile.TemporaryDirectory() as out:
            records = b._emit(out, b.TERRAIN, "terrain", self.meshes[b.TERRAIN], split_tiles=True)
            expected = {m.name: m for level in self.meshes[b.TERRAIN] for m in level}
            self.assertEqual(len(records), len(expected))
            seen = set()
            for record in records:
                data = pathlib.Path(out, record["path"]).read_bytes()
                self.assertEqual(len(data), record["bytes"])
                self.assertEqual(hashlib.sha256(data).hexdigest(), record["sha256"])
                (mesh,) = read_glb(data)
                self.assertNotIn(mesh.name, seen)
                seen.add(mesh.name)
                original = expected[mesh.name]
                self.assertEqual(mesh.extras, original.extras)
                self.assertEqual(mesh.material, original.material)
                for attr in ("positions", "normals", "uvs", "indices", "colors"):
                    np.testing.assert_array_equal(getattr(mesh, attr), getattr(original, attr))
            self.assertEqual(seen, set(expected))
            self.assertEqual(b.verify(out), [])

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
                    uses = Counter(m.positions.view("V12").ravel().tolist())
                    t = m.indices.astype(np.int64); e = np.sort(t[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), 1)
                    key = self.weld([m])[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2); key = np.sort(key, 1)
                    _, inv, count = np.unique(key, axis=0, return_inverse=True, return_counts=True)
                    rim = set(m.positions.view("V12").ravel()[e[count[inv.reshape(-1)] == 1]].ravel().tolist())
                    for p, n, c in raw:
                        if uses[p] > 1:                  # a crease in the rock or an edge of an ice block, never on the tile's rim
                            self.assertNotIn(p, rim); continue
                        if asset == b.TERRAIN and p not in rim:
                            continue
                        if p in seen and (asset == b.TERRAIN or seen[p][0] != m.name.split("/")[1]):      # the levels of a tile's solid front differ
                            shared += 1; self.assertEqual(seen[p][1:], (n, c))
                        else:
                            seen.setdefault(p, (m.name.split("/")[1], n, c))
            self.assertGreater(shared, 1000 if asset == b.TERRAIN else 500)

    def test_creases_split_sharp_edges_only(self):
        """A roof over flat ground: its ridge gets two normals, the flat part and the rim keep one, and nothing moves."""
        z, x = np.mgrid[0:7, 0:13].astype(np.float32); y = np.maximum(3 - np.abs(x - 6), 0) * 2
        p = np.stack([x, y, z], -1).reshape(-1, 3); i = np.arange(len(p)).reshape(7, 13)
        q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
        tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
        m = Mesh(p, vertex_normals(p, tri), p[:, ::2], tri, "af-rock", np.full((len(p), 4), 9), "x")
        creases(m, len(p), np.zeros(len(p), bool))
        np.testing.assert_array_equal(m.positions[m.indices], p[tri])
        count = Counter(map(tuple, m.positions.tolist()))
        self.assertEqual(count[6, 6, 3], 2); self.assertEqual(count[6, 6, 0], 1); self.assertEqual(count[1, 0, 3], 1)
        np.testing.assert_allclose(np.linalg.norm(m.normals, axis=1), 1, atol=1e-5)
        corner = m.normals[m.indices]; q = m.positions[m.indices]; face = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        inner = (q[:, :, 2].min(1) > 0) & (q[:, :, 2].max(1) < 6) & (q[:, :, 1].max(1) > 5)
        self.assertGreater((corner * (face / np.linalg.norm(face, axis=1)[:, None])[:, None]).sum(-1)[inner].min(), .99)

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

    def test_surface_distance_is_exact(self):
        rng = np.random.default_rng(5)
        tri = rng.uniform(-60, 60, (150, 1, 3)) + rng.uniform(-9, 9, (150, 3, 3)); p = rng.uniform(-70, 70, (200, 3))
        got = lod.surface_distance(p, tri)
        # dense samples of every triangle can only be farther away, and hardly are
        u, v = np.meshgrid(np.linspace(0, 1, 60), np.linspace(0, 1, 60)); k = u + v <= 1; u, v = u[k][:, None], v[k][:, None]
        for i in range(0, 200, 9):
            near = min(np.linalg.norm(t[0] + u * (t[1] - t[0]) + v * (t[2] - t[0]) - p[i], axis=1).min() for t in tri)
            self.assertLessEqual(got[i], near + 1e-6); self.assertGreater(got[i], near - .35)
        bound = got * 1.7 + .5
        self.assertAlmostEqual(lod.measured_error(p, tri, bound), got.max(), places=9)

    def test_tile_errors_match_the_emitted_meshes(self):
        """The recorded error is the exact distance from the LOD0 vertices, blocks included, to the coarser mesh."""
        for asset in (b.TERRAIN, b.GLACIER):
            fine = {m.name.split("/")[1]: m for m in self.meshes[asset][0]}
            for level in self.meshes[asset][1:]:
                q = np.concatenate([m.positions[m.indices] for m in level])
                for m in sorted(level, key=lambda m: -m.extras["geometricErrorMetres"])[:6]:
                    p, e = fine[m.name.split("/")[1]].positions, m.extras["geometricErrorMetres"]
                    surface = m.positions[m.indices] if asset == b.TERRAIN else q
                    self.assertAlmostEqual(lod.measured_error(p, surface), e, delta=.06 * e + .01, msg=m.name)

    def test_grid_requires_whole_tiles(self):
        with self.assertRaises(ValueError):
            lod.GridLod(np.zeros((20, 33, 3), np.float32), 16)

    def test_terrain_faces_up(self):
        for m in self.meshes[b.TERRAIN][0][:20]:
            q = m.positions[m.indices]
            up = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])[:, 1]
            self.assertGreater((up > 0).mean(), .97)


class TileLocalLod(unittest.TestCase):
    def test_adjacent_slope_cannot_hide_terrain_error(self):
        # A peak in the left tile disappears from its coarse surface; the
        # nearby steep right tile must not reduce the left tile's error.
        r, c = np.mgrid[0:5, 0:9].astype(np.float32)
        p = np.stack([c, np.maximum(c - 4, 0) * 5, r], -1)
        p[2, 3, 1] = 10
        for points, tile in ((p, (0, 0)), (p.transpose(1, 0, 2).copy(), (0, 0))):
            with self.subTest(shape=points.shape):
                g = lod.GridLod(points, 4)
                fine = np.ones(points.shape[:2], bool)
                coarse = fine.copy()
                coarse[(2, 3) if points.shape[1] == 9 else (3, 2)] = False
                # One finest-level midpoint removed; every tile border stays.
                g.active = [fine, coarse]
                local = g.tile_errors(1, tile_local=True)
                shared = g.tile_errors(1)
                self.assertAlmostEqual(local[tile], 10.0, places=6)
                self.assertAlmostEqual(shared[tile], 15 / np.sqrt(26), places=6)
                self.assertEqual(np.count_nonzero(local), 1)
                np.testing.assert_array_equal(g.tile_errors(0, tile_local=True), np.zeros_like(local))
                ids, tris = g.triangles(1)
                flat = points.reshape(-1, 3)
                peak = flat[np.argmax(flat[:, 1] * (flat[:, 0] < 4))]
                self.assertAlmostEqual(lod.measured_error(peak[None], flat[tris[ids == 0]]), local[tile], places=6)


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

    def test_snow_map_lies_on_the_ground(self):
        """Read back as a browser would: the height belongs to its texel, and the tide keeps the shore bare."""
        info = self.info[b.TERRAIN]["snowMap"]; g = info["ground"]; n, m = info["size"], g["size"]
        self.assertEqual((n, m), (self.terrain.n, self.terrain.n // 2))
        rgb, snow = (read_png(os.path.join(self.out, k["path"])) for k in (g, info))
        y = g["lowestMetres"] + g["stepMetres"] * (256.0 * rgb[..., 0] + rgb[..., 1])
        c = (np.arange(m) + .5) * info["extentMetres"] / m
        ground = self.terrain.height_at(info["origin"][0] + c[None], info["origin"][1] + c[:, None])
        e = np.median(np.abs(y - ground))                                                # texels are 62 m wide here
        for axis in (0, 1):                                                              # one texel off would be far worse
            self.assertLess(4 * e, np.median(np.abs(y - np.roll(ground, 1, axis))))
        cover = snow[..., 0].reshape(m, 2, m, 2).mean((1, 3)) / 255
        self.assertLess(cover[(y > 0) & (y < 1)].mean(), .4)
        self.assertGreater(cover[self.terrain.masks[1::2, 1::2, 3] > 90].mean(), .9)     # the plateau ice cap is white

    def test_avalanches_gather_in_a_gully_and_stop_below_it(self):
        z, x = np.mgrid[0:80, 0:41].astype(np.float32) * 10
        h = np.maximum(700 - 1.5 * z, 0) + np.minimum(np.abs(x - 200), 60) * .8
        flow = erosion.avalanche(h, 10.0, 60)
        self.assertGreater(flow[35, 20], 4 * flow[35, 5])                                # gully against open slope
        self.assertGreater(flow[48:52, 20].max(), 1); self.assertLess(flow[70, 20], .01)  # a cone, and an end to it

    def test_couloirs_only_remove_ground_and_follow_the_drainage(self):
        z, x = np.mgrid[0:60, 0:60].astype(np.float32) * 15
        h = 1500 - 1.5 * z; area = np.full_like(h, 900); area[:, 30] = 1e5
        cut = erosion.couloirs(h, 15.0, area)
        self.assertGreaterEqual(cut.min(), 0); self.assertGreater(cut[30, 30], 30); self.assertEqual(cut[30, 5], 0)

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

    def test_solid_breaks_meet_in_edges_without_steps(self):
        t = np.linspace(0, 40, 8001, dtype=np.float32); swing = []
        for axis in range(3):
            p = np.full((len(t), 3), .4, np.float32); p[:, axis] = t
            h, gap, _ = glacier.shells3(p, (2, 2, 2), 1); slope = np.diff(h) / (t[1] - t[0])
            self.assertLess(np.abs(slope).max(), 3)                       # a step would fold the sheet
            edge = np.abs(np.diff(slope)) > .3
            self.assertGreater(edge.sum(), 5); self.assertLess(np.median(gap[1:-1][edge]), .02)
            swing.append(np.abs(np.diff(glacier.noise3(p, (2, 2, 2), 1))).mean())
        self.assertLess(max(swing), 1.6 * min(swing))

    def test_front_is_closed_solids_over_a_sunken_sheet(self):
        p, masks, _, info = glacier.build_glacier(self.terrain, self.profile); nf = info["faceRows"]
        blocks = glacier.front_blocks(p, nf, 32, 9.0); again = glacier.front_blocks(p, nf, 32, 9.0, workers=1)
        self.assertGreater(len(blocks), 8)
        for q, same in zip(blocks, again):
            for (v, n, c, tri), other in zip(q["levels"], same["levels"]):
                for a, b_ in zip((v, n, c, tri), other):
                    np.testing.assert_array_equal(a, b_)                       # however many processes made it
                self.assertEqual(edge_use(welded(v, tri)), (0, 0, 0)); self.assertGreater(signed_volume(v, tri), 0)
        top = max(q["levels"][0][0][:, 1].max() for q in blocks); self.assertGreater(top, 40)
        q = p[nf:, 96]; near = q[(q[:, 2] < TERMINUS_Z - 40) & (q[:, 2] > TERMINUS_Z - 120)]
        surface = glacier.front(p, nf)[0].height(near[:, 0] - centreline(near[:, 2]).astype(np.float32), TERMINUS_Z - near[:, 2])
        self.assertGreater((surface - near[:, 1]).min(), 30)

    def test_samples_crowd_onto_a_wall_and_stay_in_order(self):
        y = np.where(np.arange(200)[:, None] < 100, 0, 30).repeat(40, 1).astype(np.float32)
        at = glacier._crowd(y, np.float32(1), np.float32(2))
        self.assertTrue((np.diff(at, axis=0) > 0).all())
        self.assertTrue((at[0] == 0).all()); np.testing.assert_allclose(at[-1], 199, atol=1e-3)
        spacing = np.diff(at[:, 20]); self.assertLess(spacing[90:110].min(), .7); self.assertGreater(spacing[20], .8)

    def test_torn_sheets_sag_back(self):
        x, z = np.meshgrid(np.arange(40.0), -np.arange(40.0))
        p = np.stack([x, np.zeros_like(x), z], -1).astype(np.float32); p[18:21, 15:25, 2] += 4   # three rows folded over
        folded = lambda q: int((glacier._normal(q)[..., 1] < 0).sum())
        self.assertGreater(folded(p), 0); self.assertLess(folded(glacier._sag(p, 0, 5, 2)), folded(p) / 4)

    def test_glacier_margins_are_buried(self):
        p = glacier.build_glacier(self.terrain, self.profile)[0]
        nf = self.profile.glacier[0] // 6
        for col in (0, -1):
            e = p[nf:, col]
            buried = e[:, 1] < self.terrain.height_at(e[:, 0], e[:, 2]) + 1
            self.assertTrue((buried | (e[:, 1] < -20)).all())


class Foreshore(Fixture):
    def test_refinement_happens_near_the_landings_only(self):
        detail = self.info[b.TERRAIN]["shoreDetail"]
        self.assertTrue(detail["refinedParts"]); self.assertGreater(detail["boulders"], 5)
        at = np.array([a["position"] for a in self.info[b.TERRAIN]["anchors"] if a["id"].startswith("shore-landing")])
        s = shore.Shore(at, 10.0, 1)
        far = (at[0] + [shore.REACH + 1, 0, 0]).astype(np.float32)[None]
        self.assertTrue((s.weight(far) == 0).all() or s.distance(far)[0] < shore.REACH)
        self.assertGreater(s.weight(at[:1].astype(np.float32) * [1, 0, 1] + np.float32([0, 5, 0]))[0], .9)

    def test_blocks_are_closed_and_wound_outwards(self):
        for _, _, p, tri in shore.boulders(self.terrain, shore.Shore([[500, 3, -3000]], 9.0, 1), (4, 30), 2):
            self.assertEqual(edge_use(welded(p, tri)), (0, 0, 0)); self.assertGreater(signed_volume(p, tri), 0)

    def test_steps_are_closed_and_lie_against_the_ground(self):
        x = np.float32([1600, 2240]); z = np.float32([200, 500])                       # a plane that rises inland from the water at z 390
        p = np.array([[i, (390 - j) * .5, j] for j in z for i in x], np.float32); tri = np.array([[0, 2, 1], [1, 2, 3]])
        ground = ledges.Ground([SimpleNamespace(positions=p, indices=tri)], (1660.0, 2180.0), (250.0, 480.0))
        runs = ledges.steps(ground, 3); again = ledges.steps(ground, 3); self.assertGreater(len(runs), 3)
        for (v, t, deep), other in zip(runs, again):
            np.testing.assert_array_equal(v, other[0]); self.assertEqual(edge_use(welded(v, t)), (0, 0, 0)); self.assertGreater(signed_volume(v, t), 0)
            self.assertTrue(((deep >= 0) & (deep <= 1)).all()); self.assertLess(np.abs(v[:, 2] - 390).max(), 25); self.assertLess(v[:, 1].max(), 12)
            self.assertLess((v[:, 1] - (390 - v[:, 2]) * .5).max(), 6)                 # no block floats above the slope

    def test_split_shares_new_border_vertices_between_levels(self):
        y, x = np.mgrid[0:3, 0:3].astype(np.float32) * 20
        p = np.stack([x.ravel(), np.full(9, 4, np.float32), y.ravel()], 1)
        tri = np.array([[a, a + 3, a + 4] for a in (0, 1, 3, 4)] + [[a, a + 4, a + 1] for a in (0, 1, 3, 4)])
        s = shore.Shore([[20, 4, 20]], 4.0, 1)
        rim = lambda v: {tuple(q) for q in v.tolist() if q[0] in (0, 40) or q[2] in (0, 40)}
        fine, t, _ = s.split(p, tri, False, []); coarse, u, _ = s.split(p, tri, True, [])
        self.assertEqual(rim(fine), rim(coarse)); self.assertGreater(len(t), 8 * len(tri)); self.assertLess(len(u), len(t))
        for q, k in ((fine, t), (coarse, u)):
            self.assertEqual(edge_use(k)[1:], (0, 0))
            area = np.cross(q[k[:, 1]] - q[k[:, 0]], q[k[:, 2]] - q[k[:, 0]])[:, 1]
            self.assertTrue((area > 0).all()); self.assertAlmostEqual(float(area.sum()) / 2, 1600, places=2)

    def test_curved_split_is_symmetric_and_bows_outwards(self):
        s = shore.Shore([[0, 4, 0]], 4.0, 1); k = np.float32(.6)
        p = np.float32([[-8, 4, 0], [8, 4, 0], [0, 4, 9]]); n = np.float32([[-k, .8, 0], [k, .8, 0], [0, .8, k]])
        rows = lambda q, m: {tuple(a) for a in np.concatenate([q, m], 1).tolist()}
        a = s.split(p, np.array([[0, 2, 1]]), False, [], n); b_ = s.split(p[::-1], np.array([[2, 0, 1]]), False, [], n[::-1])
        self.assertEqual(rows(a[0], a[3]), rows(b_[0], b_[3])); self.assertGreater(a[0][:, 1].max(), 4.5)
        np.testing.assert_allclose((a[3] ** 2).sum(1), 1, atol=1e-5)

    def test_settle_unfolds_without_moving_the_rest(self):
        x, z = np.meshgrid(np.arange(41, dtype=np.float32), np.arange(41, dtype=np.float32))     # a notch: normals converge above it
        p = np.stack([x, 2 * np.abs(x - 20), z], -1).reshape(-1, 3); i = np.arange(1640).reshape(40, 41)[:, :-1].ravel()
        tri = np.concatenate([np.stack([i, i + 41, i + 42], 1), np.stack([i, i + 42, i + 1], 1)])
        move = 3 * shore.vertex_normals(p, tri); free = (p[:, 2] > 0) & (p[:, 2] < 40)
        self.assertGreater(shore.folded(p, p + move, tri)[(free[tri]).all(1)].sum(), 50)
        move[~free] = 0; q = shore.settle(p, move, tri, free)
        self.assertEqual(shore.folded(p, p + q, tri)[(free[tri]).all(1)].sum(), 0); self.assertTrue((q[~free] == 0).all())

    def test_refined_ground_is_not_folded(self):
        """Share of LOD0 triangles near the landings that oppose the mean of their vertex normals; boulders are closed and welded apart."""
        at = [a["position"] for a in self.info[b.TERRAIN]["anchors"] if a["id"].startswith("shore-landing")][:3]
        s = shore.Shore(at, 24.0, 1); bad = total = 0
        for m in self.meshes[b.TERRAIN][0]:
            x = m.positions[m.indices]; n = np.cross(x[:, 1] - x[:, 0], x[:, 2] - x[:, 0]); k = (s.weight(m.positions)[m.indices] > 0).all(1)
            bad += int(((n * m.normals[m.indices].mean(1)).sum(1) < 0)[k].sum()); total += int(k.sum())
        self.assertGreater(total, 100); self.assertLessEqual(bad, .0005 * total)

    def test_relief_has_no_sheer_steps(self):
        s = shore.Shore([[0, 4, 0]], 1.9, b.SEED); x = np.linspace(-60, 60, 60001, dtype=np.float32)
        h = s.relief(np.stack([x, np.full_like(x, 5), .3 * x], 1))
        self.assertGreater(np.ptp(h), 1.5); self.assertLess(np.abs(np.diff(h)).max(), .02)    # a jump would come out as a saw blade

    def test_mask_a_of_terrain_is_a_light_path(self):
        a = self.terrain.masks[..., 3] / 255
        self.assertLess(a.max(), .41); self.assertGreater(a.max(), .35)               # crusted ice cap at most
        self.assertEqual(a[self.terrain.h < 100].max(), 0)                             # rock and scree are opaque


class SeaIce(Fixture):
    def test_floes_are_watertight(self):
        for level in self.meshes[b.SEAICE]:
            self.assertGreaterEqual(len(level), 8)
            for m in level:
                self.assertEqual(edge_use(welded(m.positions, m.indices)), (0, 0, 0), m.name)
                self.assertGreater(signed_volume(m.positions, m.indices), 0, m.name)
                self.assertLess(m.positions[:, 1].min(), 0); self.assertGreater(m.positions[:, 1].max(), .1)

    def test_placements_keep_the_channel_clear(self):
        info = self.info[b.SEAICE]; r = {f["part"]: f["radiusMetres"] for f in info["floes"]}
        self.assertGreater(len(info["placements"]), 60)
        q = np.array([[p["x"], p["z"], r[p["part"]] * p["scale"]] for p in info["placements"]])
        gap = np.abs(q[:, 0] - centreline(q[:, 1])) - q[:, 2]
        self.assertGreater(gap.min(), info["clearChannelHalfWidthMetres"] - .01)
        self.assertLess(self.terrain.height_at(q[:, 0], q[:, 1]).max(), 0)

    def test_placements_do_not_overlap(self):
        info = self.info[b.SEAICE]; shape = {f["part"]: np.array(f["outlineMetres"]) for f in info["floes"]}
        q = np.array([[p["x"], p["z"], shape[p["part"]].max() * p["scale"]] for p in info["placements"]]); a = np.arange(seaice.BINS) * 2 * np.pi / seaice.BINS
        near = 0
        for i, p in enumerate(info["placements"]):
            r = shape[p["part"]] * p["scale"]; t = a - p["yawRadians"]
            edge = q[i, :2] + np.stack([r * np.cos(t), r * np.sin(t)], 1)
            for j in np.flatnonzero(np.hypot(*(q[:, :2] - q[i, :2]).T) < q[:, 2] + q[i, 2]):
                if j != i:
                    o = info["placements"][j]; d = edge - q[j, :2]; near += 1
                    k = np.floor((np.arctan2(d[:, 1], d[:, 0]) + o["yawRadians"]) / (2 * np.pi) * seaice.BINS + .5).astype(int) % seaice.BINS
                    self.assertTrue((np.hypot(*d.T) > shape[o["part"]][k] * o["scale"]).all(), (i, j))
        self.assertGreater(near, 0)

    def test_outlines_contain_the_mesh_as_placed(self):
        """The angle convention of outlineMetres: +X first, towards +Z."""
        info = {f["part"]: f for f in self.info[b.SEAICE]["floes"]}
        for m in self.meshes[b.SEAICE][0]:
            p = m.positions; k = np.floor(np.arctan2(p[:, 2], p[:, 0]) / (2 * np.pi) * seaice.BINS + .5).astype(int) % seaice.BINS
            self.assertTrue((np.hypot(p[:, 0], p[:, 2]) <= np.array(info[m.name.split("/")[1]]["outlineMetres"])[k] + .01).all(), m.name)

    def test_part_order_and_icebergs(self):
        names = [f["part"] for f in self.info[b.SEAICE]["floes"]]
        self.assertEqual(names[:14], [f"floe_{i:02d}" for i in range(10)] + [f"brash_{i}" for i in range(10, 14)])   # layouts name these
        placed = {p["part"] for p in self.info[b.SEAICE]["placements"]}
        for m in self.meshes[b.SEAICE][0]:
            part = m.name.split("/")[1]; ice = part.startswith(("iceberg", "growler"))
            self.assertEqual(m.material, "af-glacial-ice" if ice else "af-sea-ice")
            if ice:
                self.assertGreater(bergs.submerged(m.positions.astype(np.float64), m.indices), .7); self.assertLess(bergs.submerged(m.positions.astype(np.float64), m.indices), .92)
                self.assertGreater(m.colors[:, 3].min(), .33 * 255)                                                   # less would be drawn as debris
        self.assertGreaterEqual(len({q for q in placed if q.startswith("iceberg")}), 8)

    def test_level_errors_are_measured(self):
        fine = {m.name.split("/")[1]: m for m in self.meshes[b.SEAICE][0]}
        for level in self.meshes[b.SEAICE][1:]:
            for m in level[::4]:
                e = lod.measured_error(fine[m.name.split("/")[1]].positions.astype(np.float64), m.positions[m.indices].astype(np.float64))
                self.assertAlmostEqual(e, m.extras["geometricErrorMetres"], delta=.002, msg=m.name)


class Fracture(unittest.TestCase):
    def ball(self, step=.25, flat=.6):
        """A ball cut by a plane, so there is a sharp edge to find."""
        def field(p):
            r = np.linalg.norm(p, axis=1); a = (2 - r, -p / (r[:, None] + 1e-6)); b_ = (flat - p[:, 1], np.broadcast_to(np.float32([0, -1, 0]), p.shape))
            return fracture.lowest(a, b_)
        return fracture.contour(lambda x, y, z: np.minimum(2 - np.sqrt(x * x + y * y + z * z), flat - y), field, (-2.6,) * 3, (2.6,) * 3, step, .6)

    def test_contour_is_closed_and_finds_the_edge(self):
        p, tri, _ = self.ball(); self.assertEqual(edge_use(tri), (0, 0, 0))
        edge = np.hypot(p[:, 0], p[:, 2]) > 1.75; self.assertLess(np.abs(p[p[:, 1] > .5][:, 1] - .6).max(), .06)
        rim = p[(np.abs(p[:, 1] - .6) < .04) & edge]; self.assertLess(np.abs(np.hypot(rim[:, 0], rim[:, 2]) - np.sqrt(4 - .36)).min(), .03)
        self.assertAlmostEqual(signed_volume(p, tri), np.pi * (16 / 3 + 4 * .6 - .6 ** 3 / 3), delta=.35)

    def test_decimation_keeps_the_solid(self):
        p, tri, _ = self.ball(.125); q, t, used = fracture.decimate(p, tri, .02, 9)
        self.assertLess(len(t), .2 * len(tri)); self.assertEqual(edge_use(t), (0, 0, 0)); self.assertEqual(len(used), len(q))
        self.assertAlmostEqual(signed_volume(q, t) / signed_volume(p, tri), 1, delta=.03)
        self.assertLess(fracture.farthest(p, q[t]), .12)

    def test_sheets_that_touch_in_a_point_are_parted(self):
        a = np.array([[0, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0]], float); t = np.array([[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]])
        p = np.concatenate([a, -a[1:]]); two = np.concatenate([t, np.where(t > 0, t + 3, 0)[:, ::-1]])
        q, tri = fracture.part_fans(p, two); self.assertEqual(len(q), 8); self.assertEqual(edge_use(tri), (0, 0, 0))

    def test_farthest_is_exact(self):
        rng = np.random.default_rng(2); tri = rng.uniform(-20, 20, (80, 1, 3)) + rng.uniform(-5, 5, (80, 3, 3)); p = rng.uniform(-22, 22, (300, 3))
        self.assertAlmostEqual(fracture.farthest(p, tri), lod.surface_distance(p, tri).max(), places=5)

    def test_normals_split_at_edges_only(self):
        p, tri, _ = self.ball(); src, n, t = fracture.shade(p, tri); np.testing.assert_allclose(p[src][t], p[tri])
        top = np.abs(p[src][:, 1] - .6) < .01; self.assertGreater(len(src), len(p)); self.assertGreater((n[top][:, 1] > .99).sum(), 20)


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


class NormalMemory(unittest.TestCase):
    def test_exact_normals_across_face_batches(self):
        def original(p, tri, count=None):
            count = len(p) if count is None else count
            q = p.astype(np.float64)
            a, b, c = q[tri[:, 0]], q[tri[:, 1]], q[tri[:, 2]]
            fn = np.cross(b - a, c - a)
            out = np.zeros((count, 3))
            for k in range(3):
                for j in range(3):
                    out[:, k] += np.bincount(tri[:, j], fn[:, k], count)
            return unit(out)

        rng = np.random.default_rng(42)
        for size in (0, 1, 17, 65535, 65536, 65537, 131073):
            for dtype in (np.float32, np.float64):
                p = rng.standard_normal((257, 3)).astype(dtype)
                p[0] = p[1]
                for index_type in (np.int32, np.uint32, np.int64):
                    tri = rng.integers(0, 256, (size, 3), dtype=index_type)
                    for q, t, count in ((p, tri, None), (p[::-1], tri[::-1], 260),
                                        (np.asfortranarray(p), np.asfortranarray(tri), 257)):
                        with self.subTest(size=size, dtype=dtype, index_type=index_type, count=count):
                            before = (q.tobytes(), t.tobytes())
                            expected = original(q, t, count)
                            actual = vertex_normals(q, t, count)
                            self.assertEqual(actual.dtype, expected.dtype)
                            self.assertEqual(actual.shape, expected.shape)
                            self.assertEqual(actual.tobytes(), expected.tobytes())
                            self.assertEqual((q.tobytes(), t.tobytes()), before)


class DistanceMemory(unittest.TestCase):
    def test_exact_minima_across_triangle_batches(self):
        rng = np.random.default_rng(42)
        for n in (1, 17, 1023, 1024, 1025, 2049):
            for m in (0, 1, 7, 31):
                for dtype in (np.float32, np.float64):
                    p = rng.normal(size=(m, 3)).astype(dtype)
                    t = rng.normal(size=(n, 3, 3)).astype(dtype)
                    t[0, 2] = t[0, 1]
                    for a, b in ((p, t), (p[::-1], t[::-1]),
                                 (np.asfortranarray(p), np.asfortranarray(t))):
                        with self.subTest(points=m, triangles=n, dtype=dtype):
                            before = (a.tobytes(), b.tobytes())
                            expected = lod.point_triangle_distance(a, b).min(1)
                            actual = lod._nearest_triangle_distance(a, b)
                            self.assertEqual(actual.shape, expected.shape)
                            self.assertEqual(actual.dtype, expected.dtype)
                            self.assertEqual(actual.tobytes(), expected.tobytes())
                            self.assertEqual((a.tobytes(), b.tobytes()), before)

    def test_nearest_triangle_in_final_batch(self):
        triangle = np.array([[0., 0., 0.], [1., 0., 0.], [0., 0., 1.]])
        triangles = np.repeat(triangle[None], 1025, axis=0)
        triangles[:-1, :, 1] = 100.
        points = np.array([[.25, 2., .25]])
        np.testing.assert_array_equal(lod._nearest_triangle_distance(points, triangles), [2.])


if __name__ == "__main__":
    sys.exit(unittest.main())
