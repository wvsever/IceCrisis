"""Regression tests use synthetic artwork only."""
import io
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageDraw
from artwork_factory import affected_roles, run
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

    def test_end_to_end_candidate_pair_and_evidence_only_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            directory = root / "candidates" / "characters"
            directory.mkdir(parents=True)
            frames_a = ["idle", *[f"walk{i}" for i in range(6)], "tense"]
            frames_b = ["alert0", "alert1", "cheer", "jump", "swim0", "swim1", "sink", "dive"]
            manifest = {"minimum_dimensions": [160, 80], "minimum_clear_margin_px": 4,
                        "sheets": {f"characters/lead-{s}.png": {"columns": 4, "rows": 2, "frames": frames}
                                   for s, frames in (("a", frames_a), ("b", frames_b))}}
            (root / "manifest.json").write_text(json.dumps(manifest))
            for sheet in "ab":
                im = Image.new("RGBA", (160, 80))
                draw = ImageDraw.Draw(im)
                for i in range(8):
                    x, y = (i % 4) * 40, (i // 4) * 40
                    draw.rectangle((x+5, y+5, x+30, y+30), fill=(20+i*25, 30, 200 if sheet == "a" else 80, 255))
                im.save(directory / f"lead-{sheet}.png")
            subprocess.run(["git", "-C", str(root), "add", "."], check=True)
            subprocess.run(["git", "-C", str(root), "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                            "commit", "-qm", "test"], check=True)
            out = root / "evidence"
            self.assertEqual(run(root, out, {"lead"}, {"candidates/characters/lead-b.png"}, 32, 16, False), 0)
            report = json.loads((out / "report.json").read_text())
            self.assertEqual(len(report["roles"]["lead"]["previews"]), 13)
            with Image.open(out / "lead" / "complete-desktop.gif") as gif:
                self.assertEqual(gif.n_frames, 16)
            # Exercise the evidence-only and missing-sheet gates without overwriting prior evidence.
            self.assertEqual(run(root, root / "docs-only", {"lead"}, {"validation/lead/README.md"}, 32, 16, False), 1)
            (directory / "lead-b.png").unlink()
            self.assertEqual(run(root, root / "missing", {"lead"}, {"candidates/characters/lead-a.png"}, 32, 16, False), 1)

    def test_retrieve_rejects_text_pointer_and_symlink(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            (root / "pointer.png").write_text("version https://git-lfs.github.com/spec/v1")
            Image.new("RGBA", (16, 16)).save(root / "actual.png")
            try:
                (root / "alias.png").symlink_to("actual.png")
            except OSError:
                self.skipTest("This account may not create symbolic links")
            subprocess.run(["git", "-C", str(root), "add", "."], check=True)
            subprocess.run(["git", "-C", str(root), "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                            "commit", "-qm", "test"], check=True)
            commit = subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"], text=True).strip()
            old = Path.cwd()
            try:
                os.chdir(root)
                self.assertEqual(retrieve(commit, "actual.png")[0], (root / "actual.png").read_bytes())
                for path in ("pointer.png", "alias.png"):
                    with self.assertRaises(ValueError):
                        retrieve(commit, path)
            finally:
                os.chdir(old)


if __name__ == "__main__":
    unittest.main()
