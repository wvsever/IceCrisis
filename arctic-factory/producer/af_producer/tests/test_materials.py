"""Tests for the material maps. Pillow is optional and only checks PNG files."""
import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

from af_producer import materials as mat
from af_producer.materials_data import SNOW_SLOPES
from af_producer.materials_noise import cellular, gradient, hash_grid
from af_producer.materials_recipes import _bubble_visibility, _veils
from af_producer import materials_scans
from af_producer.materials_png import decode_png, encode_png

try:
    from PIL import Image
except ImportError:
    Image = None

SIZE = 128
MAPS = {name: mat.build_material(name, SIZE, 7) for name in mat.MATERIAL_NAMES}


def linear(maps):
    return mat.srgb_to_linear(maps.base_color / 255.0)


def unpack(normal):
    return normal / 255.0 * 2 - 1


class Synthesis(unittest.TestCase):
    def test_same_seed_same_pixels_and_other_seed_differs(self):
        for name, first in MAPS.items():
            again = mat.build_material(name, SIZE, 7)
            other = mat.build_material(name, SIZE, 8)
            for field in ("base_color", "normal", "orm", "height"):
                with self.subTest(name=name, field=field):
                    self.assertTrue(np.array_equal(getattr(first, field), getattr(again, field)))
                    self.assertFalse(np.array_equal(getattr(first, field), getattr(other, field)))

    def test_hash_is_pinned(self):
        values = (hash_grid(3, 2, 1, 2) * (1 << 24)).astype(int).tolist()
        self.assertEqual(values, HASH_PIN)

    def test_wrap_edge_is_not_rougher_than_the_interior(self):
        for name, maps in MAPS.items():
            for field in ("base_color", "normal", "orm", "height"):
                data = getattr(maps, field).astype(np.float64)
                for axis in (0, 1):
                    steps = np.abs(np.roll(data, -1, axis) - data)
                    per_line = steps.reshape(steps.shape[0], steps.shape[1], -1).mean((1 - axis, 2))
                    with self.subTest(name=name, field=field, axis=axis):
                        self.assertLessEqual(per_line[-1], per_line[:-1].max())

    def test_noise_has_period_one(self):
        rng = np.random.default_rng(0)
        u, v = rng.integers(0, 1 << 20, (2, 40, 40)) / (1 << 20)
        for du, dv in ((1, 0), (0, 1), (-3, 2)):
            np.testing.assert_array_equal(gradient(u, v, 5, 9, 1, 2), gradient(u + du, v + dv, 5, 9, 1, 2))
            a, b = cellular(u, v, 5, 9, 1, 2), cellular(u + du, v + dv, 5, 9, 1, 2)
            np.testing.assert_array_equal(a[0], b[0])
            np.testing.assert_array_equal(a[2], b[2])

    def test_normals_are_unit_length_and_face_out(self):
        for name, maps in MAPS.items():
            n = unpack(maps.normal)
            with self.subTest(name=name):
                self.assertLess(np.abs(np.linalg.norm(n, axis=-1) - 1).max(), 0.01)
                self.assertGreater(n[..., 2].min(), 0)

    def test_normal_handedness(self):
        # Height rising to the right tilts the normal left; height rising
        # towards the top of the image tilts it down (-Y), as in OpenGL.
        x = np.sin(2 * np.pi * np.arange(16) / 16)
        n = mat.normal_from_height(np.tile(x, (16, 1)), 1.0)
        self.assertLess(n[0, 0, 0], 0)
        self.assertAlmostEqual(n[0, 0, 1], 0)
        n = mat.normal_from_height(np.tile(x[::-1, None], (1, 16)), 1.0)
        self.assertLess(n[15, 0, 1], 0)

    def test_normal_matches_height_map_at_physical_scale(self):
        for name, maps in MAPS.items():
            metres = maps.height / 65535.0 * maps.height_metres
            expected = mat.normal_from_height(metres, maps.tile_metres / SIZE)
            with self.subTest(name=name):
                self.assertLess(np.abs(unpack(maps.normal) - expected).max(), 0.01)

    def test_albedo_and_roughness_stay_in_range(self):
        for name, maps in MAPS.items():
            spec = mat.MATERIALS[name]
            lo, hi = spec["albedoRange"]["linear"]
            r_lo, r_hi = spec["roughnessRange"]["perceptual"]
            albedo, rough = linear(maps), maps.orm[..., 1] / 255.0
            with self.subTest(name=name):
                self.assertGreaterEqual(albedo.min(), lo - 0.005)
                self.assertLessEqual(albedo.max(), hi + 0.005)
                self.assertGreaterEqual(rough.min(), r_lo - 0.003)
                self.assertLessEqual(rough.max(), r_hi + 0.003)
                self.assertGreater(rough.std(), 0.01)
                self.assertEqual(maps.orm[..., 2].max(), 0)
                self.assertGreater(maps.orm[..., 0].min(), 60)

    def test_materials_are_distinct_and_ordered(self):
        luma = {n: linear(m).mean() for n, m in MAPS.items()}
        self.assertLess(luma["af-rock"], 0.25)
        self.assertGreater(luma["af-snow"], 0.85)
        self.assertGreater(luma["af-sea-ice"], luma["af-glacial-ice"])
        self.assertGreater(luma["af-snow"], luma["af-sea-ice"] + 0.15)
        ice = linear(MAPS["af-glacial-ice"]).mean((0, 1))
        sea = linear(MAPS["af-sea-ice"]).mean((0, 1))
        self.assertGreater(ice[2] / ice[0], sea[2] / sea[0])
        self.assertLess(ice[2] / ice[0], 1.6, "glacial ice must not be uniformly blue")
        rough = {n: m.orm[..., 1].mean() / 255 for n, m in MAPS.items()}
        self.assertGreater(rough["af-rock"], rough["af-sea-ice"] + 0.15)
        self.assertGreater(rough["af-sea-ice"], rough["af-glacial-ice"])

    def test_srgb_round_trip(self):
        x = np.linspace(0, 1, 101)
        np.testing.assert_allclose(mat.srgb_to_linear(mat.linear_to_srgb(x)), x, atol=1e-6)

    def test_bad_arguments_are_rejected(self):
        for args in (("af-lava", 128, 1), ("af-rock", 100, 1), ("af-rock", 128, -1), ("af-rock", 128, True), ("af-rock", 128, 1.5)):
            with self.subTest(args=args), self.assertRaises(ValueError):
                mat.build_material(*args)


