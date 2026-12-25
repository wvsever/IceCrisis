"""Regression tests use synthetic artwork only."""
import io
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageDraw
from artwork_factory import affected_roles, load_cells
from publish_artwork import scoped_files
from retrieve_artwork import retrieve
from validate import check


class FactoryTests(unittest.TestCase):
    def test_role_detection_and_document_only(self):
        roles = ["lead", "project-manager", "colleague"]
        self.assertEqual(affected_roles(["validation/role-identity.md"], roles), {"lead", "project-manager"})
        self.assertEqual(affected_roles(["validation/colleague/README.md"], roles), {"colleague"})
        self.assertEqual(affected_roles(["tools/validate.py"], roles), set())

    def test_manifest_validation_accepts_bytes_and_rejects_duplicate(self):
        spec = {"columns": 2, "rows": 1, "frames": ["idle", "walk0"]}
        manifest = {"minimum_dimensions": [80, 40], "minimum_clear_margin_px": 4}
        im = Image.new("RGBA", (80, 40))
        d = ImageDraw.Draw(im)
        d.rectangle((6, 6, 30, 30), fill="red")
        d.rectangle((46, 6, 70, 30), fill="blue")
        buf = io.BytesIO()
        im.save(buf, format="PNG")
        self.assertFalse(check(io.BytesIO(buf.getvalue()), spec, manifest)[0])
        im.paste(im.crop((0, 0, 40, 40)), (40, 0))
        buf = io.BytesIO()
        im.save(buf, format="PNG")
        self.assertTrue(any("duplicate" in e for e in check(io.BytesIO(buf.getvalue()), spec, manifest)[0]))

    def test_retrieval_rejects_mutable_ref_and_path_traversal(self):
        for commit, path in [("main", "assets/a.png"), ("a"*40, "../a.png")]:
            with self.assertRaises(ValueError):
                retrieve(commit, path)

    def test_publisher_rejects_incomplete_pair(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "a.png"
            Image.new("RGBA", (32, 32)).save(p)
            with self.assertRaises(ValueError):
                scoped_files("lead", [f"candidates/characters/lead-a.png={p}"])


if __name__ == "__main__":
    unittest.main()
