"""The gateway: takes requests, starts their workflows, collects the receipts.

Runs from a checkout of main (.github/workflows/remote-factory-requests.yml).
A push to a request branch brings in its requests. Every other start is a sweep:
collect finished runs, then start what is waiting. Request branches are only
read as data. State lives on the branch remote-factory/responses.
"""
from __future__ import annotations

import json
import math
import os
import re
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "remote-factory" / part) for part in ("contracts", "scheduler", "evidence")]

import dispatch_transport as transport
import security
from git_store import GitStore
from ledger import ACTIVE, TERMINAL, Blocked, CapacityBlocked, Conflict, Stale, parse, policy_of
from validate import REGISTRY

REPO_API = "https://api.github.com/repos/" + security.REPOSITORY
MAX_PAGES = 10


class GitHub:
    """Reads the API with the token of the job. The only write is a cancel."""

    def __init__(self, token):
        self.token = token

    def _open(self, path, method="GET"):
        request = Request(REPO_API + path, method=method, headers={
            "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": transport.API_VERSION})
        # Not repeated on a redirect: artifacts live on another host.
        request.add_unredirected_header("Authorization", "Bearer " + self.token)
        return urlopen(request, timeout=60)

    def get(self, path):
        with self._open(path) as response:
            return json.loads(response.read())

    def all(self, path, key):
        """Every row, or an error: half a list must never look like a whole one."""
        rows, mark = [], "&" if "?" in path else "?"
        for page in range(1, MAX_PAGES + 1):
            answer = self.get(f"{path}{mark}per_page=100&page={page}")
            rows += answer[key]
            if len(rows) >= answer["total_count"]:
                return rows
            if not answer[key]:
                break
        raise Blocked("incomplete list from GitHub")

    def permission(self, login):
        try:
            return self.get(f"/collaborators/{quote(login, safe='')}/permission")["permission"]
        except HTTPError as error:
            if error.code in (403, 404):
                return "none"
            raise

    def workflow_id(self, name):
        return self.get("/actions/workflows/" + name)["id"]

    def queued_runs(self):
        return self.get("/actions/runs?status=queued&per_page=1")["total_count"]

    def runs_since(self, workflow, when):
        since = (when - timedelta(minutes=5)).strftime("%Y-%m-%dT%H:%M:%SZ")
        query = urlencode({"event": "workflow_dispatch", "created": ">=" + since})
        return self.all(f"/actions/workflows/{workflow}/runs?{query}", "workflow_runs")

    def attempt(self, run_id):
        return self.get(f"/actions/runs/{run_id}/attempts/1")

    def jobs(self, run_id):
        return self.all(f"/actions/runs/{run_id}/attempts/1/jobs", "jobs")

    def artifacts(self, run_id):
        return self.all(f"/actions/runs/{run_id}/artifacts", "artifacts")

    def download(self, artifact, target):
        with self._open(f"/actions/artifacts/{artifact['id']}/zip") as response, target.open("xb") as out:
            left = artifact["size_in_bytes"] + 1
            while left > 0 and (block := response.read(min(1 << 20, left))):
                out.write(block)
                left -= len(block)

    def cancel(self, run_id):
        try:
            self._open(f"/actions/runs/{run_id}/cancel", "POST").close()
        except HTTPError as error:
            if error.code != 409:  # already finished
                raise


def push_of(event, event_name, github, git):
    """The push to judge: the event itself, or for recovery the commit that a
    writer names. In a recovery that writer is the one who asks."""
    if event_name == "push":
        ref, before, after = event.get("ref"), event.get("before"), event.get("after")
        forced, deleted = event.get("forced"), event.get("deleted")
    else:
        ref = "refs/heads/" + event["inputs"]["request_branch"]
        after = security.sha(event["inputs"]["request_commit"])
        security.require(security.REF.fullmatch(ref) is not None, "INVALID_REQUEST_REF")
        fetch(git, ref)
        before = git.run("rev-parse", "--verify", after + "^").decode().strip()
        forced = deleted = False
    sender, repository = event.get("sender") or {}, event.get("repository") or {}
    login = sender.get("login")
    known = isinstance(login, str) and sender.get("type") == "User"
    return security.Push(repository.get("id"), repository.get("full_name"), ref, before, after,
                         sender.get("id"), login, sender.get("type"),
                         github.permission(login) if known else "none", "push", forced, deleted)


