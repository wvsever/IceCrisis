"""Real Git histories for conservative game-only lifecycle routing."""
from pathlib import Path
import subprocess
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
        self.put("games/arctic-leap/factory/manifest.json", "{}")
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
        for path in ("games/arctic-leap/factory/manifest.json", "tools/artwork_scope.py",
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
        self.put("games/arctic-leap/factory/manifest.json", '{"changed":true}')
        advanced = self.commit("factory base drift")
        self.git("switch", "game")
        self.assertTrue(classify(self.root, head, advanced, "pull_request")["runLifecycle"])
        self.git("reset", "--hard", self.base)
        self.git("mv", "games/arctic-leap/factory/manifest.json", "games/arctic-leap/game/manifest.json")
        head = self.commit("cross-boundary rename")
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


if __name__ == "__main__":
    unittest.main()