class SeaIceFractures(unittest.TestCase):
    def test_internal_veils_follow_fracture_continuity(self):
        c = (np.arange(64) + .5) / 64
        u, v = np.meshgrid(c, c)
        args = (u + v, v, 8, 7, 10, .024, .55)
        absent = _veils(*args, np.zeros_like(u))
        full = _veils(*args, np.ones_like(u))
        partial = _veils(*args, np.full_like(u, .125))
        self.assertTrue(np.all(absent == 0))
        self.assertGreater(float(full.max()), 0)
        np.testing.assert_allclose(partial, .5 * full)
        shifted = _veils(u + v + 1, v, 8, 7, 10, .024, .55, np.ones_like(u))
        np.testing.assert_allclose(shifted, full, atol=1e-5, rtol=1e-5)

    def test_bubbles_show_in_clear_ice_and_refrozen_margins(self):
        clear = _bubble_visibility(1., 0., 0., 0.)
        rim = _bubble_visibility(0., 0., 1., 0.)
        hidden = _bubble_visibility(1., 0., 0., 1.)
        self.assertEqual(clear, 1.)
        self.assertEqual(rim, .75)
        self.assertEqual(_bubble_visibility(0., 0., 0., 0.), 0.)
        self.assertLess(hidden, rim)
        rng = np.random.default_rng(42)
        response = _bubble_visibility(*rng.random((4, 1024)))
        self.assertTrue(np.all((response >= 0) & (response <= 1)))


class Scans(unittest.TestCase):
    def test_every_scan_has_its_bytes_and_a_receipt(self):
        receipts = materials_scans.FOLDER.parent / "receipts"
        for name, spec in materials_scans.SCANS.items():
            text = (receipts / f"{spec['receipt']}.json").read_text("utf-8")
            self.assertEqual(json.loads(text)["licence"]["name"], "CC0")
            colour, height = materials_scans.scan(name, 64)
            self.assertEqual((colour.shape, height.shape), ((64, 64, 3), (64, 64)))
            self.assertAlmostEqual(float(height.mean()), 0, places=4)
            for digest in spec["sha256"].values():
                self.assertIn(digest, text)

    def test_resampling_keeps_the_mean_and_the_period(self):
        x = np.random.default_rng(1).random((16, 16, 1))
        for size in (4, 16, 64):
            y = materials_scans._resample(x, size)
            self.assertEqual(y.shape, (size, size, 1))
            self.assertAlmostEqual(y.mean(), x.mean())
        np.testing.assert_allclose(materials_scans._resample(np.roll(x, 1, 0), 64), np.roll(materials_scans._resample(x, 64), 4, 0))

    def test_snow_is_as_steep_as_scanned_snow(self):
        """Long streaks at half a metre were the fault of the first snow: steep across the wind, and the same in every tile."""
        maps = mat.build_material("af-snow", 512, 1)
        n = unpack(maps.normal)
        f = np.fft.fftfreq(512, maps.tile_metres / 512)
        wave = 1 / np.maximum(np.hypot(*np.meshgrid(f, f)), 1e-9)
        along, across = (np.abs(np.fft.fft2(n[..., k] / n[..., 2]) / 512 ** 2) ** 2 for k in (0, 1))
        for metres in (0.5, 0.25, 0.125):
            band = (wave <= metres) & (wave > metres / 2)
            low, high = sorted(scan[metres] for scan in SNOW_SLOPES.values())
            a, b = np.sqrt(along[band].sum()), np.sqrt(across[band].sum())
            with self.subTest(metres=metres):
                self.assertTrue(0.8 * low < a < 1.25 * high, a)
                self.assertLess(b / a, 1.4)


