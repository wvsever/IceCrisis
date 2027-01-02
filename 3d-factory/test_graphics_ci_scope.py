"""The graphics workflows start for every change of factory code, and for nothing quiet.

Unknown files are included by the broad positive pattern.
"""
from pathlib import Path
import re
import unittest

from factory_paths import FACTORY_PATH, ROOT

PREFIX = FACTORY_PATH + "/"
WORKFLOWS = ["arctic-leap-producer","arctic-leap-source-verification","arctic-leap-scene-preview","arctic-leap-visual"]
SHARED = ["tools/blender_archive.py","tools/publish_artwork.py","tools/transfer_binary.py","tools/artwork_scope.py"]
SETUP = ".github/actions/setup-blender/"
# Documents and the manifests of saved masters live beside the code and start nothing.
QUIET = [PREFIX + "**/*.md", PREFIX + "development/**"]


def patterns(workflow):
    text = (ROOT / ".github/workflows" / (workflow + ".yml")).read_text()
    block = text.split("  pull_request:\n", 1)[1].split("\n  workflow_dispatch:", 1)[0]
    return re.findall(r"^      - '([^']+)'$", block, re.M)


def selects(pats, paths):
    # The policy uses only exact paths, terminal /** patterns and all Markdown below a folder.
    for path in paths:
        included = False
        for pattern in pats:
            excluded = pattern.startswith("!")
            p = pattern.removeprefix("!")
            if (path == p or (p.endswith("/**") and path.startswith(p[:-2]))
                    or (p.endswith("/**/*.md") and path.startswith(p[:-7]) and path.endswith(".md"))):
                included = not excluded
        if included:
            return True
    return False


class ScopeTests(unittest.TestCase):
    def test_exact_filters_and_unknown_default(self):
        for workflow in WORKFLOWS:
            with self.subTest(workflow=workflow):
                pats = patterns(workflow)
                expected = {PREFIX + "**", ".github/workflows/" + workflow + ".yml", *SHARED,
                            *("!" + p for p in QUIET)}
                # Source verification unpacks Blender itself, next to its other setup.
                if workflow != "arctic-leap-source-verification":
                    expected.add(SETUP + "**")
                    self.assertTrue(selects(pats, [SETUP + "action.yml"]))
                if workflow == "arctic-leap-visual":
                    expected.add("games/arctic-leap/candidates/**")
                self.assertEqual(set(pats), expected)
                self.assertEqual(len(pats), len(expected))
                for p in ("README.md", "docs/extraction-plan.md", "development/assets/iceberg/r/manifest.json"):
                    self.assertFalse(selects(pats, [PREFIX + p]), p)
                    self.assertTrue(selects(pats, [PREFIX + p, PREFIX + "producer/bear.py"]), p)
                for p in ("validate.cjs", "manifest.json", "candidate.schema.json", "nonmodel.schema.json",
                          "runtime_preview.py", "candidates.py", "synthetic_candidates.py", "unclassified_new_module.py", "producer/bear.py",
                          "source_verify_worker.py", "scene_render.py", "visual_render.py"):
                    self.assertTrue(selects(pats, [PREFIX + p]), p)
                for p in SHARED + [".github/workflows/" + workflow + ".yml"]:
                    self.assertTrue(selects(pats, [p]), p)
                if workflow == "arctic-leap-visual":
                    self.assertTrue(selects(pats, ["games/arctic-leap/candidates/model/bear/r/model.glb"]))


if __name__ == "__main__":
    unittest.main()
