"""REF-04 trusted-worker lifecycle. No request branch execution or network dispatch.

All mutations are one transaction on the response ref; callers must reload after
any uncertain commit. Auth, immutable resolution and provider evidence belong
to REF-03/02/07. Do not expose this module to untrusted input as an RPC.
"""
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
import re
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "contracts"))
from validate import validate_request, validate_response, REGISTRY
from route import dispatch_plan, correlate, RouteError

TERMINAL = frozenset(("SUCCEEDED", "FAILED", "REJECTED", "CANCELLED", "EXPIRED"))
ACTIVE = frozenset(("QUEUED", "RUNNING", "UNKNOWN"))
SHA = re.compile(r"[0-9a-f]{40}\Z")
DIGEST = re.compile(r"[0-9a-f]{64}\Z")


class Conflict(RuntimeError):
    pass


class Blocked(RuntimeError):
    pass


def stamp(now):
    if now.tzinfo is None:
        raise ValueError("UTC-aware clock required")
    return now.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def initial():
    return {"version": 1, "revision": 0, "records": {}}


class Scheduler:
    """Pure mutations on a private snapshot. Persist using store.transact().

    A policy must be explicitly supplied by a trusted, qualified caller; the
    current registry is disabled, so the real gateway must not supply one.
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
        if parse(request["createdAt"]) > self.now:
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
        p = {"schemaVersion": "1.0.0", "requestId": key, "sessionId": request["sessionId"],
             "operation": request["operation"], "requestSha256": digest, "actor": deepcopy(actor),
             "parameters": deepcopy(request["parameters"]), "resolved": deepcopy(resolved),
             "status": "REQUESTED", "createdAt": request["createdAt"], "updatedAt": stamp(self.now),
             "sequence": 0, "runs": [], "artifacts": [], "errors": [], "limitations": [], "evidence": None}
        rec = {"response": p, "requestCommit": commit, "acceptedAt": stamp(self.now),
               "attempts": [], "cancelRequested": False, "expirationRequested": False}
        self.state["records"][key] = rec
        self._event(rec, "ADMITTED", "ACCEPTED")
        return deepcopy(p)

    def _limits(self):
        p = self.policy
        fields = ("globalActive", "operationActive", "gameActive", "dailyMinutes",
                  "artifactBytes", "reserveMinutes", "reserveBytes", "maxAttempts",
                  "maxAgeSeconds", "attemptTimeoutSeconds")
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

    def reserve(self, key, *, mandatory_ci_available, trusted_main):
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
                or sum(r["response"]["parameters"]["game"] == response["parameters"]["game"] for r, _ in active) >= p["gameActive"]):
            raise Blocked("concurrency capacity exhausted")
        # Rolling 24h actual + outstanding reservations; unresolved intents
        # never release capacity. Storage is conservatively cumulative until
        # a separately qualified retention/accounting adapter exists.
        minutes = byte_count = 0
        for _, a in self._attempts():
            if a["endedAt"] is None:
                minutes += a["reservedMinutes"]
                byte_count += a["reservedBytes"]
            else:
                if (self.now - parse(a["endedAt"])).total_seconds() < 86400:
                    minutes += a["runnerMinutes"]
                byte_count += a["artifactBytes"]
        if minutes + p["reserveMinutes"] > p["dailyMinutes"] or byte_count + p["reserveBytes"] > p["artifactBytes"]:
            raise Blocked("resource budget exhausted")
        # Freeze the complete trusted routing plan in the same commit as
        # the intent. Recovery never recomputes it from a later main.
        plan = dispatch_plan({"request": {"requestId": key,
                             "operation": response["operation"],
                             "parameters": response["parameters"]},
                             "requestSha256": response["requestSha256"],
                             "requestCommit": rec["requestCommit"]},
                             response["resolved"], trusted_main)
        fence = uuid.uuid4().hex
        a = {"dispatchPlan": plan,"fence": fence, "ordinal": len(rec["attempts"]) + 1,
             "workflow": REGISTRY["operations"][response["operation"]]["workflow"],
             "intentAt": stamp(self.now), "startedAt": None, "endedAt": None,
             "runId": None, "runAttempt": None, "reservedMinutes": p["reserveMinutes"],
             "reservedBytes": p["reserveBytes"], "runnerMinutes": None,
             "artifactBytes": None, "outcome": None}
        rec["attempts"].append(a)
        # UNKNOWN from the moment intent is committed, including crash before
        # HTTP call. Absence of a run is NOT proof that it was not dispatched.
        self._event(rec, "DISPATCH_INTENT", "UNKNOWN", "DISPATCH_UNRECONCILED")
        return deepcopy(a)

    def reconcile(self, key, fence, runs):
        """Use REF-02's exact correlation against persisted intent only.

        runs must be a complete authenticated provider inventory for the
        intent, not request data or a partial page. No match is not proof
        of non-dispatch. Untracked GitHub reruns remain blocked.
        """
        rec, a = self._current(key, fence)
        if "dispatchPlan" not in a:
            raise Blocked("legacy intent lacks immutable dispatch plan")
        try:
            binding = correlate(a["dispatchPlan"], runs)
        except RouteError as exc:
            raise Blocked("ambiguous or invalid run correlation") from exc
        if binding is None:
            return deepcopy(rec["response"])
        if binding["attempt"] != 1:
            raise Blocked("untracked provider rerun")
        return self._bind(key, fence, workflow=binding["workflow"],
                          run_id=binding["runId"], run_attempt=binding["attempt"])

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
               artifact_bytes, artifacts=(), evidence=None):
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
        a.update(endedAt=stamp(self.now), runnerMinutes=runner_minutes,
                 artifactBytes=artifact_bytes, outcome=outcome)
        if runner_minutes > a["reservedMinutes"] or artifact_bytes > a["reservedBytes"]:
            p["limitations"].append("Measured resource use exceeded reservation")
        return self._event(rec, "RUN_COMPLETED", outcome, "DOWNSTREAM_FAILED" if outcome == "FAILED" else None)
