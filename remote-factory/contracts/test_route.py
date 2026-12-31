"""Synthetic Git histories and dispatch contracts; no remote requests."""
import json
import subprocess
import tempfile
import unittest
from pathlib import Path

from route import Git, RouteError, discover, dispatch_plan, correlate, push_identity, WORKFLOW
from validate import ROOT


class Routing(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.git = Git(self.root)
        self.git.run("init", "-b", "main")
        self.git.run("config", "user.email", "fixture@example.invalid")
        self.git.run("config", "user.name", "Fixture")
        (self.root / "trusted.txt").write_text("trusted")
        self.base = self.commit()
        self.raw = json.loads((ROOT / "examples/visual-capture.request.json").read_bytes())
        self.raw["baseCommit"] = self.base
        self.branch = "remote-factory/requests/" + self.raw["sessionId"]
        self.git.run("checkout", "-b", self.branch)
        self.path = "factory-requests/" + self.raw["requestId"] + ".json"

    def commit(self):
        self.git.run("add", "-A")
        self.git.run("commit", "-m", "fixture")
        return self.git.run("rev-parse", "HEAD").decode().strip()

    def add_request(self, path=None, data=None):
        target = self.root / (path or self.path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(self.raw if data is None else data))
        return self.commit()

    def route(self, commit, tip=None, main=None):
        return discover(self.git, self.branch, commit, tip or commit, main or self.base)

    def test_pinned_history(self):
        first = self.add_request()
        second_data = dict(self.raw, requestId="rf-12345678-1234-4234-8234-123456789abc")
        second = self.add_request("factory-requests/" + second_data["requestId"] + ".json", second_data)
        self.assertEqual(len(self.route(first, second)), 1)
        rows = self.route(second)
        self.assertEqual([r["requestCommit"] for r in rows], [first, second])
        self.assertEqual(rows[0]["request"]["baseCommit"], self.base)
        with self.assertRaises(RouteError):
            self.route(second, first)

    def test_empty_branch(self):
        self.assertEqual(self.route(self.base), [])

    def test_rewrite_even_if_restored(self):
        first = self.add_request()
        target = self.root / self.path
        original = target.read_bytes()
        target.write_text("{}")
        self.commit()
        target.write_bytes(original)
        restored = self.commit()
        with self.assertRaises(RouteError):
            self.route(restored)

    def test_code_changes_refused(self):
        self.add_request()
        (self.root / "trusted.txt").write_text("changed")
        with self.assertRaises(RouteError):
            self.route(self.commit())

    def test_symlink_refused(self):
        target = self.root / self.path
        target.parent.mkdir()
        target.symlink_to("../trusted.txt")
        with self.assertRaises(RouteError):
            self.route(self.commit())

    def test_executable_refused(self):
        self.add_request()
        target = self.root / self.path
        target.chmod(0o755)
        self.git.run("reset", "--hard", self.base)
        target.parent.mkdir(exist_ok=True)
        target.write_text(json.dumps(self.raw))
        target.chmod(0o755)
        with self.assertRaises(RouteError):
            self.route(self.commit())

    def test_size_refused(self):
        target = self.root / self.path
        target.parent.mkdir()
        target.write_bytes(b"x" * 8193)
        with self.assertRaises(RouteError):
            self.route(self.commit())

    def test_push_binding(self):
        sha = self.add_request()
        event = {"repository": {"full_name": "wvsever/IceCrisis"},
                 "ref": "refs/heads/" + self.branch, "after": sha,
                 "deleted": False, "forced": False}
        self.assertEqual(push_identity(event, sha), (self.branch, sha))
        for change in ({"forced": True}, {"deleted": True}, {"ref": "refs/heads/main"},
                       {"after": self.base}, {"repository": {"full_name": "other/IceCrisis"}}):
            with self.assertRaises(RouteError):
                push_identity(dict(event, **change), sha)

    def test_plan_and_correlation(self):
        sha = self.add_request()
        row = self.route(sha)[0]
        resolved = {"gameCommit": self.base, "selectionCommit": self.base,
                    "revision": "a" * 64, "glbSha256": "b" * 64, "levelsSha256": "c" * 64}
        plan = dispatch_plan(row, resolved, self.base)
        self.assertFalse(plan["dispatchEnabled"])
        self.assertEqual(plan["ref"], "main")
        self.assertEqual(plan["inputs"]["backend"], "both")
        self.assertIs(plan["inputs"]["resource_report"], False)
        self.assertEqual(plan["inputs"]["model_revision"], "a" * 64)
        run = {"display_title": plan["expectedRunName"], "event": "workflow_dispatch",
               "head_branch": "main", "head_sha": self.base,
               "path": ".github/workflows/" + WORKFLOW, "id": 123, "run_attempt": 1}
        self.assertEqual(correlate(plan, [run])["runId"], 123)
        self.assertIsNone(correlate(plan, [dict(run, head_branch="other")]))
        with self.assertRaises(RouteError):
            correlate(plan, [run, dict(run, id=124)])


if __name__ == "__main__":
    unittest.main()
