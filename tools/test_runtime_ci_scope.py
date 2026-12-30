"""Exercise the actual Git history boundary used by artwork CI routing."""
from pathlib import Path
import subprocess
import tempfile
import unittest

from runtime_ci_scope import route


class RuntimeScopeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.git("init", "-b", "main")
        self.git("config", "user.name", "Synthetic QA")
        self.git("config", "user.email", "qa@example.invalid")
        self.put("games/arctic-leap/game/index.ts", "original")
        self.put("assets/character.png", "artwork")
        self.base = self.commit("baseline")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root,
                                       stderr=subprocess.PIPE, timeout=15).decode().strip()

    def put(self, path, value):
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(value)

    def commit(self, msg):
        self.git("add", "-A")
        self.git("commit", "-m", msg)
        return self.git("rev-parse", "HEAD")

    def test_only_game_changes_may_omit_browser(self):
        self.put("games/arctic-leap/game/index.ts", "changed")
        head = self.commit("game only")
        report = route(self.root, head, head, self.base, "pull_request")
        self.assertFalse(report["runBrowser"])
        self.assertEqual(report["browserEvidence"], "not-run-unaffected")
        self.assertTrue(report["scope"]["prChangedPaths"])

    def test_mixed_and_unknown_paths_require_browser(self):
        for path in ("assets/character.png", "tools/runtime_browser_test.py",
                     ".github/workflows/runtime-review.yml", "unknown.txt"):
            with self.subTest(path=path):
                self.git("reset", "--hard", self.base)
                self.put("games/arctic-leap/game/index.ts", "game")
                self.put(path, "non-game")
                head = self.commit("mixed")
                self.assertTrue(route(self.root, head, head, self.base, "pull_request")["runBrowser"])

    def test_isolated_development_and_graphics_workflows(self):
        for path in ("games/arctic-leap/docs/notes.md",
                     "games/arctic-leap/development/assets/bear/pb02/revision/model.blend",
                     ".github/workflows/arctic-leap-game.yml",
                     ".github/workflows/arctic-leap-gpu-capabilities.yml"):
            with self.subTest(path=path):
                self.git("reset", "--hard", self.base)
                self.put(path, "isolated")
                head = self.commit("isolated")
                report = route(self.root, head, head, self.base, "pull_request")
                self.assertFalse(report["runBrowser"])
                self.assertEqual(report["browserEvidence"], "not-run-unaffected")
                self.assertEqual(report["reason"], "isolated-development-both-comparisons")
                self.put("assets/character.png", "changed artwork")
                mixed = self.commit("mixed with artwork")
                self.assertTrue(route(self.root, mixed, mixed, self.base, "pull_request")["runBrowser"])

    def test_manual_different_revision_empty_and_invalid_base(self):
        self.assertTrue(route(self.root, self.base, self.base, self.base, "pull_request")["runBrowser"])
        self.put("games/arctic-leap/game/index.ts", "game")
        head = self.commit("game")
        for artwork, base, event in ((head, self.base, "workflow_dispatch"),
                                     (self.base, self.base, "pull_request"),
                                     (head, "", "pull_request"),
                                     (head, "0"*40, "pull_request")):
            self.assertTrue(route(self.root, head, artwork, base, event)["runBrowser"])
        self.assertTrue(route(self.root, "0"*40, "0"*40, self.base, "pull_request")["runBrowser"])

    def test_base_drift_and_cross_boundary_rename(self):
        self.git("switch", "-c", "game")
        self.put("games/arctic-leap/game/index.ts", "game")
        head = self.commit("game")
        self.git("switch", "main")
        self.put("assets/character.png", "new artwork")
        advanced = self.commit("artwork base drift")
        self.git("switch", "game")
        self.assertTrue(route(self.root, head, head, advanced, "pull_request")["runBrowser"])
        self.git("reset", "--hard", self.base)
        self.git("mv", "assets/character.png", "games/arctic-leap/game/character.png")
        head = self.commit("rename")
        self.assertTrue(route(self.root, head, head, self.base, "pull_request")["runBrowser"])

    def assert_last_ice_skip(self, report):
        self.assertFalse(report["runBrowser"])
        self.assertEqual(report["browserEvidence"], "not-run-unaffected")
        self.assertEqual(report["reason"], "last-ice-or-isolated-development-both-comparisons")
        self.assertTrue(report["scope"]["prChangedPaths"])
        for key in ("runLifecycle", "reason", "lifecycleEvidence"):
            self.assertNotIn(key, report["scope"])

    def test_last_ice_with_or_without_isolated_arctic_leap(self):
        self.put("games/last-ice/src/main.ts", "changed")
        head = self.commit("last ice")
        self.assert_last_ice_skip(route(self.root, head, head, self.base, "pull_request"))
        for path in ("games/arctic-leap/game/index.ts", "games/arctic-leap/docs/notes.md",
                     "games/arctic-leap/development/assets/bear/model.blend",
                     ".github/workflows/arctic-leap-game.yml"):
            self.put(path, "isolated")
        head = self.commit("isolated arctic leap")
        self.assert_last_ice_skip(route(self.root, head, head, self.base, "pull_request"))

    def test_last_ice_mixed_with_other_paths_requires_browser(self):
        for path in ("assets/character.png", "candidates/character.png", "manifest.json",
                     "tools/runtime_review.py", ".github/workflows/runtime-review.yml",
                     ".github/workflows/last-ice.yml", "games/ice-race/index.ts",
                     "games/last-ice-something/index.ts", "games/arctic-leap/factory/build.py",
                     "unknown.txt"):
            with self.subTest(path=path):
                self.git("reset", "--hard", self.base)
                self.put("games/last-ice/src/main.ts", "game")
                self.put(path, "not last ice")
                head = self.commit("mixed")
                report = route(self.root, head, head, self.base, "pull_request")
                self.assertTrue(report["runBrowser"])
                self.assertEqual(report["browserEvidence"], "required")
                self.assertEqual(report["reason"], "non-game-or-ambiguous-change")

    def test_last_ice_lookalikes_require_browser(self):
        for path in ("games/last-ice", "games/last-ice-something/index.ts",
                     "Games/last-ice/index.ts", "assets/games/last-ice/index.ts"):
            with self.subTest(path=path):
                self.git("reset", "--hard", self.base)
                self.put(path, "lookalike")
                head = self.commit("lookalike")
                self.assertTrue(route(self.root, head, head, self.base, "pull_request")["runBrowser"])

    def test_last_ice_base_drift(self):
        self.git("switch", "-c", "last-ice")
        self.put("games/last-ice/src/main.ts", "game")
        head = self.commit("last ice")
        self.git("switch", "main")
        self.put("games/arctic-leap/game/index.ts", "drift")
        arctic = self.commit("arctic leap base drift")
        self.put("assets/character.png", "new artwork")
        artwork = self.commit("artwork base drift")
        self.git("switch", "last-ice")
        self.assert_last_ice_skip(route(self.root, head, head, arctic, "pull_request"))
        self.assertTrue(route(self.root, head, head, artwork, "pull_request")["runBrowser"])

    def test_rename_from_artwork_into_last_ice_requires_browser(self):
        self.put("games/last-ice/src/main.ts", "game")
        self.git("mv", "assets/character.png", "games/last-ice/character.png")
        head = self.commit("rename")
        self.assertTrue(route(self.root, head, head, self.base, "pull_request")["runBrowser"])


if __name__ == "__main__":
    unittest.main()
