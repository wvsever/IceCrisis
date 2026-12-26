import argparse
import base64
import json
import tempfile
import shutil
import subprocess
import unittest
from pathlib import Path
from chatgpt_transfer import PART, prepare, reconstruct


class TransferTests(unittest.TestCase):
    def make(self, root, size=PART+17):
        source = root / "source.png"
        data = bytes(range(256)) * (size // 256) + bytes(range(size % 256))
        source.write_bytes(data)
        package = root / "package"
        prepare(argparse.Namespace(out=package,id="test",main="a"*40,head=None,
            pr=None,branch="artwork/test",role=["rescuer"],sheet=[],
            title="Test",file=["candidates/characters/rescuer-a.png="+str(source)]))
        stage = root / "stage"
        (stage / "parts/000").mkdir(parents=True)
        m = json.loads((package / "manifest.json").read_text())
        (stage / "manifest.json").write_text(json.dumps(m))
        lines = (package / "000.b64.txt").read_text().splitlines()
        for j, _ in enumerate(m["files"][0]["parts"]):
            (stage / f"parts/000/{j:03}.bin").write_bytes(base64.b64decode("".join(lines[j*8:j*8+8]),validate=True))
        return data, stage

    @unittest.skipUnless(shutil.which("node"), "Node.js is required for Code Mode recipe tests")
    def test_connector_staging(self):
        subprocess.run([shutil.which("node"), str(Path(__file__).with_name("test_chatgpt_transfer_connector.js"))], check=True)

    def test_roundtrip(self):
        for size in (1, 3, PART, PART+17, 5*1024*1024, 25*1024*1024):
            with self.subTest(size=size), tempfile.TemporaryDirectory() as d:
                root = Path(d)
                data, stage = self.make(root,size)
                reconstruct(stage,root/"out","a"*40)
                self.assertEqual((root/"out/000.bin").read_bytes(),data)

    def test_corruption(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            _, stage = self.make(root)
            p = stage/"parts/000/000.bin"
            data = bytearray(p.read_bytes()); data[0] ^= 1; p.write_bytes(data)
            with self.assertRaises(ValueError):
                reconstruct(stage,root/"out","a"*40)

    def test_stale_and_extra(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            _, stage = self.make(root)
            with self.assertRaises(ValueError):
                reconstruct(stage,root/"out","b"*40)
            (stage/"unexpected").write_text("extra")
            with self.assertRaises(ValueError):
                reconstruct(stage,root/"out","a"*40)

    def test_missing_and_traversal(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            _, stage = self.make(root)
            (stage/"parts/000/001.bin").unlink()
            with self.assertRaises(ValueError):
                reconstruct(stage,root/"out","a"*40)
            p = stage/"manifest.json"
            m = json.loads(p.read_text()); m["files"][0]["path"]="candidates/../assets/a.png"; p.write_text(json.dumps(m))
            with self.assertRaises(ValueError):
                reconstruct(stage,root/"out","a"*40)


if __name__ == "__main__":
    unittest.main()
