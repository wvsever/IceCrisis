"""Producer building blocks and orchestration rules. Needs numpy, but not Blender."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import zlib

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "producer"))
import audio
import core
import flat
import produce
import rig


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

    def test_weight_limit(self):
        w = rig.limit(np.random.default_rng(1).random((50, 9)))
        self.assertLessEqual((w > 0).sum(1).max(), 4)
        np.testing.assert_allclose(w.sum(1), 1)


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


class Orchestrator(unittest.TestCase):
    def test_every_manifest_asset_has_a_producer(self):
        source = (HERE / "producer" / "worker.py").read_text()
        known = set(flat.MATERIALS) | set(flat.EFFECTS)
        for asset in produce.SPECS:
            self.assertTrue(asset in known or '"%s"' % asset in source, asset)

    def test_output_inside_the_repository_is_refused(self):
        run = subprocess.run([sys.executable, str(HERE / "produce.py"), "--blender", "unused", "--out",
                              str(HERE.parent / "candidates" / "refused")], capture_output=True, text=True)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("outside the repository", run.stderr)
        self.assertFalse((HERE.parent / "candidates" / "refused").exists())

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


if __name__ == "__main__":
    unittest.main()
