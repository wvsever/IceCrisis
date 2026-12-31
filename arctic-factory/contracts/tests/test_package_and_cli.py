import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from af_contracts import build, canonical
from af_contracts.errors import ContractError
from af_contracts.package import verify_package

from .support import CONTRACTS, FIXTURES, StoreCase, fixture


class Package(StoreCase):
    def setUp(self):
        super().setUp()
        self.package = self.scratch / "package"
        (self.package / "assets").mkdir(parents=True)
        (self.package / "index.html").write_text("<title>Arctic Leap</title>")
        (self.package / "assets" / "bear.png").write_bytes(b"\x89PNG game art")

    def leak(self, name, data, reason, store=None):
        path = self.package / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        with self.assertRaisesRegex(ContractError, reason):
            verify_package(self.package, store)
        path.unlink()

    def test_clean_package(self):
        self.assertEqual(verify_package(self.package, self.store), 2)

    def test_leaks(self):
        self.leak("a.json", canonical.serialize(self.terrain), "asset document")
        self.leak("a.txt", canonical.serialize(self.scene), "marker AF-")
        self.leak("r.json", (CONTRACTS / "registry.json").read_bytes(), "registry document")
        self.leak("bundle.js", b"load('AF-TERRAIN-001')", "marker AF-TERRAIN-001")
        self.leak("model.glb", b"glTF\x00\x01AF-GLACIER-001/front/lod0", "marker AF-GLACIER-001")
        self.leak("mesh.glb", b'{"_AFMASK":3}', "marker _AFMASK")
        self.leak("escaped.json", rb'{"id":"\u0041F-TERRAIN-001"}', "JSON text contains")
        self.leak("AF-TERRAIN-001/x.png", b"x", "path names")
        self.leak(self.terrain["revision"] + ".png", b"x", "path names")

    def test_models_and_engine_modules_leak_too(self):
        for kind in ("model", "engine-module", "qualification"):
            self.leak("descriptor.json", canonical.serialize(fixture(kind)), f"{kind} document")

    def test_wide_text_encodings(self):
        for encoding in ("utf-16", "utf-16-le", "utf-16-be", "utf-32-le", "utf-32-be"):
            with self.subTest(encoding):
                self.leak("notes.txt", "see AF-TERRAIN-001".encode(encoding), "marker AF-TERRAIN-001")
                self.leak("odd.bin", b"\x01" + self.terrain["revision"].encode(encoding), "marker r-")
                self.leak("escaped.json", r'{"id":"\u0041F-TERRAIN-001"}'.encode(encoding), "JSON text contains")
        self.leak("bom.json", b"\xef\xbb\xbf" + rb'{"id":"\u0041F-TERRAIN-001"}', "JSON text contains")
        self.leak("registry.json", (CONTRACTS / "registry.json").read_text().encode("utf-16"), "registry document")

    def test_archives_cannot_be_inspected(self):
        self.leak("assets.zip", b"x", "cannot be inspected")
        self.leak("innocent.png", b"PK\x03\x04", "cannot be inspected")
        self.leak("bundle.js.br", b"x", "cannot be inspected")

    def test_renamed_binary_is_found_by_hash(self):
        data = b"texture without any marker"
        output = self.scratch / "texture"
        output.mkdir()
        directory = self.directory(self.terrain)
        (directory / "data" / "map.png").write_bytes(data)
        self.leak("assets/snow.png", data, "same bytes as development file AF-TERRAIN-001", self.store)
        (self.package / "assets" / "snow.png").write_bytes(data)
        verify_package(self.package)  # the documented limit of a scan without --store

    def test_symbolic_link(self):
        (self.package / "link").symlink_to(self.store)
        with self.assertRaisesRegex(ContractError, "symbolic link"):
            verify_package(self.package)

    def test_nothing_to_verify(self):
        for name in ("empty", "missing"):
            if name == "empty":
                (self.scratch / name).mkdir()
            with self.assertRaises(ContractError):
                verify_package(self.scratch / name)
        with self.assertRaisesRegex(ContractError, "store is empty"):
            verify_package(self.package, self.scratch / "empty")


