"""No actual GitHub writes; synthetic REF-04 reservation and provider metadata."""
import copy
import json
import unittest
from unittest.mock import Mock

from dispatch_transport import (API, API_VERSION, WORKFLOW, WORKFLOW_PATH, prepare,
                                build_post, response_hint, match_run, reconcile, send_once)
from route import RouteError
from security import Denied, REPOSITORY_ID
from validate import ROOT


class Transport(unittest.TestCase):
    def setUp(self):
        request = json.loads((ROOT / "examples/visual-capture.request.json").read_bytes())
        self.response = {**request, "status": "UNKNOWN", "requestSha256": "a" * 64,
                         "resolved": {"gameCommit": "b" * 40, "selectionCommit": "c" * 40,
                                      "revision": "d" * 64, "glbSha256": "e" * 64,
                                      "levelsSha256": "f" * 64}}
        self.reservation = {"workflow": WORKFLOW, "fence": "1" * 32,
                            "intentAt": "2026-12-31T12:00:00Z", "runId": None,
                            "runAttempt": None, "endedAt": None}
        self.plan = prepare(self.response, self.reservation, "2" * 40, 35, 42)
        self.run = {"id": 123, "workflow_id": 35, "run_attempt": 1,
                    "head_branch": "main", "head_sha": "2" * 40,
                    "event": "workflow_dispatch", "path": WORKFLOW_PATH + "@main",
                    "display_title": self.plan["expectedRunName"],
                    "repository": {"id": REPOSITORY_ID},
                    "head_repository": {"id": REPOSITORY_ID}, "actor": {"id": 42}}

    def test_exact_payload(self):
        request = build_post(self.plan, "fixture-not-a-token")
        self.assertEqual(request.get_method(), "POST")
        self.assertEqual(request.full_url, f"{API}/workflows/{WORKFLOW}/dispatches")
        self.assertEqual(request.get_header("X-github-api-version"), API_VERSION)
        payload = json.loads(request.data)
        self.assertEqual(payload["ref"], "main")
        self.assertEqual(payload["inputs"]["ref_correlation"],
                         self.response["requestId"] + ":" + self.reservation["fence"])
        self.assertIs(payload["inputs"]["resource_report"], False)
        self.assertEqual(payload["inputs"]["commit"], "b" * 40)

    def test_refuse_mutated_payload(self):
        for key, value in (("backend", "webgpu"), ("resource_report", "false"),
                           ("build_run", "auto"), ("commit", "main"), ("command", "bad"),
                           ("ref_correlation", "fake")):
            plan = copy.deepcopy(self.plan)
            plan["payload"]["inputs"][key] = value
            with self.subTest(key=key), self.assertRaises(RouteError):
                build_post(plan, "fixture")
        plan = copy.deepcopy(self.plan)
        plan["payload"]["ref"] = "remote-factory/requests/session"
        with self.assertRaises(RouteError):
            build_post(plan, "fixture")

    def test_reservation_and_scope(self):
        with self.assertRaises(RouteError):
            prepare(dict(self.response, status="ACCEPTED"), self.reservation, "2" * 40, 35, 42)
        with self.assertRaises(RouteError):
            prepare(self.response, dict(self.reservation, runId=123), "2" * 40, 35, 42)
        with self.assertRaises(Denied):
            prepare(dict(self.response, parameters=dict(self.response["parameters"], stage="PRD")),
                    self.reservation, "2" * 40, 35, 42)

    def test_response_hint_is_not_binding(self):
        self.assertEqual(response_hint(200, b'{"workflow_run_id":123}'), 123)
        for status, body in [(204, b""), (500, b'{"workflow_run_id":123}'),
                             (200, b'{"workflow_run_id":true}'), (200, b"{"),
                             (200, b'{"workflow_run_id":0}'), (200, b" " * 16385)]:
            self.assertIsNone(response_hint(status, body))

    def test_run_matching(self):
        self.assertEqual(match_run(self.plan, self.run), {"workflow": WORKFLOW,
                         "runId": 123, "runAttempt": 1})
        for key, value in (("head_sha", "3" * 40), ("head_branch", "other"),
                           ("workflow_id", 36), ("event", "push"), ("path", "other"),
                           ("repository", {"id": 2}), ("head_repository", None),
                           ("actor", {"id": 43}), ("run_attempt", 2),
                           ("display_title", "REF other")):
            with self.subTest(key=key):
                self.assertIsNone(match_run(self.plan, dict(self.run, **{key: value})))
        self.assertIsNone(reconcile(self.plan, [], 123))
        self.assertIsNone(reconcile(self.plan, [self.run], 124))
        with self.assertRaises(RouteError):
            reconcile(self.plan, [self.run, dict(self.run, id=124)], 123)

    def test_hard_stop_precedes_network(self):
        sender = Mock()
        with self.assertRaisesRegex(Denied, "EXECUTOR_DISABLED"):
            send_once(self.plan, "fixture", sender)
        sender.assert_not_called()


if __name__ == "__main__":
    unittest.main()
