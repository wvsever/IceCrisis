"""Producer building blocks and orchestration rules. Needs numpy, but not Blender."""
import io
import json
from pathlib import Path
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
import audio
import core
import flat
import produce
import rig
try:
    import bpy  # noqa: F401
except ImportError:  # the shapes, motion and encoder below are plain numpy
    sys.modules.update(bpy=mock.MagicMock(), mathutils=mock.MagicMock())
import bear_motion
import bear_rig
import blender_io
import fish
import ice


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

    def test_loops_close_and_documented_transitions_meet(self):
        loops = ("idle", "walk", "run", "airborne", "swim")
        chains = (("idle", "crouch", "launch", "airborne", "catch", "airborne", "land", "idle"), ("swim", "climb", "idle"))
        for a, b in [(c, c) for c in loops] + [pair for c in chains for pair in zip(c, c[1:])]:
            end, start = self.clips[a][-1], self.clips[b][0]
            for bone in self.bones:
                np.testing.assert_allclose(end.rot[bone], start.rot[bone], atol=1e-9, err_msg=f"{a} -> {b}: {bone}")
                np.testing.assert_allclose(end.pos[bone], start.pos[bone], atol=1e-9, err_msg=f"{a} -> {b}: {bone}")

    def test_planted_paws_move_back_at_the_documented_speed(self):
        for clip, speed in (("walk", .39), ("run", 1.85)):
            for tip in ("fingers.L", "fingers.R", "toes.L", "toes.R"):
                p = np.array([pose.pos[tip] for pose in self.clips[clip]])
                down = p[:, 1] < self.bones[tip][0][1] + 1e-6
                planted = down[:-1] & down[1:]
                self.assertGreaterEqual(planted.sum(), 3, (clip, tip))
                np.testing.assert_allclose(np.diff(p[:, 2])[planted] * 24, -speed, atol=.01, err_msg=f"{clip} {tip}")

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
                              str(HERE.parent / "candidates" / "refused")], capture_output=True, text=True)
        self.assertNotEqual(run.returncode, 0)
        self.assertIn("outside the repository", run.stderr)
        self.assertFalse((HERE.parent / "candidates" / "refused").exists())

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


if __name__ == "__main__":
    unittest.main()
