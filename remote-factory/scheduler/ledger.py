"""The life of a request, from acceptance to receipt. No network here.

Every change is one transaction on the response branch; after an uncertain
commit the caller reads again. The gateway supplies who asked, what the request
resolves to, and what GitHub says about the run.
"""
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
import re
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "contracts"))
from validate import validate_request, validate_response, REGISTRY
from dispatch_transport import prepare, reconcile as match, RouteError

TERMINAL = frozenset(("SUCCEEDED", "FAILED", "REJECTED", "CANCELLED", "EXPIRED"))
ACTIVE = frozenset(("QUEUED", "RUNNING", "UNKNOWN"))
SHA = re.compile(r"[0-9a-f]{40}\Z")
DIGEST = re.compile(r"[0-9a-f]{64}\Z")


class Conflict(RuntimeError):
    pass


class Stale(Conflict):
    """Another worker wrote first. Nothing of this transaction is stored."""


class Blocked(RuntimeError):
    pass


class CapacityBlocked(Blocked):
    """Existing active reservations prevent dispatch; collection may free room."""


def stamp(now):
    if now.tzinfo is None:
        raise ValueError("UTC-aware clock required")
    return now.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def policy_of(registry):
    return {**registry["limits"],
            "budget": {name: op["budget"] for name, op in registry["operations"].items()}}


def component(operation):
    return REGISTRY["operations"][operation]["component"]


def initial():
    return {"version": 1, "revision": 0, "records": {}}


