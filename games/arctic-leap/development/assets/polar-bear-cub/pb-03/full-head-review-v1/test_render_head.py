"""Pure Python checks for FR2-04 diagnostic evidence guards."""
import tempfile
import unittest
from pathlib import Path
import struct
import render_head as head


class EvidenceTests(unittest.TestCase):
    def test_inventory_and_hash(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            # Header fixture only; not a rendered image or full PNG decoder.
            header = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR" + struct.pack(">II", 768, 768)
            for view in head.VIEWS:
                (folder / f"{view}-clay.png").write_bytes(header)
            records = head.inventory(folder, ("clay",))
            self.assertEqual(len(records), 4)
            self.assertEqual(records["front-clay.png"]["sha256"], head.sha(folder / "front-clay.png"))
            (folder / "front-clay.png").write_bytes(b"bad")
            with self.assertRaises(ValueError):
                head.inventory(folder, ("clay",))

    def test_missing_and_unexpected(self):
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaises(ValueError):
                head.inventory(Path(temp), ("clay",))
            (Path(temp) / "extra.png").touch()
            with self.assertRaises(ValueError):
                head.inventory(Path(temp), ("clay",))

    def test_camera_and_light_must_match(self):
        head.match_camera_light(({"front": 1}, [2]), ({"front": 1}, [2]))
        with self.assertRaises(ValueError):
            head.match_camera_light(({"front": 1}, [2]), ({"front": 2}, [2]))
        with self.assertRaises(ValueError):
            head.match_camera_light(({"front": 1}, [2]), ({"front": 1}, [3]))


if __name__ == "__main__":
    unittest.main()
