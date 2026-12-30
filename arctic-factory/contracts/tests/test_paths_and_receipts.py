import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path

from af_contracts import paths
from af_contracts.errors import ContractError
from af_contracts.receipts import load_source_receipts

from .support import FIXTURES


class Scratch(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.root = Path(scratch.name)


class Paths(Scratch):
    def test_accepted(self):
        for path in ("a", "a/b.png", "maps/tile_-1_0.png", "smørrebrød.png", ".hidden", "a..b"):
            self.assertEqual(paths.check_relative_path(path), path)

    def test_refused(self):
        for path in (None, 1, b"a", "", "a\u030a", "a\x00b", " a", "a ", "..", ".", "\ud800"):
            with self.subTest(repr(path)), self.assertRaises(ContractError):
                paths.check_relative_path(path)

    def test_list_files_needs_a_real_directory(self):
        (self.root / "file").write_text("x")
        (self.root / "real").mkdir()
        (self.root / "link").symlink_to(self.root / "real")
        for name, reason in (("file", "not a directory"), ("none", "not a directory"), ("link", "symbolic link")):
            with self.subTest(name), self.assertRaisesRegex(ContractError, reason):
                paths.list_files(self.root / name)

    def test_read_regular_file(self):
        (self.root / "real").mkdir()
        (self.root / "real" / "f").write_bytes(b"x")
        (self.root / "link").symlink_to("real")
        os.mkfifo(self.root / "pipe")
        self.assertEqual(paths.read_regular_file(self.root, "real/f"), b"x")
        for name, reason in (
            ("link/f", "symbolic link"), ("pipe", "not a regular file"), ("none", "missing"),
            ("real", "cannot read|not a regular file"), ("real/f/x", "cannot read"), ("../x", "segment"),
        ):
            with self.subTest(name), self.assertRaisesRegex(ContractError, reason):
                paths.read_regular_file(self.root, name)


class SourceReceiptDirectory(Scratch):
    def test_names_and_content(self):
        source = FIXTURES / "valid" / "source-receipt.json"
        good = self.root / "SRC-FIXTURE-001.json"
        shutil.copy(source, good)
        self.assertEqual(list(load_source_receipts(self.root)), ["SRC-FIXTURE-001"])
        shutil.copy(source, self.root / "SRC-OTHER.json")
        with self.assertRaisesRegex(ContractError, "SRC-OTHER.json: file name does not match"):
            load_source_receipts(self.root)
        (self.root / "SRC-OTHER.json").write_text(json.dumps({"kind": "source-receipt"}))
        with self.assertRaisesRegex(ContractError, "SRC-OTHER.json: .*unknown version"):
            load_source_receipts(self.root)


if __name__ == "__main__":
    unittest.main()