class CommandLine(StoreCase):
    def run_cli(self, *arguments):
        return subprocess.run(
            [sys.executable, "-B", "-m", "af_contracts", *map(str, arguments)],
            cwd=CONTRACTS, capture_output=True, text=True, env={**os.environ, "PYTHONIOENCODING": "utf-8"},
        )

    def assert_fails(self, result, reason):
        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn(reason, result.stderr)
        self.assertTrue(result.stderr.startswith("error: "))
        self.assertNotIn("Traceback", result.stderr)

    def test_validate(self):
        result = self.run_cli("validate", CONTRACTS / "registry.json", CONTRACTS / "catalogue.json")
        self.assertEqual((result.returncode, result.stdout.count("valid ")), (0, 2), result.stderr)
        stored = self.directory(self.terrain) / "descriptor.json"
        self.assertEqual(self.run_cli("validate", "--with-files", stored).returncode, 0)
        self.assert_fails(self.run_cli("validate", self.scratch / "none.json"), "cannot read")
        other = self.scratch / "other.json"
        for text in ('{"kind":"other"}', '{"kind":["asset"]}', "[]"):
            other.write_text(text)
            self.assert_fails(self.run_cli("validate", other), "unknown document kind")

    def test_hash(self):
        result = self.run_cli("hash", self.directory(self.terrain) / "descriptor.json")
        self.assertEqual(json.loads(result.stdout)["revision"], self.terrain["revision"])
        self.assert_fails(self.run_cli("hash", CONTRACTS / "registry.json"), "no hash identity")

    def test_resolve(self):
        registry, receipts = self.scratch / "registry.json", self.scratch / "receipts"
        registry.write_bytes(canonical.serialize(self.registry))
        receipts.mkdir()
        shutil.copy(FIXTURES / "valid" / "source-receipt.json", receipts / f"{self.source['receiptId']}.json")
        arguments = ["resolve", "AF-LANDSCAPE-001", self.scene["revision"], "--store", self.store, "--source-receipts", receipts]
        good = self.run_cli(*arguments, "--registry", registry, "--stage", "DEV", "--build", "isolated")
        self.assertEqual(good.returncode, 0, good.stderr)
        self.assertEqual(len(json.loads(good.stdout)["closure"]), 3)
        self.assert_fails(self.run_cli(*arguments, "--registry", registry, "--stage", "DEV", "--build", "release"), "PRD only")
        self.assert_fails(self.run_cli(*arguments, "--stage", "DEV", "--build", "isolated"), "not a registered revision")
        self.assertEqual(self.run_cli(*arguments, "--stage", "DEV").returncode, 2)

    def test_resolve_applies_the_committed_revocations(self):
        """A generated registry cannot hide a revocation. Runs on a copy with a changed committed registry."""
        copy = Path(tempfile.mkdtemp(dir=self.scratch)) / "contracts"
        shutil.copytree(CONTRACTS, copy, ignore=shutil.ignore_patterns("tests", "__pycache__"))
        shutil.copy(FIXTURES / "valid" / "catalogue.json", copy)
        receipts, registry = self.scratch / "receipts", self.scratch / "registry.json"
        receipts.mkdir()
        shutil.copy(FIXTURES / "valid" / "source-receipt.json", receipts / f"{self.source['receiptId']}.json")
        registry.write_bytes(canonical.serialize(self.registry))
        committed = {**self.registry, "entries": [build.registry_entry(self.material)]}
        for revoked in (False, True):
            if revoked:
                committed["revocations"] = [{"type": "revision", "assetId": "AF-MATERIAL-001", "reason": "fixture defect",
                                             "revision": self.material["revision"], "revokedOn": "2026-12-30"}]
            (copy / "registry.json").write_bytes(canonical.serialize(committed))
            result = subprocess.run([sys.executable, "-B", "-m", "af_contracts", "resolve", "AF-LANDSCAPE-001", self.scene["revision"],
                                     "--stage", "DEV", "--build", "isolated", "--store", self.store, "--registry", registry,
                                     "--source-receipts", receipts], cwd=copy, capture_output=True, text=True)
            if revoked:
                self.assert_fails(result, "revoked: fixture defect")
            else:
                self.assertEqual(result.returncode, 0, result.stderr)

    def test_verify_registry(self):
        result = self.run_cli("verify-registry")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_verify_package(self):
        package = self.scratch / "package"
        package.mkdir()
        (package / "game.js").write_text("run()")
        self.assertEqual(self.run_cli("verify-package", package).returncode, 0)
        shutil.copytree(self.directory(self.terrain), package / "terrain")
        self.assert_fails(self.run_cli("verify-package", package), "fails the stage guard")


if __name__ == "__main__":
    unittest.main()
