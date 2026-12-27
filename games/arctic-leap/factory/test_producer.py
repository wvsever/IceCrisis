"""Producer building blocks and orchestration rules. Needs numpy, but not Blender."""
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import types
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

with mock.patch.dict(sys.modules, blender_io=types.ModuleType("blender_io")):
    import bear  # anatomy and motion need no Blender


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
        cls.bones = bear.skeleton()
        cls.targets = []

        def reach(root, target, a, b, pole):
            cls.targets.append(np.linalg.norm(target - root) / (a + b))
            return rig.two_bone(root, target, a, b, pole)
        with mock.patch.object(bear, "two_bone", reach):
            cls.clips = bear.clips(cls.bones)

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


class Flat(unittest.TestCase):
    def test_tileable_sources_have_no_seam(self):
        for image in (flat.spectrum(5, 1.8, 1, 20, size=128), flat.cells(6, 5, 128, .1)[0]):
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

    def test_ambience_loops_without_a_click(self):
        x = audio.ambience(26)
        self.assertLess(np.abs(x[0] - x[-1]).max(), np.abs(np.diff(x, axis=0)).max())


class Encoders(unittest.TestCase):
    def test_png_pixels_survive_every_filter(self):
        y, x = np.mgrid[0:48, 0:40]
        noisy = np.random.default_rng(2).integers(0, 256, (12, 40))
        plane = np.concatenate([(3 * x)[:12], (5 * y)[12:24], (4 * x + 4 * y)[24:36], noisy]).astype(np.uint8)
        used = set()
        for channels in (1, 3, 4):
            image = np.stack([np.roll(plane, k, 1) for k in range(channels)], -1)
            data, at, packed = core.png_bytes(image), 8, b""
            while at < len(data):
                size = int.from_bytes(data[at:at + 4], "big")
                packed += data[at + 8:at + 8 + size] if data[at + 4:at + 8] == b"IDAT" else b""
                at += size + 12
            raw, stride, above = zlib.decompress(packed), 40 * channels, bytes(40 * channels)
            for row in range(48):
                kind, *line = raw[row * (stride + 1):(row + 1) * (stride + 1)]
                for i in range(stride):
                    a, b, c = (line[i - channels] if i >= channels else 0), above[i], (above[i - channels] if i >= channels else 0)
                    p = a + b - c
                    paeth = min((abs(p - v), k, v) for k, v in enumerate((a, b, c)))[2]
                    line[i] = (line[i] + (0, a, b, (a + b) // 2, paeth)[kind]) % 256
                self.assertEqual(line, image[row].reshape(-1).tolist())
                above = line
                used.add(kind)
        self.assertGreater(len(used), 2)

    def test_wav_reads_back(self):
        samples = np.random.default_rng(3).uniform(-1, 1, (500, 2))
        with wave.open(io.BytesIO(core.wav_bytes(samples, 44100))) as f:
            self.assertEqual(f.getparams()[:4], (2, 2, 44100, 500))
            read = np.frombuffer(f.readframes(500), "<i2").reshape(-1, 2) / 32767
        np.testing.assert_allclose(read, samples, atol=1 / 32767)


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
