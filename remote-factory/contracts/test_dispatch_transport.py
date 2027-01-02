"""No actual GitHub writes; synthetic REF-04 reservation and provider metadata."""
import copy
import json
import unittest
from unittest.mock import Mock, patch

from dispatch_transport import (API, API_VERSION, RouteError, prepare, build_post,
                                response_hint, match_run, reconcile, send_once)
from security import Denied, REPOSITORY_ID
from validate import REGISTRY, ROOT

WORKFLOW = "arctic-leap-visual-playtesting.yml"
FENCE = "1" * 32


class Transport(unittest.TestCase):
    def setUp(self):
        request = json.loads((ROOT / "examples/visual-capture.request.json").read_bytes())
        self.response = {**request, "status": "UNKNOWN", "requestSha256": "a" * 64,
                         "resolved": {"gameCommit": "b" * 40, "selectionCommit": "c" * 40,
                                      "revision": "d" * 64, "glbSha256": "e" * 64,
                                      "levelsSha256": "f" * 64}}
        self.plan = prepare(self.response, FENCE, "2" * 40, 35, 42)
        self.run = {"id": 123, "workflow_id": 35, "run_attempt": 1,
                    "head_branch": "main", "head_sha": "2" * 40,
                    "event": "workflow_dispatch", "path": ".github/workflows/" + WORKFLOW + "@main",
                    "display_title": self.plan["expectedRunName"],
                    "repository": {"id": REPOSITORY_ID},
                    "head_repository": {"id": REPOSITORY_ID}, "actor": {"id": 42}}

    def test_exact_payload(self):
        request = build_post(self.plan, self.response, "fixture-not-a-token")
        self.assertEqual(request.get_method(), "POST")
        self.assertEqual(request.full_url, f"{API}/workflows/{WORKFLOW}/dispatches")
        self.assertEqual(request.get_header("X-github-api-version"), API_VERSION)
        payload = json.loads(request.data)
        self.assertEqual(payload["ref"], "main")
        self.assertEqual(payload["inputs"]["ref_correlation"],
                         self.response["requestId"] + ":" + FENCE)
        self.assertIs(payload["inputs"]["resource_report"], False)
        self.assertEqual(payload["inputs"]["build_run"], "staged-auto")
        self.assertEqual(payload["inputs"]["commit"], "b" * 40)

    def test_landscape_payload(self):
        request = json.loads((ROOT / "examples/landscape-capture.request.json").read_bytes())
        response = {**request, "status": "UNKNOWN", "requestSha256": "a" * 64,
                    "resolved": {"sceneCommit": "b" * 40, "layoutSha256": "c" * 64}}
        plan = prepare(response, FENCE, "2" * 40, 36, 42)
        self.assertEqual(build_post(plan, response, "fixture").full_url,
                         f"{API}/workflows/remote-factory-landscape.yml/dispatches")
        self.assertEqual(plan["payload"]["inputs"], {
            "scene": "AF-LANDSCAPE-001", "camera": "fjord-overview", "lighting": "clear-daylight",
            "backend": "webgpu",
            "commit": "b" * 40, "ref_correlation": request["requestId"] + ":" + FENCE})
        # A caller cannot silently substitute the renderer after the request is resolved.
        changed = copy.deepcopy(plan)
        changed["payload"]["inputs"]["backend"] = "cycles"
        with self.assertRaises(RouteError):
            build_post(changed, response, "fixture")

    def test_refuse_mutated_payload(self):
        for key, value in (("backend", "webgpu"), ("resource_report", "false"),
                           ("build_run", "auto"), ("build_run", "off"), ("build_run", ""), ("commit", "main"), ("command", "bad"),
                           ("ref_correlation", "fake")):
            plan = copy.deepcopy(self.plan)
            plan["payload"]["inputs"][key] = value
            with self.subTest(key=key), self.assertRaises(RouteError):
                build_post(plan, self.response, "fixture")
        plan = copy.deepcopy(self.plan)
        plan["payload"]["ref"] = "remote-factory/requests/session"
        with self.assertRaises(RouteError):
            build_post(plan, self.response, "fixture")

    def test_status_and_scope(self):
        with self.assertRaises(RouteError):
            prepare(dict(self.response, status="SUCCEEDED"), FENCE, "2" * 40, 35, 42)
        for change in (dict(parameters=dict(self.response["parameters"], stage="PRD")),
                       dict(parameters=dict(self.response["parameters"], workflow="other.yml")),
                       dict(operation="execution.cancel")):
            with self.subTest(change=change), self.assertRaises(Denied):
                prepare({**self.response, **change}, FENCE, "2" * 40, 35, 42)

    def test_response_hint_is_not_binding(self):
        self.assertEqual(response_hint(200, b'{"workflow_run_id":123}'), 123)
        for status, body in [(204, b""), (500, b'{"workflow_run_id":123}'),
                             (200, b'{"workflow_run_id":true}'), (200, b"{"),
                             (200, b'{"workflow_run_id":0}'), (200, b" " * 16385)]:
            self.assertIsNone(response_hint(status, body))

    def test_run_matching(self):
        self.assertEqual(match_run(self.plan, self.run), {"workflow": WORKFLOW,
                         "runId": 123, "runAttempt": 1})
        for key, value in (("head_sha", None), ("head_branch", "other"),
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

    def test_main_may_move_before_the_run_starts(self):
        self.assertEqual(match_run(self.plan, dict(self.run, head_sha="3" * 40))["runId"], 123)

    def test_switched_off_stops_before_the_network(self):
        sender = Mock(return_value=(200, b'{"workflow_run_id":123}'))
        entry = REGISTRY["operations"]["visual.capture"]
        with patch.dict(entry, activation="disabled"), self.assertRaisesRegex(Denied, "EXECUTOR_DISABLED"):
            send_once(self.plan, self.response, "fixture", sender)
        sender.assert_not_called()
        with patch.dict(entry, activation="enabled"):
            self.assertEqual(send_once(self.plan, self.response, "fixture", sender), (200, 123))
        sender.assert_called_once()


if __name__ == "__main__":
    unittest.main()
