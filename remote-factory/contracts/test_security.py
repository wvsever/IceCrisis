"""REF-03 adversarial unit tests; no GitHub credentials or live request."""
import json
import subprocess
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

from security import (Candidate, Denied, Git, Push, authorize_cancel,
                      authorize_execution, check_dispatch_mapping, inspect_history,
                      preflight, replay_decision, verify_identity)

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
                    123, "fixture", "User", 456, "write", True, "push")

    def inspect(self, after, before=None):
        self.git("switch", "main")
        return inspect_history(Git(self.root), self.main, self.event(after, before))

    def test_valid_preflight_and_hard_stop(self):
        tip = self.add_request()
        event = self.event(tip)
        with patch("security.APPROVED_IDENTITIES", frozenset({(123, "fixture", 456)})):
            verify_identity(event)
        candidates = self.inspect(tip)
        self.assertEqual(len(candidates), 1)
        self.assertEqual(candidates[0].request_commit, tip)
        with self.assertRaisesRegex(Denied, "EXECUTOR_DISABLED"):
            authorize_execution(candidates[0], activated=True)

    def test_unknown_actor_and_installation(self):
        e = self.event("a" * 40)
        with self.assertRaisesRegex(Denied, "IDENTITY_NOT_ALLOWLISTED"):
            verify_identity(e)
        with patch("security.APPROVED_IDENTITIES", frozenset({(123, "fixture", 456)})):
            for change in ({"installation_verified": False}, {"installation_id": 0},
                           {"sender_id": 124}, {"actor_permission": "read"},
                           {"repository_id": 2}, {"ref": "refs/heads/main"},
                           {"forced": True}, {"deleted": True}, {"event_name": "schedule"},
                           {"before": "0" * 40}):
                with self.subTest(change=change), self.assertRaises(Denied):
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

    def test_replay_and_substitution(self):
        c = self.inspect(self.add_request())[0]
        self.assertEqual(replay_decision(c, None), "NEW_UNADMITTED")
        self.assertEqual(replay_decision(c, c), "EXISTING_RECEIPT_ONLY")
        for changed in (replace(c, digest="c" * 64), replace(c, actor_id=999),
                        replace(c, installation_id=999), replace(c, request_commit="d" * 40)):
            with self.assertRaisesRegex(Denied, "REQUEST_SUBSTITUTION"):
                replay_decision(changed, c)
        with self.assertRaisesRegex(Denied, "CANCELLATION_NOT_ENABLED"):
            authorize_cancel(c, c)

    def preflight_for(self, tip, event=None, event_sha=None, tracking=True):
        if tracking:
            self.git("update-ref", "refs/remotes/origin/" + REF.removeprefix("refs/heads/"), tip)
        self.git("switch", "main")
        with patch("security.APPROVED_IDENTITIES", frozenset({(123, "fixture", 456)})):
            return preflight(Git(self.root), self.main, event or self.event(tip),
                             event_sha or tip)

    def test_combined_preflight_is_not_authority(self):
        tip = self.add_request()
        decision = self.preflight_for(tip)
        self.assertEqual(decision.code, "PREFLIGHT_VALID_EXECUTOR_DISABLED")
        self.assertEqual(decision.observed_tip, tip)
        self.assertFalse(decision.dispatch_enabled)
        self.assertEqual(decision.candidates[0].request_commit, tip)
        self.assertEqual(decision.audit()["actor_id"], 123)
        with self.assertRaisesRegex(Denied, "EXECUTOR_DISABLED"):
            authorize_execution(decision)

    def test_combined_preflight_rejects_mismatched_event_sha(self):
        tip = self.add_request()
        decision = self.preflight_for(tip, event_sha=self.main)
        self.assertEqual(decision.code, "EVENT_SHA_MISMATCH")
        self.assertEqual(decision.candidates, ())

    def test_combined_preflight_rejects_moved_tip(self):
        tip = self.add_request()
        decision = self.preflight_for(self.main, event=self.event(tip), event_sha=tip)
        self.assertEqual(decision.code, "REQUEST_TIP_MOVED")
        self.assertFalse(decision.dispatch_enabled)

    def test_combined_preflight_rejects_missing_tracking(self):
        tip = self.add_request()
        decision = self.preflight_for(tip, tracking=False)
        self.assertEqual(decision.code, "GIT_OBJECT_UNAVAILABLE")
        self.assertEqual(decision.candidates, ())

    def test_combined_preflight_redacts_invalid_ref(self):
        tip = self.add_request()
        decision = self.preflight_for(tip, event=replace(self.event(tip), ref="bad\nref"))
        self.assertEqual(decision.code, "INVALID_REQUEST_REF")
        self.assertIsNone(decision.audit()["ref"])

    def test_combined_preflight_rejects_unknown_actor(self):
        tip = self.add_request()
        decision = self.preflight_for(tip, event=replace(self.event(tip), sender_id=999))
        self.assertEqual(decision.code, "IDENTITY_NOT_ALLOWLISTED")
        self.assertEqual(decision.candidates, ())

    def test_combined_preflight_rejects_missing_event_flags(self):
        tip = self.add_request()
        decision = self.preflight_for(tip, event=replace(self.event(tip), forced=None))
        self.assertEqual(decision.code, "INVALID_EVENT")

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
