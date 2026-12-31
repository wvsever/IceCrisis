"""REF-02 fenced GitHub transport contracts. No active caller or authorization.

A reservation is not sufficient authority: REF-03 must authorize independently,
and REF-04 must durably persist the exact envelope before the original winning
worker sends once. Never send from recovery or from an existing ledger read.
"""
from __future__ import annotations

import json
import re
from urllib.request import Request

import security
from route import DIGEST, SHA, WORKFLOW, RouteError, exact

API = "https://api.github.com/repos/wvsever/IceCrisis/actions"
WORKFLOW_PATH = ".github/workflows/" + WORKFLOW
REQUEST_ID = re.compile(r"rf-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
FENCE = re.compile(r"[0-9a-f]{32}")
API_VERSION = "2026-03-10"


def positive_int(value):
    if type(value) is not int or value <= 0:
        raise RouteError("invalid numeric provider identity")
    return value


def prepare(response, reservation, main, workflow_id, dispatcher_actor_id):
    """Build the immutable intent envelope from REF-04's reservation result.

    This function cannot attest CAS success or a caller's privileges. Persist
    the complete envelope atomically with the reservation before any send.
    """
    if (response.get("status") != "UNKNOWN" or
            response.get("operation") != "visual.capture" or
            reservation.get("workflow") != WORKFLOW or
            reservation.get("runId") is not None or
            reservation.get("runAttempt") is not None or
            reservation.get("endedAt") is not None):
        raise RouteError("not a fresh unresolved dispatch intent")
    key = exact(response["requestId"], REQUEST_ID)
    fence = exact(reservation["fence"], FENCE)
    digest = exact(response["requestSha256"], DIGEST)
    inputs = security.check_dispatch_mapping(response, response["resolved"])
    correlation = f"{key}:{fence}"
    return {"requestId": key, "requestSha256": digest, "fence": fence,
            "intentAt": reservation["intentAt"], "workflow": WORKFLOW,
            "workflowId": positive_int(workflow_id),
            "dispatcherActorId": positive_int(dispatcher_actor_id),
            "trustedMainCommit": exact(main, SHA),
            "expectedRunName": f"REF {correlation}",
            "payload": {"ref": "main", "inputs": {**inputs, "ref_correlation": correlation}}}


def build_post(intent, token):
    """Fixed destination; no user-supplied URL, workflow, ref or extra input."""
    if intent.get("workflow") != WORKFLOW or intent["payload"]["ref"] != "main":
        raise RouteError("unexpected dispatch destination")
    key = exact(intent["requestId"], REQUEST_ID)
    fence = exact(intent["fence"], FENCE)
    exact(intent["requestSha256"], DIGEST)
    exact(intent["trustedMainCommit"], SHA)
    positive_int(intent["workflowId"])
    positive_int(intent["dispatcherActorId"])
    if intent["expectedRunName"] != f"REF {key}:{fence}":
        raise RouteError("unexpected run name")
    inputs = intent["payload"]["inputs"]
    if set(intent["payload"]) != {"ref", "inputs"} or set(inputs) != {
            "commit", "model_stage", "model_revision", "model_selection_commit",
            "profile", "catalogue_slice", "backend", "build_run", "resource_report",
            "ref_correlation"}:
        raise RouteError("unexpected input keys")
    for field in ("commit", "model_selection_commit"):
        exact(inputs[field], SHA)
    exact(inputs["model_revision"], DIGEST)
    if (inputs["ref_correlation"] != f"{key}:{fence}" or
            inputs["model_stage"] != "DEV" or inputs["profile"] != "comprehensive" or
            inputs["catalogue_slice"] != "adult-dev-initial" or inputs["backend"] != "both" or
            inputs["build_run"] != "off" or inputs["resource_report"] is not False):
        raise RouteError("unexpected fixed inputs")
    if not isinstance(token, str) or not token or any(c.isspace() for c in token):
        raise RouteError("missing runner token")
    return Request(f"{API}/workflows/{WORKFLOW}/dispatches",
                   data=json.dumps(intent["payload"], separators=(",", ":")).encode(),
                   headers={"Accept": "application/vnd.github+json",
                            "Authorization": "Bearer " + token,
                            "X-GitHub-Api-Version": API_VERSION,
                            "Content-Type": "application/json"}, method="POST")


def response_hint(status, body):
    """A returned ID is a lookup hint, not a bound run. All other outcomes
    remain UNKNOWN, including a legacy 204, HTTP errors or malformed 200.
    """
    if status != 200 or not isinstance(body, bytes) or len(body) > 16384:
        return None
    try:
        value = json.loads(body)
        return positive_int(value["workflow_run_id"])
    except (ValueError, KeyError, TypeError):
        return None


def match_run(intent, run, hint=None):
    """Authenticated GitHub GET/list metadata only, never VPT artifacts.

    Exact match must include workflow ID, repository IDs, original actor,
    workflow head, event, branch, title and first attempt. A re-run must be
    reconciled separately, not silently bound as the original dispatch.
    """
    if not isinstance(run, dict):
        return None
    if not (run.get("display_title") == intent["expectedRunName"] and
            run.get("event") == "workflow_dispatch" and
            run.get("head_branch") == "main" and
            run.get("head_sha") == intent["trustedMainCommit"] and
            run.get("path") in {WORKFLOW_PATH, WORKFLOW_PATH + "@main"} and
            run.get("workflow_id") == intent["workflowId"] and
            (run.get("repository") or {}).get("id") == security.REPOSITORY_ID and
            (run.get("head_repository") or {}).get("id") == security.REPOSITORY_ID and
            (run.get("actor") or {}).get("id") == intent["dispatcherActorId"] and
            type(run.get("run_attempt")) is int and run["run_attempt"] == 1):
        return None
    run_id = positive_int(run.get("id"))
    if hint is not None and run_id != positive_int(hint):
        return None
    return {"workflow": WORKFLOW, "runId": run_id, "runAttempt": 1}


def reconcile(intent, runs, hint=None):
    # Do not let a hint conceal a duplicate matching attempt.
    matches = [match for run in runs if (match := match_run(intent, run)) is not None]
    if len(matches) > 1:
        raise RouteError("ambiguous run correlation")
    if not matches or (hint is not None and matches[0]["runId"] != positive_int(hint)):
        return None
    return matches[0]


def send_once(intent, token, send):
    """Reserved for a future trusted-main worker. No retry or redirect handler
    here; caller must use a bounded, non-redirecting HTTPS transport. The
    current REF-03 gate always raises BEFORE creating any authenticated request.
    Even after activation, the caller must prove a fresh winning reservation
    and persist this intent, not recover it from a reread.
    """
    security.authorize_execution()
    request = build_post(intent, token)
    # Any exception or unexpected status remains UNKNOWN; no automatic retry.
    status, body = send(request)
    return response_hint(status, body)
