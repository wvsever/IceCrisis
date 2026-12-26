"""Small drawn sprites: each defect is found, a clean sprite gives nothing."""
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock
from PIL import Image, ImageDraw
from artwork_findings import annotation, look_at_cell, look_at_pair, markdown, misfiled, publish


def bear(height=160, width=60, alpha=255):
    im = Image.new("RGBA", (200, 200))
    ImageDraw.Draw(im).ellipse((100 - width // 2, 190 - height, 100 + width // 2, 190), fill=(90, 90, 90, alpha))
    return im


def kinds(cell, ice=False):
    return [kind for kind, _, _ in look_at_cell(cell, ice)]


class FindingTests(unittest.TestCase):
    def test_clean_sprite_and_empty_cell(self):
        self.assertEqual(kinds(bear()), [])
        self.assertEqual(kinds(bear(), ice=True), [])
        self.assertEqual(kinds(Image.new("RGBA", (50, 50))), [])

    def test_see_through_patch(self):
        im = bear()
        ImageDraw.Draw(im).rectangle((140, 180, 170, 190), fill=(120, 120, 120, 90))
        self.assertEqual(kinds(im), ["patch"])

    def test_wide_rim(self):
        im = Image.new("RGBA", (200, 200))
        d = ImageDraw.Draw(im)
        d.ellipse((60, 20, 140, 190), fill=(200, 200, 200, 90))
        d.ellipse((63, 23, 137, 187), fill=(90, 90, 90, 255))
        self.assertIn("rim", kinds(im))

    def test_torn_edge_only_counts_for_ice(self):
        im = bear(width=100)
        d = ImageDraw.Draw(im)
        for y in range(30, 190, 4):
            d.line((20, y, 100, y), fill=(200, 230, 255, 255))
        self.assertIn("torn-edge", kinds(im, ice=True))
        self.assertNotIn("torn-edge", kinds(im))

    def test_pair_scale(self):
        good = {"idle": bear(), "alert0": bear(150), "swim0": bear(100, 60), "swim1": bear(100, 60)}
        self.assertEqual(look_at_pair("lead", good), [])
        bad = {**good, "alert0": bear(120), "swim1": bear(50, 40)}
        self.assertEqual([w["kind"] for w in look_at_pair("lead", bad)], ["shorter-bear", "small-swimmer"])
        self.assertEqual(look_at_pair("lead", {"alert0": bear()}), [])

    def test_same_picture_under_two_roles(self):
        def at(*shas):
            return {folder: {"git_blob_sha": s} for folder, s in zip(("assets", "candidates"), shas)}
        self.assertEqual(misfiled({"characters/lead-a.png": at("1", "1"), "characters/cub-a.png": at("2")}), [])
        self.assertEqual(len(misfiled({"characters/lead-a.png": at("1"), "characters/project-manager-a.png": at("2", "1")})), 1)

    def test_job_page_and_annotations(self):
        report = {"commit": "a" * 40, "errors": ["broken 100%\nsheet"],
                  "coverage": {"character_roles": ["lead"], "other_sheets": []},
                  "warnings": [{"sheet": "characters/lead-a.png", "frame": "idle", "message": "patch"}]}
        self.assertIn("| `characters/lead-a.png` | idle | patch |", markdown(report))
        self.assertEqual(annotation("error", "t", report["errors"][0]), "::error title=t::broken 100%25%0Asheet")
        with tempfile.TemporaryDirectory() as tmp:
            page = Path(tmp) / "page.md"
            with mock.patch.dict(os.environ, {"GITHUB_STEP_SUMMARY": str(page), "GITHUB_ACTIONS": "false"}):
                publish(report)
            self.assertIn("problems found", page.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
