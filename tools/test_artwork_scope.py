"""Regression coverage for every canonical artwork category and publication scopes."""
import io
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageDraw
from artwork_factory import run
from artwork_scope import changed_sheet_scope, moved_away, publication_scope, allowed_publication_path
from publish_artwork import scoped_files

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = json.loads((ROOT / "manifest.json").read_text())


class ScopeTests(unittest.TestCase):
    def test_environment_ui_final_and_unknown_changes(self):
        paths = {"candidates/environment/floes-tall.png", "assets/ui/achievement-badges.png",
                 "assets/characters/lead-a.png", "candidates/characters/unknown.png",
                 "candidates/characters/lead-a.txt", "references/pack-2.3/characters/idle-characters.png"}
        targets, errors = changed_sheet_scope(MANIFEST, paths)
        self.assertEqual(targets, {"candidates/environment/floes-tall.png", "assets/ui/achievement-badges.png",
                                   "assets/characters/lead-a.png", "assets/characters/lead-b.png"})
        self.assertEqual(len(errors), 3)

    def test_only_a_whole_unchanged_pair_counts_as_moved(self):
        lead = {"assets/characters/lead-a.png": "1", "assets/characters/lead-b.png": "2"}
        manager = {"assets/characters/project-manager-a.png": "1", "assets/characters/project-manager-b.png": "2"}
        self.assertEqual(moved_away(lead, manager), set(lead))
        self.assertEqual(moved_away(lead, {}), set())
        self.assertEqual(moved_away(lead, {**manager, "assets/characters/project-manager-b.png": "3"}), set())
        self.assertEqual(moved_away(lead, {**manager, "assets/characters/lead-b.png": "2"}), set())

    def test_environment_evidence_only(self):
        targets, errors = changed_sheet_scope(MANIFEST, {"validation/mobile-ice/report.json"})
        self.assertEqual(targets, {"candidates/environment/floes-tall.png", "candidates/environment/berg-tall.png"})
        self.assertIn("Evidence-only", errors[0])

    def test_multirole_scope_and_path_traversal(self):
        req, prefixes, exact = publication_scope(MANIFEST, ["lead", "project-manager"], ["environment/berg-tall.png"])
        self.assertEqual(len(req), 5)
        for path in ("validation/role-identity.md", "validation/role-identity/generated/a.gif", "validation/mobile-ice/report.json"):
            self.assertTrue(allowed_publication_path(path, req, prefixes, exact))
        for path in ("assets/characters/lead-a.png", "validation/role-identity/../auditor/a.png",
                     "validation/role-identity/x.py", "candidates/environment/floes-wide.png"):
            self.assertFalse(allowed_publication_path(path, req, prefixes, exact))

    def test_environment_and_ui_real_decode_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            spec = {"columns": 2, "rows": 2, "frames": ["melting", "cracked", "critical", None]}
            badge = {"columns": 2, "rows": 1, "frames": ["one", "two"]}
            manifest = {"minimum_dimensions": [80, 40], "minimum_clear_margin_px": 4,
                        "sheets": {"environment/berg-tall.png": spec, "ui/achievement-badges.png": badge}}
            (root / "manifest.json").write_text(json.dumps(manifest))
            targets = {"candidates/environment/berg-tall.png", "candidates/ui/achievement-badges.png"}
            for path in targets:
                dest = root / path
                dest.parent.mkdir(parents=True, exist_ok=True)
                im = Image.new("RGBA", (80, 80))
                draw = ImageDraw.Draw(im)
                for i in range(3 if "berg" in path else 2):
                    x, y = (i % 2)*40, (i // 2)*40
                    draw.rectangle((x+5, y+5, x+30, y+30), fill=(20+i*50, 30, 200, 255))
                im.save(dest)
            subprocess.run(["git", "-C", str(root), "add", "."], check=True)
            subprocess.run(["git", "-C", str(root), "-c", "user.name=Test", "-c", "user.email=test@example.invalid",
                            "commit", "-qm", "test"], check=True)
            out = root / "evidence"
            self.assertEqual(run(root, out, set(), targets, 32, 16, False), 0)
            report = json.loads((out / "report.json").read_text())
            self.assertEqual(set(report["sheets"]), targets)
            self.assertEqual(len(report["sheets"]["candidates/environment/berg-tall.png"]["previews"]), 10)
            self.assertEqual(len(report["sheets"]["candidates/ui/achievement-badges.png"]["previews"]), 8)
            # Corrupt the unused cell; the gate must fail instead of returning inventory-only success.
            path = root / "candidates/environment/berg-tall.png"
            with Image.open(path) as im:
                im = im.copy()
            im.putpixel((50, 50), (255, 0, 0, 255))
            im.save(path)
            self.assertEqual(run(root, root / "corrupt", set(), targets, 32, 16, False), 1)
            with self.assertRaises(ValueError):
                scoped_files([], [f"candidates/environment/berg-tall.png={path}"], ["environment/berg-tall.png"], manifest)