def fetch(git, ref):
    git.run("fetch", "--no-tags", "origin", f"+{ref}:refs/remotes/origin/{ref.removeprefix('refs/heads/')}")


def resolve(raw, operation, main):
    """Turn "Frost at this commit" into hashes, with the adapter of the component."""
    adapter = REGISTRY["operations"][operation]["resolver"]
    done = subprocess.run(["node", str(ROOT / "remote-factory" / "adapters" / adapter), main],
                          cwd=ROOT, input=raw, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=600)
    if done.returncode:
        print("resolver: " + re.sub(r"[^\x20-\x7e]", " ", done.stderr.decode("utf-8", "replace"))[-600:])
        return None
    return json.loads(done.stdout)["resolved"]


class Gateway:
    def __init__(self, github, store, git, main, *, resolver=resolve, send=None, verifier=None,
                 clock=lambda: datetime.now(timezone.utc), sleep=time.sleep):
        self.github, self.store, self.git, self.main = github, store, git, main
        self.resolver, self.send, self.verifier = resolver, send, verifier
        self.clock, self.sleep = clock, sleep
        self.policy = policy_of(REGISTRY)
        self.log = []
        self.woken = False
        self.wake_run_id = None  # optional, untrusted polling hint; never a source of authority

    def say(self, text):
        self.log.append(text)
        print(text)

    def change(self, action):
        """One ledger transaction; tried again only when another worker was first."""
        for turn in range(6):
            try:
                return self.store.transact(self.clock(), action, self.policy)
            except Stale:
                if turn == 5:
                    raise
                self.sleep(1 + 2 * turn)

    # Intake

    def intake(self, event, event_sha):
        """True if every request of this push has been taken in."""
        if event.ref and security.REF.fullmatch(event.ref) and event.after != security.ZERO and not event.deleted:
            fetch(self.git, event.ref)
        decision = security.preflight(self.git, self.main, event, event_sha)
        actor = {"login": event.sender_login, "id": event.sender_id, "kind": event.sender_kind}
        if not decision.accepted:
            self.say(f"Refused: {decision.code}")
            # Only somebody who may write here gets an answer in the ledger.
            if event.actor_permission in ("admin", "maintain", "write") and decision.ref and decision.after not in (None, security.ZERO):
                self.store.initialise()
                self.change(lambda s: s.refuse(decision.after, decision.ref, decision.code, actor))
            return False
        self.store.initialise()
        good = True
        for candidate in decision.candidates:
            raw = self.git.blob(candidate.blob)
            operation = json.loads(raw)["operation"]
            where = (raw, event.ref.removeprefix("refs/heads/"), candidate.path, candidate.request_commit, actor)
            try:
                security.authorize_execution(operation)
                resolved = self.resolver(raw, operation, self.main)
                if resolved is None:
                    raise security.Denied("SELECTION_NOT_RESOLVED")
                answer = self.change(lambda s: s.admit(*where, resolved))
            except security.Denied as error:
                code = str(error)
                answer = self.change(lambda s: s.reject(*where, code))
            except Blocked as error:
                print(error)
                answer = self.change(lambda s: s.reject(*where, "NOT_ADMISSIBLE"))
            if answer.get("conflict"):
                self.say(f"{candidate.request_id}: refused, this ID was used before with other content")
                good = False
            else:
                self.report(answer)
                good &= answer["status"] != "REJECTED"
        return good

    def report(self, response):
        errors = ", ".join(e["code"] for e in response["errors"])
        runs = " ".join(f"https://github.com/{security.REPOSITORY}/actions/runs/{r['runId']}" for r in response["runs"])
        self.say(" ".join(filter(None, (f"{response['requestId']}: {response['status']}", errors, runs))))

    # Start

    def start_waiting(self):
        """Attempt admission once; return whether active reservations blocked work."""
        capacity_blocked = False
        _, state = self.store.read()
        waiting = sorted((r["acceptedAt"], key) for key, r in state["records"].items()
                         if r["response"]["status"] == "ACCEPTED")
        if not waiting:
            return False
        queued = self.github.queued_runs()
        room = queued <= self.policy["maxQueuedRuns"]
        for _, key in waiting:
            operation = state["records"][key]["response"]["operation"]
            try:
                security.authorize_execution(operation)
                number = self.github.workflow_id(transport.workflow_of(operation))
                # Not through change(): if this push is not confirmed, somebody else
                # may hold the reservation, and then nothing may be sent from here.
                attempt = self.store.transact(self.clock(), lambda s: s.reserve(
                    key, mandatory_ci_available=room, trusted_main=self.main, workflow_id=number), self.policy)
            except (Blocked, Conflict, security.Denied) as error:
                capacity_blocked |= isinstance(error, CapacityBlocked)
                self.say(f"{key}: waits, {error} ({queued} runs in the queue of GitHub)")
                continue
            if "intent" in attempt:
                self.launch(key, attempt)
            else:
                self.report(attempt)
        return capacity_blocked

    def launch(self, key, attempt):
        _, state = self.store.read()
        response = state["records"][key]["response"]
        status, hint = transport.send_once(attempt["intent"], response, self.github.token, self.send)
        self.say(f"{key}: asked GitHub to start {attempt['workflow']}, answer {status}")
        if 400 <= status < 500 and status not in (408, 429):
            self.report(self.change(lambda s: s.definitely_not_sent(key, attempt["fence"])))
            return
        for pause in (3, 5, 10, 20, 30):
            self.sleep(pause)
            if self.find_run(key, attempt, hint)["status"] != "UNKNOWN":
                return
        self.say(f"{key}: run not found yet, a later sweep looks again")

    def find_run(self, key, attempt, hint=None):
        runs = self.github.runs_since(attempt["workflow"], parse(attempt["intentAt"]))
        response = self.change(lambda s: s.reconcile(key, attempt["fence"], runs, hint))
        if response["status"] != "UNKNOWN":
            self.report(response)
        return response

    # Collect

    def collect(self):
        _, state = self.store.read()
        if any(r["response"]["status"] not in TERMINAL for r in state["records"].values()):
            for lane in ("reconciliation", "admission"):  # marks what is overdue
                self.change(lambda s: s.recovery_batch(lane=lane, limit=128))
        _, state = self.store.read()
        good = True
        for key, record in sorted(state["records"].items()):
            if record["response"]["status"] not in ACTIVE:
                continue
            try:
                self.collect_one(key, record)
            except (Blocked, Conflict, OSError, subprocess.SubprocessError) as error:
                # One bad request must not keep the others waiting.
                self.say(f"{key}: not collected, {type(error).__name__}: {error}")
                good = False
        return good

    def collect_one(self, key, record):
        attempt = record["attempts"][-1]
        fence = attempt["fence"]
        if attempt["runId"] is None:
            if self.find_run(key, attempt)["status"] == "UNKNOWN":
                age = (self.clock() - parse(attempt["intentAt"])).total_seconds()
                if age >= self.policy["abandonSeconds"]:
                    self.report(self.change(lambda s: s.abandon(key, fence)))
                return
            _, state = self.store.read()
            record = state["records"][key]
            attempt = record["attempts"][-1]
        run = self.github.attempt(attempt["runId"])
        # Only the notifying run may need to finish its final wake job. Legacy
        # unlabelled dispatches keep the bounded polling fallback.
        poll = self.woken and (self.wake_run_id is None or self.wake_run_id == str(attempt["runId"]))
        for _ in range(3):
            if not poll or run["status"] == "completed":
                break
            self.sleep(10)
            run = self.github.attempt(attempt["runId"])
        if run["status"] != "completed":
            if record["cancelRequested"] or record["expirationRequested"]:
                self.github.cancel(attempt["runId"])
                self.say(f"{key}: took too long, run cancelled")
            elif run["status"] == "in_progress":
                self.report(self.change(lambda s: s.running(key, fence)))
            return
        response = self.change(lambda s: s.running(key, fence))
        artifacts = self.github.artifacts(run["id"])
        common = dict(run_id=run["id"], run_attempt=1,
                      runner_minutes=sum(map(minutes, self.github.jobs(run["id"]))),
                      artifact_bytes=sum(a["size_in_bytes"] for a in artifacts))
        if run["conclusion"] == "success":
            result = self.verified(record, response, run, artifacts)
        else:
            cancelled = run["conclusion"] == "cancelled"
            result = dict(outcome="CANCELLED" if cancelled else "FAILED")
        self.report(self.change(lambda s: s.finish(key, fence, **common, **result)))

    def verified(self, record, response, run, artifacts):
        """Success is a set of original pictures that check out, not a green run."""
        import evidence
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            request = json.dumps(record["request"]).encode()
            try:
                verify = self.verifier or evidence.verify_operation
                summary, files = verify(response, request, run, artifacts, folder, self.github.download)
            except (ValueError, KeyError, TypeError) as error:
                print(f"evidence: {type(error).__name__}: {error}")
                return dict(outcome="FAILED", error=getattr(error, "code", "EVIDENCE_INVALID"))
        return dict(outcome="SUCCEEDED", evidence=summary, artifacts=files, limitations=[
            "Drawn by a software graphics adapter; says nothing about speed on a graphics card.",
            "The files were checked by a program; nobody has judged the pictures yet."])


