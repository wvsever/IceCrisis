"""Real Git histories for conservative isolated-development lifecycle routing."""
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from structural_ci_scope import classify, game_only


class ScopeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.git("init", "-b", "main")
        self.git("config", "user.name", "Synthetic QA")
        self.git("config", "user.email", "qa@example.invalid")
        self.put("games/arctic-leap/game/index.ts", "original")
        self.put("3d-factory/manifest.json", "{}")
        self.base = self.commit("baseline")

    def git(self, *args):
        return subprocess.check_output(["git", *args], cwd=self.root, stderr=subprocess.PIPE,
                                       timeout=15).decode().strip()

    def put(self, path, value):
        p = self.root / path
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(value)

    def commit(self, msg):
        self.git("add", "-A")
        self.git("commit", "-m", msg)
        return self.git("rev-parse", "HEAD")

    def test_game_only_and_dispatch(self):
        self.put("games/arctic-leap/game/index.ts", "changed")
        head = self.commit("game only")
        report = classify(self.root, head, self.base, "pull_request")
        self.assertFalse(report["runLifecycle"])
        self.assertEqual(report["lifecycleEvidence"], "not-run-unaffected")
        self.assertTrue(classify(self.root, head, "", "workflow_dispatch")["runLifecycle"])

    def test_mixed_and_unknown(self):
        for path in ("3d-factory/manifest.json", "tools/artwork_scope.py",
                     ".github/workflows/arctic-leap-structural.yml", "unknown.txt"):
            with self.subTest(path=path):
                self.git("reset", "--hard", self.base)
                self.put("games/arctic-leap/game/index.ts", "game")
                self.put(path, "non-game")
                head = self.commit("mixed")
                self.assertTrue(classify(self.root, head, self.base, "pull_request")["runLifecycle"])

    def test_base_drift_and_rename(self):
        self.git("switch", "-c", "game")
        self.put("games/arctic-leap/game/index.ts", "game")
        head = self.commit("game")
        self.git("switch", "main")
        self.put("3d-factory/manifest.json", '{"changed":true}')
        advanced = self.commit("factory base drift")
        self.git("switch", "game")
        self.assertTrue(classify(self.root, head, advanced, "pull_request")["runLifecycle"])
        self.git("reset", "--hard", self.base)
        self.git("mv", "3d-factory/manifest.json", "games/arctic-leap/game/manifest.json")
        head = self.commit("cross-boundary rename")
        self.assertTrue(classify(self.root, head, self.base, "pull_request")["runLifecycle"])

    def test_isolated_development_and_game_ci_base_drift(self):
        for path in ("games/arctic-leap/docs/adult-polar-bear.md",
                     "games/arctic-leap/development/assets/bear/pb02/revision/model.blend",
                     ".github/workflows/arctic-leap-game.yml",
                     ".github/workflows/arctic-leap-gpu-capabilities.yml"):
            with self.subTest(path=path):
                self.git("reset", "--hard", self.base)
                self.put(path, "isolated")
                head = self.commit("isolated development")
                result = classify(self.root, head, self.base, "pull_request")
                self.assertFalse(result["runLifecycle"])
                self.assertEqual(result["reason"], "isolated-development-both-comparisons")
                self.assertEqual(result["lifecycleEvidence"], "not-run-unaffected")
        self.git("reset", "--hard", self.base)
        self.git("switch", "-c", "ci-drift")
        self.put("games/arctic-leap/game/index.ts", "game")
        head = self.commit("game only")
        self.git("switch", "main")
        self.put(".github/workflows/arctic-leap-game.yml", "advanced")
        self.put(".github/workflows/arctic-leap-gpu-capabilities.yml", "advanced")
        advanced = self.commit("unrelated graphics workflow drift")
        self.git("switch", "ci-drift")
        result = classify(self.root, head, advanced, "pull_request")
        self.assertFalse(result["runLifecycle"])
        self.assertEqual(result["reason"], "isolated-development-both-comparisons")

    def test_nonisolated_paths_still_require_lifecycle(self):
        for path in ("games/arctic-leap/docs/policy.json",
                     "games/arctic-leap/development/other/file",
                     "games/arctic-leap/development/assets-other/file",
                     "games/arctic-leap/candidates/model/bear/revision/model.glb",
                     "games/arctic-leap/assets/model/bear.glb",
                     ".github/workflows/arctic-leap-ci-cache.yml",
                     ".github/workflows/arctic-leap-game-extra.yml",
                     "tools/runtime_ci_scope.py"):
            with self.subTest(path=path):
                self.git("reset", "--hard", self.base)
                self.put("games/arctic-leap/docs/notes.md", "notes")
                self.put(path, "possibly relevant")
                head = self.commit("mixed")
                self.assertTrue(classify(self.root, head, self.base, "pull_request")["runLifecycle"])

    def test_empty_invalid_and_boundary(self):
        self.assertFalse(game_only([]))
        self.assertFalse(game_only([b"games/arctic-leap/game-other/file"]))
        self.assertTrue(classify(self.root, self.base, self.base, "pull_request")["runLifecycle"])
        with self.assertRaises(ValueError):
            classify(self.root, self.base, "", "pull_request")
        with self.assertRaises(ValueError):
            classify(self.root, "0"*40, self.base, "pull_request")
        with self.assertRaises(subprocess.CalledProcessError):
            classify(self.root, self.base, "0"*40, "pull_request")

    def test_starts_from_the_root_as_in_the_workflow(self):
        here = Path(__file__).resolve().parent
        head = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=here, text=True).strip()
        out = self.root / "report.json"
        printed = subprocess.check_output([sys.executable, str(here / "structural_ci_scope.py"), "--head", head,
                                           "--base", "", "--event", "workflow_dispatch", "--out", str(out)],
                                          cwd=here.parent, text=True)
        self.assertIn("run_lifecycle=true", printed)
        self.assertTrue(out.is_file())


if __name__ == "__main__":
    unittest.main()
