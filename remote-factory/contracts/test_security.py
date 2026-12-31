"""Who may ask and what a request branch may hold; local Git fixtures only."""
import json
import subprocess
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path

from security import (Denied, Git, Push, check_dispatch_mapping, inspect_history,
                      preflight, verify_identity)

REQUEST_ID = "rf-8e4c40ab-5703-4ba5-8a7b-8bc0f264a387"
REF = "refs/heads/remote-factory/requests/test-session"


class SecurityTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.git("init", "-b", "main")
        self.git("config", "user.email", "fixture@example.invalid")
        self.git("config", "user.name", "Fixture")
        self.write(".github/workflows/test.yml", b"trusted")
        self.main = self.commit()
        self.git("update-ref", "refs/remotes/origin/main", self.main)
        self.git("switch", "-c", "fixture")
        self.path = "factory-requests/" + REQUEST_ID + ".json"
        self.request = {
            "schemaVersion": "1.0.0", "requestId": REQUEST_ID,
            "sessionId": "test-session", "operation": "visual.capture",
            "baseCommit": self.main, "createdAt": "2026-12-31T08:00:00Z",
            "parameters": {"game": "arctic-leap", "stage": "DEV", "model": "frost",
                           "backend": "both", "profile": "adult-dev-initial"},
        }

    def git(self, *args):
        return subprocess.check_output(["git", "-C", str(self.root), *args],
                                       stderr=subprocess.DEVNULL).decode().strip()

    def write(self, name, data):
        p = self.root / name
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)
        return p

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-m", "fixture")
        return self.git("rev-parse", "HEAD")

    def add_request(self):
        self.write(self.path, json.dumps(self.request).encode())
        return self.commit()

    def event(self, after, before=None):
        return Push(1511689361, "wvsever/IceCrisis", REF, before or self.main, after,
                    123, "fixture", "User", "write", "push")

    def inspect(self, after, before=None):
        self.git("switch", "main")
        return inspect_history(Git(self.root), self.main, self.event(after, before))

    def test_valid_request(self):
        tip = self.add_request()
        verify_identity(self.event(tip))
        candidates = self.inspect(tip)
        self.assertEqual([(c.request_commit, c.path, c.actor_id) for c in candidates], [(tip, self.path, 123)])

    def test_new_branch_with_its_first_request(self):
        first = self.add_request()
        self.assertEqual(len(self.inspect(first, "0" * 40)), 1)
        self.git("switch", "fixture")
        self.path = "factory-requests/rf-9e4c40ab-5703-4ba5-8a7b-8bc0f264a387.json"
        self.request["requestId"] = self.path.split("/")[-1][:-5]
        with self.assertRaisesRegex(Denied, "NOT_SINGLE_APPEND"):
            self.inspect(self.add_request(), "0" * 40)

    def test_only_writers_of_this_repository(self):
        e = self.event("a" * 40)
        for change, code in (({"actor_permission": "read"}, "NOT_REPOSITORY_WRITER"),
                             ({"actor_permission": "none"}, "NOT_REPOSITORY_WRITER"),
                             ({"sender_kind": "Bot"}, "UNKNOWN_ACTOR"),
                             ({"sender_id": None}, "UNKNOWN_ACTOR"),
                             ({"repository_id": 2}, "WRONG_REPOSITORY"),
                             ({"repository": "somebody/IceCrisis"}, "WRONG_REPOSITORY"),
                             ({"ref": "refs/heads/main"}, "INVALID_REQUEST_REF"),
                             ({"forced": True}, "INVALID_EVENT"), ({"forced": None}, "INVALID_EVENT"),
                             ({"deleted": True}, "INVALID_EVENT"), ({"event_name": "schedule"}, "INVALID_EVENT"),
                             ({"after": "0" * 40}, "INVALID_PUSH_TRANSITION")):
            with self.subTest(change=change), self.assertRaisesRegex(Denied, code):
                verify_identity(replace(e, **change))

    def test_modified_workflow_even_if_reverted(self):
        self.write(".github/workflows/test.yml", b"changed")
        self.commit()
        self.write(".github/workflows/test.yml", b"trusted")
        tip = self.add_request()
        before = self.git("rev-parse", "HEAD^")
        with self.assertRaises(Denied):
            self.inspect(tip, before)

    def test_executable_or_other_file(self):
        self.write("script.py", b"pass")
        tip = self.add_request()
        with self.assertRaisesRegex(Denied, "FORBIDDEN_REQUEST_PATH"):
            self.inspect(tip)

    def test_symlink(self):
        p = self.root / self.path
        p.parent.mkdir()
        p.symlink_to("../.github/workflows/test.yml")
        with self.assertRaisesRegex(Denied, "NOT_APPEND_ONLY_REGULAR_FILE"):
            self.inspect(self.commit())

    def test_executable_request(self):
        p = self.write(self.path, json.dumps(self.request).encode())
        p.chmod(0o755)
        with self.assertRaisesRegex(Denied, "NOT_APPEND_ONLY_REGULAR_FILE"):
            self.inspect(self.commit())

    def test_request_overwrite(self):
        first = self.add_request()
        self.request["createdAt"] = "2026-12-31T08:01:00Z"
        tip = self.add_request()
        with self.assertRaisesRegex(Denied, "NOT_APPEND_ONLY_REGULAR_FILE"):
            self.inspect(tip, first)

    def test_bad_path_id(self):
        self.request["requestId"] = "rf-9e4c40ab-5703-4ba5-8a7b-8bc0f264a387"
        with self.assertRaisesRegex(Denied, "INVALID_REQUEST_CONTRACT"):
            self.inspect(self.add_request())

    def test_shell_expression_and_unknown_workflow(self):
        self.request["parameters"]["profile"] = "$" + "{{ secrets.GITHUB_TOKEN }}"
        self.request["parameters"]["workflow"] = "arbitrary.yml"
        with self.assertRaisesRegex(Denied, "INVALID_REQUEST_CONTRACT"):
            self.inspect(self.add_request())

    def test_invalid_revision(self):
        self.request["parameters"]["selection"] = {
            "gameCommit": self.main, "selectionCommit": self.main, "revision": "not-a-digest"}
        with self.assertRaisesRegex(Denied, "INVALID_REQUEST_CONTRACT"):
            self.inspect(self.add_request())

    def test_unreachable_selection(self):
        other = self.add_request()
        self.path = "factory-requests/rf-9e4c40ab-5703-4ba5-8a7b-8bc0f264a387.json"
        self.request["requestId"] = self.path.split("/")[-1][:-5]
        self.request["parameters"]["selection"] = {
            "gameCommit": other, "selectionCommit": self.main, "revision": "b" * 64}
        with self.assertRaisesRegex(Denied, "UNTRUSTED_SELECTION"):
            self.inspect(self.add_request(), other)

    def preflight_for(self, tip, event=None, event_sha=None, tracking=True):
        if tracking:
            self.git("update-ref", "refs/remotes/origin/" + REF.removeprefix("refs/heads/"), tip)
        self.git("switch", "main")
        return preflight(Git(self.root), self.main, event or self.event(tip), event_sha or tip)

    def test_preflight(self):
        tip = self.add_request()
        decision = self.preflight_for(tip)
        self.assertTrue(decision.accepted)
        self.assertEqual(decision.candidates[0].request_commit, tip)
        for code, arguments in {
            "EVENT_SHA_MISMATCH": dict(event_sha=self.main),
            "INVALID_REQUEST_REF": dict(event=replace(self.event(tip), ref="bad\nref")),
            "NOT_REPOSITORY_WRITER": dict(event=replace(self.event(tip), actor_permission="none")),
        }.items():
            with self.subTest(code=code):
                decision = self.preflight_for(tip, **arguments)
                self.assertEqual((decision.code, decision.candidates), (code, ()))
        self.assertEqual(self.preflight_for(self.main, event=self.event(tip), event_sha=tip).code,
                         "REQUEST_NOT_ON_BRANCH")

    def test_later_commit_does_not_stop_an_earlier_one(self):
        first = self.add_request()
        event = self.event(first)
        self.path = "factory-requests/rf-9e4c40ab-5703-4ba5-8a7b-8bc0f264a387.json"
        self.request["requestId"] = self.path.split("/")[-1][:-5]
        decision = self.preflight_for(self.add_request(), event=event, event_sha=first)
        self.assertEqual([c.request_commit for c in decision.candidates], [first])

    def test_missing_branch(self):
        tip = self.add_request()
        self.assertEqual(self.preflight_for(tip, tracking=False).code, "GIT_OBJECT_UNAVAILABLE")

    def test_trusted_base_request_namespace_rejected(self):
        self.git("switch", "main")
        self.write("factory-requests/existing.json", b"{}")
        self.main = self.commit()
        self.git("update-ref", "refs/remotes/origin/main", self.main)
        self.git("switch", "-c", "fixture-new")
        self.request["baseCommit"] = self.main
        tip = self.add_request()
        self.assertEqual(self.preflight_for(tip).code, "BASE_REQUEST_NAMESPACE")

    def test_fixed_mapping(self):
        resolved = dict(gameCommit=self.main, selectionCommit=self.main,
                        revision="a"*64, glbSha256="b"*64, levelsSha256="c"*64)
        mapping = check_dispatch_mapping(self.request, resolved)
        self.assertEqual(mapping["model_stage"], "DEV")
        self.assertEqual(mapping["commit"], self.main)
        for operation in ("execution.cancel", "workflow.dispatch"):
            with self.assertRaises(Denied):
                check_dispatch_mapping({**self.request, "operation": operation}, resolved)
        self.request["parameters"]["stage"] = "PRD"
        with self.assertRaises(Denied):
            check_dispatch_mapping(self.request, resolved)


if __name__ == "__main__":
    unittest.main()
