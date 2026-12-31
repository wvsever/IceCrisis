import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

from ledger import Scheduler, initial, Conflict, Blocked
from git_store import GitStore, BRANCH, STATE, encode

NOW = datetime(2026, 12, 31, 8, 1, tzinfo=timezone.utc)
REQUEST = json.loads((Path(__file__).resolve().parents[1] / "contracts/examples/visual-capture.request.json").read_text())
ACTOR = {"id": 7, "login": "fixture", "kind": "User"}
RESOLVED = {"gameCommit": "a"*40, "selectionCommit": "b"*40, "revision": "c"*64,
            "glbSha256": "d"*64, "levelsSha256": "e"*64}
POLICY = dict(globalActive=1, operationActive=1, gameActive=1, dailyMinutes=20,
              artifactBytes=100, reserveMinutes=10, reserveBytes=50, maxAttempts=2,
              maxAgeSeconds=3600, attemptTimeoutSeconds=600)
KEY = REQUEST["requestId"]
WORKFLOW = "arctic-leap-visual-playtesting.yml"
MAIN = "f"*40


def run(s, key, run_id, **changes):
    plan = s.record(key)["attempts"][-1]["dispatchPlan"]
    return dict(display_title=plan["expectedRunName"], event="workflow_dispatch",
                head_branch="main", head_sha=plan["trustedMainCommit"],
                path=".github/workflows/" + WORKFLOW, id=run_id, run_attempt=1) | changes


def bind(s, key, fence, run_id):
    return s.reconcile(key, fence, [run(s, key, run_id)])


def admit(s, request=REQUEST, actor=ACTOR):
    return s.admit(json.dumps(request).encode(), "remote-factory/requests/" + request["sessionId"],
                   "factory-requests/" + request["requestId"] + ".json", "a"*40, actor, RESOLVED)


