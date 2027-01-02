"""The whole route with a local Git remote and an invented GitHub. Not evidence of a live run."""
import json
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import gateway as g
import security
from validate import REGISTRY, ROOT, validate_response

NOW = datetime(2026, 12, 31, 12, tzinfo=timezone.utc)
SESSION = "test-session"
BRANCH = "remote-factory/requests/" + SESSION
RESOLVED = {"gameCommit": "a"*40, "selectionCommit": "a"*40, "revision": "c"*64,
            "glbSha256": "d"*64, "levelsSha256": "e"*64}
PICTURE = dict(artifact="shots", file="a.png", case="first/a", backend="webgpu",
               width=1920, height=1080, bytes=9, sha256="1"*64)
SUMMARY = dict(manifestSha256="2"*64, verifiedCaseCount=1, backends=["webgpu"], pictures=[PICTURE])


class FakeGitHub:
    token = "fixture"

    def __init__(self):
        self.runs, self.rights, self.queue, self.cancelled = [], "write", 0, []

    def permission(self, login):
        return self.rights

    def workflow_id(self, name):
        return 35

    def queued_runs(self):
        return self.queue

    def runs_since(self, workflow, when):
        return self.runs

    def attempt(self, run_id):
        return next(r for r in self.runs if r["id"] == run_id)

    def jobs(self, run_id):
        return [dict(started_at="2026-12-31T12:00:00Z", completed_at="2026-12-31T12:01:01Z", conclusion="success"),
                dict(started_at=None, completed_at=None, conclusion="skipped")]

    def artifacts(self, run_id):
        return [dict(id=1, size_in_bytes=50), dict(id=2, size_in_bytes=60)]

    def cancel(self, run_id):
        self.cancelled.append(run_id)

    def download(self, artifact, target):
        raise AssertionError("not used")

    def send(self, request):
        """Like GitHub: the run exists as soon as the answer is there."""
        payload, repo = json.loads(request.data), {"id": security.REPOSITORY_ID}
        self.runs.append(dict(id=100 + len(self.runs), run_attempt=1, status="queued", conclusion=None,
                              event="workflow_dispatch", head_branch="main", head_sha="f"*40, workflow_id=35,
                              path=".github/workflows/arctic-leap-visual-playtesting.yml",
                              display_title="REF " + payload["inputs"]["ref_correlation"],
                              repository=repo, head_repository=repo, actor={"id": 41898282}))
        return 200, json.dumps({"workflow_run_id": self.runs[-1]["id"]}).encode()


class GatewayTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.repo, self.agent = root / "main", root / "agent"
        self.sh(root, "init", "-q", "--bare", "-b", "main", "remote")
        self.sh(root, "clone", "-q", "remote", "agent")
        self.sh(self.agent, "config", "user.email", "fixture@example.invalid")
        self.sh(self.agent, "config", "user.name", "Fixture")
        self.sh(self.agent, "commit", "-q", "--allow-empty", "-m", "main")
        self.sh(self.agent, "push", "-q", "origin", "HEAD:main")
        self.sh(root, "clone", "-q", "remote", "main")
        self.main = self.sh(self.repo, "rev-parse", "HEAD")
        self.sh(self.agent, "switch", "-q", "-c", BRANCH)
        self.github, self.now = FakeGitHub(), NOW
        switch = patch.dict(REGISTRY["operations"]["visual.capture"], activation="enabled")
        switch.start()
        self.addCleanup(switch.stop)
        quiet = patch("builtins.print")
        quiet.start()
        self.addCleanup(quiet.stop)

    def sh(self, where, *args):
        return subprocess.run(["git", *args], cwd=where, check=True, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE).stdout.decode().strip()

    def gateway(self, **options):
        store = g.GitStore(self.repo)
        self.addCleanup(store.close)
        return g.Gateway(self.github, store, security.Git(self.repo), self.main, **{
            "resolver": lambda *a: dict(RESOLVED), "send": self.github.send, "clock": lambda: self.now,
            "sleep": lambda s: None, "verifier": lambda *a: (SUMMARY, [
                dict(artifactId=i, name="shots", sizeBytes=50, expiresAt="2027-01-07T00:00:00Z", sha256="3"*64)
                for i in (1, 2)]), **options})

    def ask(self, number=0, content=None, **changes):
        """An agent commits one request file and pushes it. Returns the push event."""
        request = json.loads((ROOT / "examples/visual-capture.request.json").read_text())
        request |= dict(requestId=f"rf-00000000-0000-4000-8000-{number:012d}", sessionId=SESSION,
                        baseCommit=self.main, createdAt="2026-12-31T12:00:00Z")
        request["parameters"] |= changes
        before = self.sh(self.agent, "rev-parse", "HEAD")
        file = self.agent / "factory-requests" / (request["requestId"] + ".json")
        file.parent.mkdir(exist_ok=True)
        file.write_text(content if content is not None else json.dumps(request))
        self.sh(self.agent, "add", "-A")
        self.sh(self.agent, "commit", "-q", "-m", "request")
        self.sh(self.agent, "push", "-q", "origin", BRANCH)
        return dict(ref="refs/heads/" + BRANCH, before=before, after=self.sh(self.agent, "rev-parse", "HEAD"),
                    forced=False, deleted=False, sender=dict(id=7, login="agent", type="User"),
                    repository=dict(id=security.REPOSITORY_ID, full_name=security.REPOSITORY))

    def push(self, event, **options):
        return g.run_gateway(self.gateway(**options), "push", event, event["after"])

    def sweep(self, **options):
        return g.run_gateway(self.gateway(**options), "schedule", {}, None)

    def branch(self, path):
        self.sh(self.repo, "fetch", "-q", "origin", "remote-factory/responses")
        return json.loads(self.sh(self.repo, "show", "FETCH_HEAD:" + path))

    def answer(self, number=0):
        response = self.branch(f"responses/rf-00000000-0000-4000-8000-{number:012d}.json")
        validate_response(response)
        return response

    def test_from_request_to_receipt(self):
        self.assertTrue(self.push(self.ask()))
        self.assertEqual((self.answer()["status"], self.answer()["runs"][0]["runId"]), ("QUEUED", 100))
        self.github.runs[0]["status"] = "in_progress"
        self.sweep()
        self.assertEqual(self.answer()["status"], "RUNNING")
        self.github.runs[0].update(status="completed", conclusion="success")
        self.assertTrue(self.sweep())
        receipt = self.answer()
        self.assertEqual(receipt["status"], "SUCCEEDED")
        self.assertEqual(receipt["evidence"]["pictures"][0]["sha256"], PICTURE["sha256"])
        self.assertEqual(receipt["resolved"], RESOLVED)
        self.assertEqual(receipt["artifacts"][0]["expiresAt"], "2027-01-07T00:00:00Z")
        attempt = self.branch("state/ledger.json")["records"][receipt["requestId"]]["attempts"][0]
        self.assertEqual((attempt["runnerMinutes"], attempt["artifactBytes"]), (2, 110))
        self.sweep()
        self.assertEqual(self.answer(), receipt)

    def test_woken_just_before_the_run_ends(self):
        self.push(self.ask())
        run = self.github.runs[0]
        run["status"] = "in_progress"
        pauses = []

        def sleep(seconds):
            pauses.append(seconds)
            run.update(status="completed", conclusion="success")
        self.assertTrue(g.run_gateway(self.gateway(sleep=sleep), "workflow_dispatch", {"inputs": {"request_branch": ""}}, None))
        self.assertEqual((pauses, self.answer()["status"]), ([10], "SUCCEEDED"))

    def test_targeted_wake_polls_only_matching_ledger_run(self):
        self.push(self.ask())
        run = self.github.runs[0]
        run["status"] = "in_progress"
        pauses = []
        calls = []
        original_attempt = self.github.attempt

        def attempt(run_id):
            calls.append(run_id)
            return original_attempt(run_id)

        def sleep(seconds):
            pauses.append(seconds)
            run.update(status="completed", conclusion="success")

        self.github.attempt = attempt
        # A hint is never authority to query or finish an arbitrary run.
        event = {"inputs": {"request_branch": "", "wake_run_id": "999"}}
        self.assertTrue(g.run_gateway(self.gateway(sleep=sleep), "workflow_dispatch", event, None))
        self.assertEqual((pauses, calls, self.answer()["status"]), ([], [100], "RUNNING"))
        event["inputs"]["wake_run_id"] = "100"
        self.assertTrue(g.run_gateway(self.gateway(sleep=sleep), "workflow_dispatch", event, None))
        self.assertEqual((pauses, self.answer()["status"]), ([10], "SUCCEEDED"))

    def test_targeted_wake_still_collects_other_completed_runs(self):
        self.push(self.ask())
        self.github.runs[0].update(status="completed", conclusion="success")
        pauses = []
        event = {"inputs": {"request_branch": "", "wake_run_id": "999"}}
        self.assertTrue(g.run_gateway(self.gateway(sleep=pauses.append), "workflow_dispatch", event, None))
        self.assertEqual((pauses, self.answer()["status"]), ([], "SUCCEEDED"))

    def test_repeated_event_starts_nothing_new(self):
        event = self.ask()
        self.push(event)
        first = self.answer()
        self.assertTrue(self.push(event))
        self.assertEqual((len(self.github.runs), self.answer()), (1, first))

    def test_same_id_with_other_content(self):
        self.push(self.ask())
        first = self.answer()
        self.sh(self.agent, "switch", "-q", "--orphan", "away")
        self.sh(self.agent, "switch", "-q", "-C", BRANCH, "origin/main")
        self.sh(self.agent, "push", "-q", "origin", "--delete", BRANCH)
        event = self.ask(selection=dict(gameCommit=self.main, selectionCommit=self.main, revision="c"*64))
        self.assertFalse(self.push(event, resolver=lambda *a: dict(
            RESOLVED, gameCommit=self.main, selectionCommit=self.main)))
        self.assertEqual((len(self.github.runs), self.answer()), (1, first))

    def test_fork_stranger_and_bot(self):
        event = self.ask()
        for change, rights in ((dict(repository=dict(id=2, full_name="x/IceCrisis")), "write"),
                               ({}, "read"), ({}, "none"),
                               (dict(sender=dict(id=8, login="app[bot]", type="Bot")), "write")):
            self.github.rights = rights
            with self.subTest(change=change, rights=rights):
                self.assertFalse(self.push(event | change))
        self.assertEqual(self.github.runs, [])

    def test_malformed_request_is_answered_under_its_commit(self):
        event = self.ask(content='{"operation": "rm -rf"}')
        self.assertFalse(self.push(event))
        self.assertFalse(self.push(event))
        self.assertEqual(self.branch(f"refusals/{event['after']}.json")["code"], "INVALID_REQUEST_CONTRACT")
        self.assertEqual(self.github.runs, [])

    def test_unresolvable_and_switched_off(self):
        self.assertFalse(self.push(self.ask(0), resolver=lambda *a: None))
        self.assertEqual(self.answer(0)["errors"][0]["code"], "SELECTION_NOT_RESOLVED")
        with patch.dict(REGISTRY["operations"]["visual.capture"], activation="disabled"):
            self.assertFalse(self.push(self.ask(1)))
        self.assertEqual(self.answer(1)["errors"][0]["code"], "EXECUTOR_DISABLED")
        self.assertEqual(self.github.runs, [])

    @patch.dict(REGISTRY["limits"], operationActive=1)
    def test_second_request_waits_for_the_first(self):
        self.push(self.ask(0))
        self.push(self.ask(1))
        self.assertEqual(self.answer(1)["status"], "ACCEPTED")
        self.github.runs[0].update(status="completed", conclusion="failure")
        self.sweep()
        self.assertEqual(self.answer(0)["errors"][0]["code"], "DOWNSTREAM_FAILED")
        self.assertEqual((self.answer(1)["status"], len(self.github.runs)), ("QUEUED", 2))

    @patch.dict(REGISTRY["limits"], operationActive=1)
    def test_intake_reclaims_completed_reservation_without_wake(self):
        self.push(self.ask(0))
        self.github.runs[0].update(status="completed", conclusion="success")
        pauses = []
        self.assertTrue(self.push(self.ask(1), sleep=pauses.append))
        self.assertEqual(self.answer(0)["status"], "SUCCEEDED")
        self.assertEqual((self.answer(1)["status"], len(self.github.runs)), ("QUEUED", 2))
        # Only the normal dispatch correlation poll; no completion polling.
        self.assertEqual(pauses, [3])

    @patch.dict(REGISTRY["limits"], operationActive=1)
    def test_intake_does_not_cancel_or_poll_live_reservation(self):
        self.push(self.ask(0))
        self.github.runs[0]["status"] = "in_progress"
        pauses = []
        self.assertTrue(self.push(self.ask(1), sleep=pauses.append))
        self.assertEqual((self.answer(0)["status"], self.answer(1)["status"]), ("RUNNING", "ACCEPTED"))
        self.assertEqual((pauses, self.github.cancelled, len(self.github.runs)), ([], [], 1))

    def test_requests_of_one_operation_run_side_by_side(self):
        room = REGISTRY["limits"]["operationActive"]
        self.assertGreater(room, 1)
        for n in range(room + 1):
            self.push(self.ask(n))
        self.assertEqual([self.answer(n)["status"] for n in range(room + 1)], ["QUEUED"] * room + ["ACCEPTED"])

    def test_over_the_daily_number(self):
        with patch.dict(REGISTRY["limits"], maxRequestsPerDay=1):
            self.push(self.ask(0))
            self.assertFalse(self.push(self.ask(1)))
        self.assertEqual(self.answer(1)["errors"][0]["code"], "DAILY_REQUEST_LIMIT")

    def test_waits_when_github_is_busy(self):
        self.github.queue = 1000
        self.assertTrue(self.push(self.ask()))
        self.assertEqual((self.answer()["status"], self.github.runs), ("ACCEPTED", []))
        self.github.queue = 0
        self.sweep()
        self.assertEqual(self.answer()["status"], "QUEUED")

    def test_refused_start_and_lost_answer(self):
        self.push(self.ask(0), send=lambda r: (422, b""))
        self.assertEqual(self.answer(0)["status"], "ACCEPTED")  # surely not started: may try once more
        self.sweep(send=lambda r: (500, b""))
        self.assertEqual(self.answer(0)["status"], "UNKNOWN")
        self.now += timedelta(hours=1)
        self.sweep()
        self.assertEqual((self.answer(0)["status"], self.github.runs), ("UNKNOWN", []))  # never sent again
        self.now += timedelta(days=2)
        self.sweep()
        self.assertEqual(self.answer(0)["errors"][0]["code"], "RUN_NEVER_APPEARED")

    def test_green_run_with_bad_pictures_is_no_success(self):
        import evidence
        def bad(*args):
            raise evidence.EvidenceError("BACKEND_MISMATCH", "fallback")
        self.push(self.ask())
        self.github.runs[0].update(status="completed", conclusion="success")
        self.sweep(verifier=bad)
        self.assertEqual((self.answer()["status"], self.answer()["errors"][0]["code"]), ("FAILED", "BACKEND_MISMATCH"))

    def test_overdue_run_is_cancelled(self):
        self.push(self.ask())
        self.now += timedelta(hours=7)
        self.sweep()
        self.assertEqual(self.github.cancelled, [100])
        self.github.runs[0].update(status="completed", conclusion="cancelled")
        self.sweep()
        self.assertEqual(self.answer()["status"], "EXPIRED")

    def test_recovery_names_a_commit(self):
        event = self.ask()
        manual = dict(inputs=dict(request_branch=BRANCH, request_commit=event["after"]),
                      sender=event["sender"], repository=event["repository"])
        self.assertTrue(g.run_gateway(self.gateway(), "workflow_dispatch", manual, None))
        self.assertEqual(self.answer()["status"], "QUEUED")


if __name__ == "__main__":
    unittest.main()
