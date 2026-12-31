"""Start one registered workflow on main, once, and find the run again.

The ledger stores the complete intent before anything is sent. Only the worker
whose reservation won may send, and it sends once. Any answer other than a
matching run leaves the request UNKNOWN; nothing is sent again.
"""
from __future__ import annotations

import json
import re
from typing import Any
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

import security
from validate import REGISTRY

API = "https://api.github.com/repos/wvsever/IceCrisis/actions"
SHA = re.compile(r"[0-9a-f]{40}")
DIGEST = re.compile(r"[0-9a-f]{64}")
REQUEST_ID = re.compile(r"rf-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
FENCE = re.compile(r"[0-9a-f]{32}")
API_VERSION = "2026-03-10"
# Runs started with the token of a workflow belong to github-actions[bot].
DISPATCHER_ACTOR_ID = 41898282


class RouteError(ValueError):
    pass


def exact(value: Any, pattern: re.Pattern) -> str:
    if not isinstance(value, str) or not pattern.fullmatch(value):
        raise RouteError("invalid transport identifier")
    return value


def positive_int(value):
    if type(value) is not int or value <= 0:
        raise RouteError("invalid numeric provider identity")
    return value


def workflow_of(operation):
    return REGISTRY["operations"][operation]["workflow"]


def prepare(response, fence, main, workflow_id, dispatcher_actor_id=DISPATCHER_ACTOR_ID):
    """The intent that the ledger stores with the reservation, before any send."""
    if response.get("status") not in ("ACCEPTED", "UNKNOWN"):
        raise RouteError("request is not waiting for a run")
    key = exact(response["requestId"], REQUEST_ID)
    correlation = f"{key}:{exact(fence, FENCE)}"
    inputs = security.check_dispatch_mapping(response, response["resolved"])
    return {"requestId": key, "requestSha256": exact(response["requestSha256"], DIGEST),
            "operation": response["operation"], "fence": fence,
            "workflow": workflow_of(response["operation"]),
            "workflowId": positive_int(workflow_id),
            "dispatcherActorId": positive_int(dispatcher_actor_id),
            "trustedMainCommit": exact(main, SHA),
            "expectedRunName": f"REF {correlation}",
            "payload": {"ref": "main", "inputs": {**inputs, "ref_correlation": correlation}}}


def build_post(intent, response, token):
    """Fixed destination. The intent must be exactly what the request leads to."""
    if intent != prepare(response, intent["fence"], intent["trustedMainCommit"],
                         intent["workflowId"], intent["dispatcherActorId"]):
        raise RouteError("intent differs from the admitted request")
    if not isinstance(token, str) or not token or any(c.isspace() for c in token):
        raise RouteError("missing runner token")
    return Request(f"{API}/workflows/{intent['workflow']}/dispatches",
                   data=json.dumps(intent["payload"], separators=(",", ":")).encode(),
                   headers={"Accept": "application/vnd.github+json",
                            "Authorization": "Bearer " + token,
                            "X-GitHub-Api-Version": API_VERSION,
                            "Content-Type": "application/json"}, method="POST")


def response_hint(status, body):
    """A returned ID says where to look; it is not proof that the run is ours."""
    if status != 200 or not isinstance(body, bytes) or len(body) > 16384:
        return None
    try:
        return positive_int(json.loads(body)["workflow_run_id"])
    except (ValueError, KeyError, TypeError):
        return None


def match_run(intent, run, hint=None):
    """Compare a run, as the API reports it, with the stored intent.

    Main can move between the reservation and the start of the run, so the run
    may be on a later commit. What is drawn is fixed by the inputs, not by that
    commit; the receipt records it as the workflow head.
    """
    if not isinstance(run, dict):
        return None
    path = ".github/workflows/" + intent["workflow"]
    if not (run.get("display_title") == intent["expectedRunName"] and
            run.get("event") == "workflow_dispatch" and
            run.get("head_branch") == "main" and
            isinstance(run.get("head_sha"), str) and SHA.fullmatch(run["head_sha"]) and
            run.get("path") in {path, path + "@main", path + "@refs/heads/main"} and
            run.get("workflow_id") == intent["workflowId"] and
            (run.get("repository") or {}).get("id") == security.REPOSITORY_ID and
            (run.get("head_repository") or {}).get("id") == security.REPOSITORY_ID and
            (run.get("actor") or {}).get("id") == intent["dispatcherActorId"] and
            type(run.get("run_attempt")) is int and run["run_attempt"] == 1):
        return None
    run_id = positive_int(run.get("id"))
    if hint is not None and run_id != positive_int(hint):
        return None
    return {"workflow": intent["workflow"], "runId": run_id, "runAttempt": 1}


def reconcile(intent, runs, hint=None):
    """`runs` must be the complete list since the intent. Two runs with the same
    name are ambiguous, even if one of them would not match."""
    named = [run for run in runs if isinstance(run, dict)
             and run.get("display_title") == intent["expectedRunName"]]
    if len(named) > 1:
        raise RouteError("ambiguous run correlation")
    return match_run(intent, named[0], hint) if named else None


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _send_https(request):
    """No redirect, no retry, a bounded answer."""
    opener = build_opener(_NoRedirect())
    try:
        with opener.open(request, timeout=15) as result:
            return result.status, result.read(16385)
    except HTTPError as error:
        error.close()
        return error.code, b""


def send_once(intent, response, token, send=None):
    """Returns (HTTP status, run ID hint). Only for a reservation that was just won."""
    security.authorize_execution(intent["operation"])
    request = build_post(intent, response, token)
    status, body = (send or _send_https)(request)
    return status, response_hint(status, body)