class LedgerTests(unittest.TestCase):
    def setUp(self):
        self.state = initial()
        self.s = Scheduler(self.state, NOW, POLICY)
        admit(self.s)

    def reserve(self):
        return self.s.reserve(KEY, mandatory_ci_available=True, trusted_main=MAIN)["fence"]

    def test_duplicate_and_substitution(self):
        seq = self.state["revision"]
        self.assertEqual(admit(self.s)["status"], "ACCEPTED")
        self.assertEqual(self.state["revision"], seq)
        other = dict(REQUEST, baseCommit="f"*40)
        self.assertTrue(admit(self.s, other)["conflict"])
        self.assertEqual(self.s.record(KEY)["response"]["status"], "ACCEPTED")

    def test_disabled_and_ci_capacity(self):
        with self.assertRaises(Blocked):
            Scheduler(self.state, NOW).reserve(KEY, mandatory_ci_available=True, trusted_main=MAIN)
        with self.assertRaises(Blocked):
            self.s.reserve(KEY, mandatory_ci_available=False, trusted_main=MAIN)

    def test_interrupted_and_ambiguous_never_retry(self):
        fence = self.reserve()
        restarted = Scheduler(self.state, NOW + timedelta(hours=2), POLICY)
        self.assertEqual(restarted.recover()[0]["action"], "RECONCILE")
        with self.assertRaises(Conflict):
            restarted.reserve(KEY, mandatory_ci_available=True, trusted_main=MAIN)
        bind(restarted, KEY, fence, 1)
        self.assertEqual(restarted.recover()[0]["action"], "CANCEL_AND_RECONCILE")

    def test_bounded_presend_retry_and_fencing(self):
        old = self.reserve()
        self.s.definitely_not_sent(KEY, old)
        new = self.reserve()
        self.assertNotEqual(old, new)
        with self.assertRaises(Conflict):
            bind(self.s, KEY, old, 1)
        self.s.definitely_not_sent(KEY, new)
        self.assertEqual(self.s.reserve(KEY, mandatory_ci_available=True, trusted_main=MAIN)["status"], "FAILED")

    def test_capacity_and_cancel(self):
        fence = self.reserve()
        other = dict(REQUEST, requestId="rf-00000000-0000-4000-8000-000000000001")
        admit(self.s, other)
        with self.assertRaises(Blocked):
            self.s.reserve(other["requestId"], mandatory_ci_available=True, trusted_main=MAIN)
        with self.assertRaises(Blocked):
            self.s.cancel(KEY, actor_id=8, session_id=REQUEST["sessionId"])
        self.s.cancel(KEY, actor_id=7, session_id=REQUEST["sessionId"])
        # Reconciliation takes priority, regardless of same-second ID order.
        def actions():
            work = self.s.recover()
            self.assertEqual(len(work), 2)
            return {item["requestId"]: item["action"] for item in work}
        self.assertEqual(actions(), {KEY: "RECONCILE", other["requestId"]: "ADMIT_EXECUTION"})
        self.assertEqual(self.s.recover()[0]["requestId"], KEY)
        bind(self.s, KEY, fence, 42)
        self.assertEqual(actions(), {KEY: "CANCEL_AND_RECONCILE",
                                     other["requestId"]: "ADMIT_EXECUTION"})
        self.assertEqual(self.s.finish(KEY, fence, run_id=42, run_attempt=1, outcome="CANCELLED",
                                       runner_minutes=20, artifact_bytes=1)["status"], "CANCELLED")
        with self.assertRaises(Blocked):
            self.s.reserve(other["requestId"], mandatory_ci_available=True, trusted_main=MAIN)

    def test_persisted_plan_and_workflow_change(self):
        f = self.reserve()
        restarted = Scheduler(self.state, NOW + timedelta(seconds=5), POLICY)
        expected = run(restarted, KEY, 17)
        self.assertEqual(restarted.reconcile(KEY, f, [dict(expected, head_sha="0"*40)])["status"], "UNKNOWN")
        self.assertEqual(restarted.reconcile(KEY, f, [])["status"], "UNKNOWN")
        with self.assertRaises(Blocked):
            restarted.reconcile(KEY, f, [expected, dict(expected, id=18)])
        with self.assertRaises(Blocked):
            restarted.reconcile(KEY, f, [dict(expected, run_attempt=2)])
        self.assertEqual(restarted.reconcile(KEY, f, [expected])["status"], "QUEUED")
        self.assertEqual(restarted.reconcile(KEY, f, [expected])["status"], "QUEUED")

    def test_bounded_recovery_lanes(self):
        self.reserve()
        for n in range(3):
            admit(self.s, dict(REQUEST, requestId=f"rf-00000000-0000-4000-8000-{n:012d}"))
        first = self.s.recovery_batch(lane="admission", limit=2)
        second = self.s.recovery_batch(lane="admission", limit=2, after=first["nextCursor"])
        self.assertEqual(len(first["work"]), 2)
        self.assertEqual(len(second["work"]), 1)
        self.assertIsNone(second["nextCursor"])
        self.assertEqual(self.s.recovery_batch(lane="reconciliation")["work"][0]["requestId"], KEY)

    def test_future_and_changed_commit(self):
        with self.assertRaises(Blocked):
            admit(self.s, dict(REQUEST, createdAt="2027-01-01T00:00:00Z"))
        changed = self.s.admit(json.dumps(REQUEST).encode(),
            "remote-factory/requests/" + REQUEST["sessionId"],
            "factory-requests/" + KEY + ".json", "b"*40, ACTOR, RESOLVED)
        self.assertTrue(changed["conflict"])

    def test_evidence_and_terminal_immutability(self):
        f = self.reserve()
        bind(self.s, KEY, f, 123)
        self.s.running(KEY, f)
        with self.assertRaises(Blocked):
            self.s.finish(KEY, f, run_id=123, run_attempt=1, outcome="SUCCEEDED",
                          runner_minutes=2, artifact_bytes=0)
        p = self.s.finish(KEY, f, run_id=123, run_attempt=1, outcome="FAILED",
                          runner_minutes=2, artifact_bytes=0)
        self.assertEqual(p["status"], "FAILED")
        self.assertEqual(admit(self.s), p)
        with self.assertRaises(Conflict):
            self.s.running(KEY, f)


class GitTests(unittest.TestCase):
    def test_atomic_projection_and_competing_parent(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            bare = root / "bare"
            repo = root / "repo"
            def git(cwd, *args):
                return subprocess.run(["git", *args], cwd=cwd, check=True,
                                      stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout
            git(root, "init", "--bare", str(bare))
            git(root, "init", str(repo))
            git(repo, "config", "user.name", "test")
            git(repo, "config", "user.email", "test@example.invalid")
            (repo / STATE).parent.mkdir()
            (repo / STATE).write_bytes(encode(initial()))
            git(repo, "add", STATE)
            git(repo, "commit", "-m", "init")
            git(repo, "remote", "add", "origin", str(bare))
            git(repo, "push", "origin", "HEAD:" + BRANCH)
            a, b = GitStore(repo), GitStore(repo)
            a.transact(NOW, admit, POLICY)
            stale = b.read()
            a.transact(NOW, lambda s: s.reserve(KEY, mandatory_ci_available=True, trusted_main=MAIN), POLICY)
            with patch.object(b, "read", return_value=stale):
                with self.assertRaises(Conflict):
                    b.transact(NOW, lambda s: s.reserve(KEY, mandatory_ci_available=True, trusted_main=MAIN), POLICY)
            tip, state = b.read()
            self.assertEqual(len(state["records"][KEY]["attempts"]), 1)
            self.assertEqual(json.loads(git(repo, "show", tip+":responses/"+KEY+".json"))["status"], "UNKNOWN")
            self.assertEqual(len(git(repo, "ls-tree", "-r", "--name-only", tip, "--", "events").splitlines()), 2)
            a.close()
            b.close()


if __name__ == "__main__":
    unittest.main()