def minutes(job):
    if not job.get("started_at") or not job.get("completed_at") or job.get("conclusion") == "skipped":
        return 0
    return max(1, math.ceil((parse(job["completed_at"]) - parse(job["started_at"])).total_seconds() / 60))


def run_gateway(gateway, event_name, event, event_sha):
    recovery = event_name == "workflow_dispatch" and (event.get("inputs") or {}).get("request_branch")
    if event_name == "push" or recovery:
        push = push_of(event, event_name, gateway.github, gateway.git)
        good = gateway.intake(push, event_sha if event_name == "push" else push.after)
        if not good:
            return False
    else:
        gateway.woken = event_name == "workflow_dispatch"
        hint = (event.get("inputs") or {}).get("wake_run_id") if gateway.woken else None
        gateway.wake_run_id = hint if isinstance(hint, str) and re.fullmatch(r"[1-9][0-9]{0,19}", hint) else None
        gateway.store.initialise()
        good = gateway.collect()
    blocked = gateway.start_waiting()
    if blocked and (event_name == "push" or recovery):
        # A completed capture may still hold a reservation while its wake job
        # waits for a runner. Reconcile once, without polling, then retry normal
        # admission using fresh ledger state and the same capacity guards.
        # Never retry an uncertain dispatch; only ACCEPTED records are eligible.
        gateway.say("Admission blocked by active reservations; checking completed runs once")
        good = gateway.collect() and good
        gateway.start_waiting()
    return good


def main():
    if not any(op["activation"] == "enabled" for op in REGISTRY["operations"].values()):
        raise SystemExit("The gateway is switched off in operations.json")
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes())
    name = os.environ["GITHUB_EVENT_NAME"]
    git, store = security.Git(ROOT), GitStore(ROOT)
    head = security.sha(git.run("rev-parse", "HEAD").decode().strip())
    gateway = Gateway(GitHub(os.environ["GH_TOKEN"]), store, git, head)
    try:
        good = run_gateway(gateway, name, event, os.environ["GITHUB_SHA"])
    except security.Denied as error:
        gateway.say(f"Refused: {error}")
        good = False
    finally:
        store.close()
        if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
            with open(summary, "a", encoding="utf-8") as out:
                out.write("## Remote Execution Factory\n\n" + ("\n".join("- " + line for line in gateway.log) or "- Nothing to do") + "\n")
    raise SystemExit(0 if good else 1)


if __name__ == "__main__":
    main()