class Png(unittest.TestCase):
    def test_decoder_reads_back_and_refuses_damage(self):
        for name, maps in MAPS.items():
            for pixels in (maps.base_color, maps.height):
                self.assertTrue(np.array_equal(decode_png(encode_png(pixels)), pixels))
        data = bytearray(encode_png(MAPS["af-snow"].height))
        data[len(data) // 2] ^= 1
        for bad in (bytes(data), b"GIF89a", b""):
            with self.assertRaises(ValueError):
                decode_png(bad)

    def test_wrong_shapes_are_rejected(self):
        for bad in (np.zeros((4, 4), np.uint8), np.zeros((4, 4, 3), np.float32), np.zeros((4, 4, 4), np.uint8), np.zeros((0, 4), np.uint16)):
            with self.assertRaises(ValueError):
                encode_png(bad)

    @unittest.skipIf(Image is None, "Pillow not installed")
    def test_pillow_reads_back_the_same_pixels(self):
        for name, maps in MAPS.items():
            for field in ("base_color", "normal", "orm", "height"):
                data = encode_png(getattr(maps, field), srgb=field == "base_color")
                with self.subTest(name=name, field=field), Image.open(io.BytesIO(data)) as image:
                    image.verify()
                    pixels = np.asarray(Image.open(io.BytesIO(data)))
                    self.assertTrue(np.array_equal(pixels, getattr(maps, field)))
                    self.assertEqual("srgb" in image.info, field == "base_color")


class Library(unittest.TestCase):
    def test_manifest_matches_files_and_is_reproducible(self):
        import hashlib

        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            manifest = mat.write_library(a, "fixture", 3)
            mat.write_library(b, "fixture", 3, threads=1)
            files = sorted(p.relative_to(a) for p in Path(a).rglob("*") if p.is_file())
            self.assertEqual(len(files), 17)
            for path in files:
                self.assertEqual((Path(a) / path).read_bytes(), (Path(b) / path).read_bytes(), path)
            raw = (Path(a) / "materials.json").read_bytes()
            self.assertEqual(json.loads(raw), manifest)
            self.assertNotIn(b".0,", raw)
            self.assertEqual([m["name"] for m in manifest["materials"]], sorted(mat.MATERIALS))
            for item in manifest["materials"]:
                self.assertAlmostEqual(item["texelsPerMetre"], item["resolution"] / item["tileMetres"], places=5)
                self.assertEqual(set(item["maps"]), {"baseColor", "normal", "orm", "height"})
                self.assertGreater(item["maps"]["height"]["heightMetres"], 0)
                self.assertLessEqual(set(item["scalars"]), set(manifest["scalarDocs"]))
                self.assertIn(item["name"], manifest["macroVariation"]["materials"])
                for entry in item["maps"].values():
                    data = (Path(a) / entry["path"]).read_bytes()
                    self.assertEqual(entry["sha256"], hashlib.sha256(data).hexdigest())
                    self.assertEqual(entry["bytes"], len(data))

    def test_ranges_carry_a_source_or_say_estimate(self):
        for name, spec in mat.MATERIALS.items():
            for key in ("albedoRange", "roughnessRange"):
                with self.subTest(name=name, key=key):
                    self.assertTrue(spec[key]["references"] or "estimate" in spec[key]["basis"])

    def test_cli(self):
        with tempfile.TemporaryDirectory() as out, contextlib.redirect_stdout(io.StringIO()) as text:
            self.assertEqual(mat.main(["--profile", "fixture", "--seed", "1", "--out", out]), 0)
            self.assertIn("measured", text.getvalue())
        for argv in (["--profile", "huge", "--out", "x"], ["--seed", "-1", "--out", "x"], []):
            with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                mat.main(argv)
        with self.assertRaises(ValueError):
            mat.write_library("unused", "huge")


HASH_PIN = [[3874744, 6865754, 4383749], [9143106, 1290398, 1152296]]

if __name__ == "__main__":
    unittest.main()