class Scheduler:
    """Pure mutations on a private snapshot. Persist using store.transact().

    The policy is `limits` of the registry plus the budget of each operation,
    see policy_of(). Without a policy nothing can be started.
    """
    def __init__(self, state, now, policy=None):
        if state["version"] != 1:
            raise Blocked("unsupported ledger version")
        self.state, self.now, self.policy = state, now, policy
        self.events = []

    def record(self, key):
        return self.state["records"][key]

    def _event(self, rec, kind, status=None, error=None):
        p = rec["response"]
        if p["status"] in TERMINAL:
            raise Conflict("terminal response is immutable")
        if status:
            p["status"] = status
        if error is not None:
            p["errors"] = [{"code": error, "message": error.replace("_", " ").lower()}]
        elif p["status"] not in ("UNKNOWN", "FAILED", "REJECTED"):
            p["errors"] = []
        p["sequence"] += 1
        p["updatedAt"] = stamp(self.now)
        validate_response(p)
        self.state["revision"] += 1
        self.events.append((p["requestId"], p["sequence"], {
            "version": 1, "type": kind, "ledgerRevision": self.state["revision"],
            "at": stamp(self.now), "record": deepcopy(rec)}))
        return deepcopy(p)

    def admit(self, raw, branch, path, commit, actor, resolved):
        request, digest = validate_request(raw, branch, path)
        key = request["requestId"]
        if not SHA.fullmatch(commit):
            raise ValueError("immutable request commit required")
        if not actor or not resolved:
            raise Blocked("verified actor and immutable resolution required")
        if (parse(request["createdAt"]) - self.now).total_seconds() > 300:  # clocks differ a little
            raise Blocked("request timestamp is in the future")
        if "selection" in request["parameters"] and any(
                resolved.get(k) != v for k, v in request["parameters"]["selection"].items()):
            raise Blocked("resolved selection differs from requested selection")
        if key in self.state["records"]:
            rec = self.record(key)
            p = rec["response"]
            if (p["requestSha256"] != digest or p["actor"] != actor
                    or rec["requestCommit"] != commit):
                # Preserve the canonical receipt even for a terminal request.
                self.state["revision"] += 1
                self.events.append((key, None, {"version": 1, "type": "IDENTITY_CONFLICT",
                    "ledgerRevision": self.state["revision"], "at": stamp(self.now),
                    "observedDigest": digest, "actorId": actor["id"], "commit": commit}))
                return {"conflict": True, "requestId": key}
            return deepcopy(p)
        if self.policy is not None and sum(
                (self.now - parse(rec["acceptedAt"])).total_seconds() < 86400
                for rec in self.state["records"].values()
                if rec["response"]["status"] != "REJECTED") >= self.policy["maxRequestsPerDay"]:
            return self._reject(request, digest, commit, actor, resolved, "DAILY_REQUEST_LIMIT")
        rec = self._new(request, digest, commit, actor, resolved)
        self._event(rec, "ADMITTED", "ACCEPTED")
        return deepcopy(rec["response"])

    def reject(self, raw, branch, path, commit, actor, code):
        """A well-formed request that cannot be carried out. It keeps its ID."""
        request, digest = validate_request(raw, branch, path)
        if request["requestId"] in self.state["records"]:
            return deepcopy(self.record(request["requestId"])["response"])
        return self._reject(request, digest, commit, actor, None, code)

    def refuse(self, commit, branch, code, actor):
        """A push that is no valid request: there is no ID to answer under, so
        the answer is filed under the commit."""
        self.state["revision"] += 1
        self.events.append((commit, "refusal", {"version": 1, "type": "REFUSED", "code": code,
            "ledgerRevision": self.state["revision"], "at": stamp(self.now),
            "branch": branch, "commit": commit, "actor": deepcopy(actor)}))

    def _reject(self, request, digest, commit, actor, resolved, code):
        rec = self._new(request, digest, commit, actor, resolved)
        return self._event(rec, "REJECTED", "REJECTED", code)

    def _new(self, request, digest, commit, actor, resolved):
        key = request["requestId"]
        p = {"schemaVersion": "1.0.0", "requestId": key, "sessionId": request["sessionId"],
             "operation": request["operation"], "requestSha256": digest, "actor": deepcopy(actor),
             "parameters": deepcopy(request["parameters"]), "resolved": deepcopy(resolved),
             "status": "REQUESTED", "createdAt": request["createdAt"], "updatedAt": stamp(self.now),
             "sequence": 0, "runs": [], "artifacts": [], "errors": [], "limitations": [], "evidence": None}
        rec = {"response": p, "request": deepcopy(request), "requestCommit": commit, "acceptedAt": stamp(self.now),
               "attempts": [], "cancelRequested": False, "expirationRequested": False}
        self.state["records"][key] = rec
        return rec

    def _limits(self):
        p = self.policy
        fields = ("globalActive", "operationActive", "gameActive", "dailyMinutes",
                  "artifactBytes", "artifactDays", "maxAttempts", "maxRequestsPerDay",
                  "maxAgeSeconds", "attemptTimeoutSeconds", "abandonSeconds")
        if not p or any(type(p.get(k)) is not int or p[k] <= 0 for k in fields):
            raise Blocked("no qualified resource policy")
        return p

    def _attempts(self):
        for rec in self.state["records"].values():
            for a in rec["attempts"]:
                yield rec, a

    def _current(self, key, fence):
        rec = self.record(key)
        if rec["response"]["status"] in TERMINAL:
            raise Conflict("terminal")
        if not rec["attempts"] or rec["attempts"][-1]["fence"] != fence:
            raise Conflict("stale fence")
        a = rec["attempts"][-1]
        if a["endedAt"] is not None:
            raise Conflict("closed attempt")
        return rec, a

    def reserve(self, key, *, mandatory_ci_available, trusted_main, workflow_id):
        """Persist intent BEFORE external dispatch. Returned fence is single-use
        by the winning transaction; never dispatch from a reread/recovery."""
        p = self._limits()
        rec = self.record(key)
        response = rec["response"]
        if response["status"] != "ACCEPTED" or rec["cancelRequested"] or rec["expirationRequested"]:
            raise Conflict("not dispatchable")
        if (self.now - parse(response["createdAt"])).total_seconds() >= p["maxAgeSeconds"]:
            return self._event(rec, "STALE_BEFORE_DISPATCH", "EXPIRED")
        if mandatory_ci_available is not True:
            raise Blocked("mandatory CI capacity unavailable or unknown")
        if len(rec["attempts"]) >= p["maxAttempts"]:
            return self._event(rec, "ATTEMPTS_EXHAUSTED", "FAILED", "ATTEMPTS_EXHAUSTED")
        active = [(r, a) for r, a in self._attempts() if a["endedAt"] is None]
        if (len(active) >= p["globalActive"]
                or sum(r["response"]["operation"] == response["operation"] for r, _ in active) >= p["operationActive"]
                or sum(component(r["response"]["operation"]) == component(response["operation"]) for r, _ in active) >= p["gameActive"]):
            raise CapacityBlocked("concurrency capacity exhausted")
        # Minutes count for a day, bytes until GitHub has deleted the artifacts.
        # An unresolved intent keeps its whole reservation.
        budget = p["budget"][response["operation"]]
        minutes = byte_count = 0
        for _, a in self._attempts():
            if a["endedAt"] is None:
                minutes += a["reservedMinutes"]
                byte_count += a["reservedBytes"]
            else:
                age = (self.now - parse(a["endedAt"])).total_seconds()
                if age < 86400:
                    minutes += a["runnerMinutes"]
                if age < 86400 * p["artifactDays"]:
                    byte_count += a["artifactBytes"]
        if minutes + budget["minutes"] > p["dailyMinutes"] or byte_count + budget["bytes"] > p["artifactBytes"]:
            raise Blocked("resource budget exhausted")
        # The whole intent is stored in the same commit as the reservation.
        # Recovery reads it back and never computes it again.
        fence = uuid.uuid4().hex
        intent = prepare(response, fence, trusted_main, workflow_id)
        a = {"intent": intent, "fence": fence, "ordinal": len(rec["attempts"]) + 1,
             "workflow": intent["workflow"],
             "intentAt": stamp(self.now), "startedAt": None, "endedAt": None,
             "runId": None, "runAttempt": None, "reservedMinutes": budget["minutes"],
             "reservedBytes": budget["bytes"], "runnerMinutes": None,
             "artifactBytes": None, "outcome": None}
        rec["attempts"].append(a)
        # UNKNOWN from the moment intent is committed, including crash before
        # HTTP call. Absence of a run is NOT proof that it was not dispatched.
        self._event(rec, "DISPATCH_INTENT", "UNKNOWN", "DISPATCH_UNRECONCILED")
        return deepcopy(a)

    def reconcile(self, key, fence, runs, hint=None):
        """Find the run of a stored intent in the complete list of runs since then.

        No match does not prove that nothing was started.
        """
        rec, a = self._current(key, fence)
        try:
            binding = match(a["intent"], runs, hint)
        except RouteError as exc:
            raise Blocked("ambiguous or invalid run correlation") from exc
        if binding is None:
            return deepcopy(rec["response"])
        return self._bind(key, fence, workflow=binding["workflow"],
                          run_id=binding["runId"], run_attempt=binding["runAttempt"])

    def abandon(self, key, fence):
        """No run appeared in a complete list, long after GitHub would have made
        one. Ends the request, so that it does not hold its place forever."""
        rec, a = self._current(key, fence)
        if a["runId"] is not None:
            raise Conflict("run bound")
        if (self.now - parse(a["intentAt"])).total_seconds() < self._limits()["abandonSeconds"]:
            raise Blocked("too early to give up")
        a.update(endedAt=stamp(self.now), runnerMinutes=0, artifactBytes=0, outcome="ABANDONED")
        return self._event(rec, "ABANDONED", "FAILED", "RUN_NEVER_APPEARED")

    def _bind(self, key, fence, *, workflow, run_id, run_attempt):
        rec, a = self._current(key, fence)
        if workflow != a["workflow"] or type(run_id) is not int or run_id < 1 or type(run_attempt) is not int or run_attempt < 1:
            raise Conflict("invalid provider correlation")
        if a["runId"] is not None:
            if (a["runId"], a["runAttempt"]) == (run_id, run_attempt):
                return deepcopy(rec["response"])
            raise Conflict("conflicting run identity")
        if any(other["runId"] == run_id for _, other in self._attempts()):
            raise Conflict("run already bound")
        a.update(runId=run_id, runAttempt=run_attempt)
        rec["response"]["runs"].append({"workflow": workflow, "runId": run_id, "attempt": run_attempt})
        return self._event(rec, "RUN_BOUND", "QUEUED")

    def running(self, key, fence):
        rec, a = self._current(key, fence)
        if a["runId"] is None:
            raise Conflict("unbound run")
        if a["startedAt"] is not None:
            return deepcopy(rec["response"])
        a["startedAt"] = stamp(self.now)
        return self._event(rec, "RUN_STARTED", "RUNNING")

    def definitely_not_sent(self, key, fence):
        """Only for a trusted adapter's positive pre-send proof, never HTTP
        timeout, missing list results, or a stale/expired worker lease."""
        rec, a = self._current(key, fence)
        if a["runId"] is not None:
            raise Conflict("run bound")
        a.update(endedAt=stamp(self.now), runnerMinutes=0, artifactBytes=0, outcome="NOT_SENT")
        status = "CANCELLED" if rec["cancelRequested"] else "EXPIRED" if rec["expirationRequested"] else "ACCEPTED"
        return self._event(rec, "PROVED_NOT_SENT", status)

    def cancel(self, key, *, actor_id, session_id):
        rec = self.record(key)
        p = rec["response"]
        if (actor_id, session_id) != (p["actor"]["id"], p["sessionId"]):
            raise Blocked("cancellation principal mismatch")
        if p["status"] in TERMINAL or rec["cancelRequested"]:
            return deepcopy(p)
        rec["cancelRequested"] = True
        status = "CANCELLED" if p["status"] == "ACCEPTED" else None
        return self._event(rec, "CANCEL_REQUESTED", status)

    def expire(self, key):
        rec = self.record(key)
        p = rec["response"]
        if p["status"] in TERMINAL or rec["expirationRequested"]:
            return deepcopy(p)
        limits = self._limits()
        overdue = (self.now - parse(p["createdAt"])).total_seconds() >= limits["maxAgeSeconds"]
        if rec["attempts"] and rec["attempts"][-1]["endedAt"] is None:
            overdue |= (self.now - parse(rec["attempts"][-1]["intentAt"])).total_seconds() >= limits["attemptTimeoutSeconds"]
        if not overdue:
            return deepcopy(p)
        rec["expirationRequested"] = True
        return self._event(rec, "EXPIRATION_REQUESTED", "EXPIRED" if p["status"] == "ACCEPTED" else None)

    def recovery_batch(self, *, lane="all", limit=32, after=None):
        """Bound each batch and separate admission from reconciliation.

        Cursor is the last scanned request ID; use a stable ledger snapshot
        for a full pass and restart at the beginning on a later pass.
        A missing cursor (e.g. concurrent state changes) fails closed.
        """
        if lane not in ("all", "admission", "reconciliation") or type(limit) is not int or not 1 <= limit <= 128:
            raise ValueError("invalid recovery batch")
        candidates = sorted(self.state["records"])
        if after is not None:
            if after not in self.state["records"]:
                raise Conflict("unknown recovery cursor")
            candidates = [key for key in candidates if key > after]
        selected = []
        for key in candidates:
            rec = self.record(key)
            status = rec["response"]["status"]
            if status in TERMINAL:
                continue
            if lane == "admission" and status != "ACCEPTED":
                continue
            if lane == "reconciliation" and status not in ACTIVE:
                continue
            selected.append(key)
            if len(selected) > limit:
                break
        work = []
        for key in selected[:limit]:
            rec = self.record(key)
            if self.policy is not None:
                self.expire(key)
            status = rec["response"]["status"]
            if status in TERMINAL:
                continue
            if status == "ACCEPTED":
                work.append({"requestId": key, "action": "ADMIT_EXECUTION"})
            elif rec["attempts"]:
                a = rec["attempts"][-1]
                action = "RECONCILE" if a["runId"] is None else "COLLECT"
                if a["runId"] is not None and (rec["cancelRequested"] or rec["expirationRequested"]):
                    action = "CANCEL_AND_RECONCILE"
                work.append({"requestId": key, "action": action, "attempt": deepcopy(a)})
        # Reconciliation frees reservations before optional new work. Independent
        # lanes should each be serviced; a stuck UNKNOWN must not starve others.
        work.sort(key=lambda item: (item["action"] == "ADMIT_EXECUTION",
                                    self.record(item["requestId"])["acceptedAt"], item["requestId"]))
        return {"work": work, "nextCursor": selected[limit - 1] if len(selected) > limit else None}

    def recover(self):
        """Compatibility helper for a single bounded batch."""
        return self.recovery_batch()["work"]

    def finish(self, key, fence, *, run_id, run_attempt, outcome, runner_minutes,
               artifact_bytes, artifacts=(), evidence=None, error="DOWNSTREAM_FAILED",
               limitations=()):
        """Collector must verify exact run, attempt and original evidence.
        No retry after external execution in v1; even failure may have effects."""
        rec, a = self._current(key, fence)
        if a["runId"] is None or (a["runId"], a["runAttempt"]) != (run_id, run_attempt):
            raise Conflict("wrong run or attempt")
        if outcome not in ("SUCCEEDED", "FAILED", "CANCELLED") or any(
                type(n) is not int or n < 0 for n in (runner_minutes, artifact_bytes)):
            raise ValueError("invalid outcome or accounting")
        p = rec["response"]
        artifact_list = list(artifacts)
        if sum(item["sizeBytes"] for item in artifact_list) > artifact_bytes:
            raise ValueError("artifact accounting below verified inventory")
        if outcome == "SUCCEEDED" and not evidence:
            raise Blocked("verified evidence required")
        if outcome == "CANCELLED" and rec["expirationRequested"]:
            outcome = "EXPIRED"
        p["artifacts"] = deepcopy(artifact_list)
        p["evidence"] = deepcopy(evidence) if outcome == "SUCCEEDED" else None
        p["limitations"].extend(limitations)
        a.update(endedAt=stamp(self.now), runnerMinutes=runner_minutes,
                 artifactBytes=artifact_bytes, outcome=outcome)
        if runner_minutes > a["reservedMinutes"] or artifact_bytes > a["reservedBytes"]:
            p["limitations"].append("Measured resource use exceeded reservation")
        return self._event(rec, "RUN_COMPLETED", outcome, error if outcome == "FAILED" else None)
