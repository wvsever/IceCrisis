"""Regression guard for exact operational-only graphics workflow exclusions.

This is a static import-boundary guard, not a proof of arbitrary Python/JS
runtime dependencies. Shared publication and fixture paths deliberately remain
in scope. Unknown files are included by the broad positive pattern.
"""
import ast
from pathlib import Path
import re
import unittest

from factory_paths import FACTORY as HERE, FACTORY_PATH, ROOT

PREFIX = FACTORY_PATH + "/"
WORKFLOWS = ["arctic-leap-producer","arctic-leap-source-verification","arctic-leap-scene-preview","arctic-leap-visual"]
OPERATIONS = {
    "acceptance_evidence.py",
    "acceptance_revocation.py",
    "acceptance_set.py",
    "authority.py",
    "authority_audit.py",
    "authority_client.py",
    "authority_remote.py",
    "authority_service.py",
    "authority_witness.py",
    "claims.py",
    "historical_impact.py",
    "orphan_ref_inventory.py",
    "projection_recovery.py",
    "readiness.py",
    "recovery_journal.py",
    "restoration_candidate.py",
    "revocation_witness.py",
    "successor_revalidation.py",
    "test_acceptance_evidence.py",
    "test_acceptance_revocation.py",
    "test_acceptance_set.py",
    "test_authority.py",
    "test_authority_service.py",
    "test_claims.py",
    "test_orphan_ref_inventory.py",
    "test_projection_recovery.py",
    "test_publish_candidate.py",
    "test_readiness.py",
    "test_revocation_witness.py",
    "test_verify_acceptance.py",
}
SHARED = ["tools/blender_archive.py","tools/publish_artwork.py","tools/transfer_binary.py","tools/artwork_scope.py"]
SETUP = ".github/actions/setup-blender/"
# Documents and the manifests of saved masters live beside the code and start nothing.
QUIET = [PREFIX + "**/*.md", PREFIX + "development/**"]
# Explicit subprocess entry points plus the scripts/tests named by CI.
GRAPHICS_ROOTS = {
    "produce", "produce_review", "producer_ci_review", "test_producer", "test_producer_ci_review",
    "worker", "source_verify", "source_verify_worker", "source_verify_defect",
    "rigged_lifecycle", "rigged_blender_fixture", "scene_preview", "scene_render",
    "visual_qa", "visual_render", "blender_archive",
    "test_contact_metrics", "test_crossing_metrics", "test_joint_metrics",
    "test_scene_sequence", "test_scene_effects",
}
# The shared fixture adapter is imported for LocalGitAPI/fixture only; its
# operational unittest class is executed by structural/publication CI instead.
# publish_candidate calls verify_acceptance.strict_json, not its CLI/acceptance API.
NON_GRAPHICS_BODIES = {
    "test_integrated_lifecycle": {"LifecycleTests"},
    "verify_acceptance": {"verify", "main"},
}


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


def imports(path):
    tree = ast.parse(path.read_text(), filename=str(path))
    ignored = NON_GRAPHICS_BODIES.get(path.stem, set())
    nodes = [node for node in tree.body
             if not (isinstance(node, (ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef))
                     and node.name in ignored)]
    for node in nodes:
        for item in ast.walk(node):
            if isinstance(item, ast.Import):
                yield from (alias.name.split(".")[0] for alias in item.names)
            elif isinstance(item, ast.ImportFrom) and item.module:
                yield item.module.split(".")[0]


class ScopeTests(unittest.TestCase):
    def test_exact_filters_and_unknown_default(self):
        for workflow in WORKFLOWS:
            with self.subTest(workflow=workflow):
                pats = patterns(workflow)
                expected = {PREFIX + "**", ".github/workflows/" + workflow + ".yml", *SHARED,
                            *("!" + PREFIX + p for p in OPERATIONS), *("!" + p for p in QUIET)}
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
                for p in OPERATIONS:
                    self.assertFalse(selects(pats, [PREFIX + p]))
                    self.assertTrue(selects(pats, [PREFIX + p, PREFIX + "producer/bear.py"]))
                for p in ("validate.cjs", "manifest.json", "candidate.schema.json", "nonmodel.schema.json",
                          "runtime_preview.py", "publish_candidate.py", "verify_acceptance.py",
                          "test_integrated_lifecycle.py", "unclassified_new_module.py", "producer/bear.py",
                          "source_verify_worker.py", "scene_render.py", "visual_render.py"):
                    self.assertTrue(selects(pats, [PREFIX + p]), p)
                for p in SHARED + [".github/workflows/" + workflow + ".yml"]:
                    self.assertTrue(selects(pats, [p]), p)
                if workflow == "arctic-leap-visual":
                    self.assertTrue(selects(pats, ["games/arctic-leap/candidates/model/bear/r/model.glb"]))

    def test_static_graphics_import_boundary(self):
        local = {p.stem: p for p in HERE.rglob("*.py")}
        local.update({Path(p).stem: ROOT / p for p in SHARED})
        excluded = {Path(p).stem for p in OPERATIONS}
        self.assertTrue(GRAPHICS_ROOTS <= set(local))
        self.assertTrue(excluded <= set(local))
        pending = list(GRAPHICS_ROOTS)
        visited = set()
        while pending:
            name = pending.pop()
            if name in visited:
                continue
            visited.add(name)
            self.assertNotIn(name, excluded, "Graphics dependency excluded from CI: " + name)
            pending.extend(dep for dep in imports(local[name]) if dep in local and dep not in visited)


if __name__ == "__main__":
    unittest.main()
